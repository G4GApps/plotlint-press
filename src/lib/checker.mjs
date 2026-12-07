import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./markdown.mjs";
import {
  PLATFORM_LIMITS,
  resolveTokens,
  findUnknownTokens,
  findSpoilerHits,
} from "./tokens.mjs";

const STRICT_UTC_ISO_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

function isStrictUtcIso(value) {
  if (typeof value !== "string" || !STRICT_UTC_ISO_RE.test(value)) return false;
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) return false;
  const canonical = new Date(ms).toISOString().replace(/\.\d{3}Z$/, "Z");
  return canonical === value;
}

function collectMarkdownFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectMarkdownFiles(full, out);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      out.push(full);
    }
  }
  return out;
}

function readJsonFile(filePath, relFile, errors) {
  if (!fs.existsSync(filePath)) {
    errors.push({ file: relFile, code: "MISSING_FILE", message: `Required file missing: ${relFile}` });
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    errors.push({ file: relFile, code: "INVALID_JSON", message: `Invalid JSON in ${relFile}: ${err.message}` });
    return null;
  }
}

function checkTextTokensAndSpoilers({ text, relFile, catalog, spoilerRules, errors, contextLabel }) {
  for (const token of findUnknownTokens(text, catalog)) {
    errors.push({
      file: relFile,
      code: "UNKNOWN_TOKEN",
      message: `Unknown template token "{{${token}}}" in ${contextLabel}`,
    });
  }
  for (const hit of findSpoilerHits(text, spoilerRules)) {
    errors.push({
      file: relFile,
      code: "SPOILER_WALL_HIT",
      message: `Spoiler term "${hit.term}" (book ${hit.book_id}) found in ${contextLabel}: "${hit.snippet}"`,
    });
  }
}

function checkSocialRiders({ riders, relFile, catalog, spoilerRules, siteUrl, limits, errors }) {
  if (!Array.isArray(riders)) {
    errors.push({
      file: relFile,
      code: "INVALID_SOCIAL_RIDERS",
      message: `"social" frontmatter must be an array`,
    });
    return;
  }

  riders.forEach((rider, idx) => {
    const label = `social[${idx}]`;
    if (!rider || typeof rider !== "object" || Array.isArray(rider)) {
      errors.push({ file: relFile, code: "INVALID_SOCIAL_RIDER", message: `${label} must be an object` });
      return;
    }

    const platform = typeof rider.platform === "string" ? rider.platform.trim().toLowerCase() : "";
    if (!platform || !(platform in limits)) {
      errors.push({
        file: relFile,
        code: "UNKNOWN_PLATFORM",
        message: `${label}.platform "${rider.platform ?? ""}" is not supported`,
      });
    }

    if (!isStrictUtcIso(rider.post_at)) {
      errors.push({
        file: relFile,
        code: "INVALID_TIMESTAMP",
        message: `${label}.post_at must be strict UTC ISO 8601 (YYYY-MM-DDTHH:MM:SSZ), got ${JSON.stringify(rider.post_at)}`,
      });
    }

    if (typeof rider.body !== "string" || !rider.body.trim()) {
      errors.push({
        file: relFile,
        code: "MISSING_RIDER_BODY",
        message: `${label}.body must be a non-empty string`,
      });
      return;
    }

    checkTextTokensAndSpoilers({
      text: rider.body,
      relFile,
      catalog,
      spoilerRules,
      errors,
      contextLabel: `${label}.body`,
    });

    if (typeof rider.link_url === "string" && rider.link_url) {
      for (const token of findUnknownTokens(rider.link_url, catalog)) {
        errors.push({
          file: relFile,
          code: "UNKNOWN_TOKEN",
          message: `Unknown template token "{{${token}}}" in ${label}.link_url`,
        });
      }
    }

    const resolved = resolveTokens(rider.body, catalog, siteUrl).trimEnd();
    checkTextTokensAndSpoilers({
      text: resolved,
      relFile,
      catalog,
      spoilerRules,
      errors,
      contextLabel: `${label}.body (resolved)`,
    });

    if (platform && platform in limits) {
      const maxLen = limits[platform];
      if (resolved.length > maxLen) {
        errors.push({
          file: relFile,
          code: "PLATFORM_LIMIT_EXCEEDED",
          message: `${label} (${platform}) resolved length ${resolved.length} exceeds limit of ${maxLen} characters`,
        });
      }
    }
  });
}

/**
 * Validate a PlotLint Press site directory: config, catalog, editorial frontmatter,
 * strict UTC ISO timestamps, social limits, template tokens, and spoiler wall.
 * @param {string} siteDir
 * @returns {{ ok: boolean, filesChecked: number, errors: Array<{ file: string, code: string, message: string, line?: number }> }}
 */
export function checkSite(siteDir) {
  const absSiteDir = path.resolve(siteDir);
  const errors = [];
  let filesChecked = 0;

  // 1. press.config.json
  filesChecked++;
  const config = readJsonFile(path.join(absSiteDir, "press.config.json"), "press.config.json", errors);
  if (config) {
    if (config.schema_version !== 1) {
      errors.push({
        file: "press.config.json",
        code: "INVALID_CONFIG",
        message: `press.config.json schema_version must be 1`,
      });
    }
    if (typeof config.site_url !== "string" || !config.site_url.trim()) {
      errors.push({
        file: "press.config.json",
        code: "INVALID_CONFIG",
        message: `press.config.json site_url must be a non-empty string`,
      });
    }
    if (!config.author || typeof config.author !== "object" || !config.author.name || !config.author.slug) {
      errors.push({
        file: "press.config.json",
        code: "INVALID_CONFIG",
        message: `press.config.json author.name and author.slug are required`,
      });
    }
    if (config.email?.provider && !["ses", "resend"].includes(config.email.provider)) {
      errors.push({
        file: "press.config.json",
        code: "INVALID_CONFIG",
        message: `press.config.json email.provider must be "ses" or "resend"`,
      });
    }
  }

  // 2. content/catalog.json
  filesChecked++;
  const catalog =
    readJsonFile(path.join(absSiteDir, "content", "catalog.json"), "content/catalog.json", errors) ||
    { books: [] };
  if (catalog && !Array.isArray(catalog.books)) {
    errors.push({
      file: "content/catalog.json",
      code: "INVALID_CATALOG",
      message: `content/catalog.json must have a "books" array`,
    });
  }

  // 3. content/spoiler-rules.json (optional if not generated yet)
  let spoilerRules = [];
  const spoilerPath = path.join(absSiteDir, "content", "spoiler-rules.json");
  if (fs.existsSync(spoilerPath)) {
    filesChecked++;
    const parsed = readJsonFile(spoilerPath, "content/spoiler-rules.json", errors);
    if (Array.isArray(parsed)) {
      spoilerRules = parsed;
    } else if (parsed && Array.isArray(parsed.rules)) {
      spoilerRules = parsed.rules;
    } else if (parsed !== null) {
      errors.push({
        file: "content/spoiler-rules.json",
        code: "INVALID_SPOILER_RULES",
        message: `content/spoiler-rules.json must be an array or { rules: [] }`,
      });
    }
  }

  const siteUrl = typeof config?.site_url === "string" ? config.site_url : "";
  const limits = {
    ...PLATFORM_LIMITS,
    ...(config?.platforms?.limits && typeof config.platforms.limits === "object"
      ? config.platforms.limits
      : {}),
  };

  // 4. Content Markdown files
  const sections = [
    { kind: "posts", dir: path.join(absSiteDir, "content", "posts") },
    { kind: "newsletters", dir: path.join(absSiteDir, "content", "newsletters") },
    { kind: "promos", dir: path.join(absSiteDir, "content", "promos") },
    { kind: "automations", dir: path.join(absSiteDir, "content", "automations") },
  ];
  const seenAutomationSteps = new Set();

  for (const { kind, dir } of sections) {
    for (const fullPath of collectMarkdownFiles(dir)) {
      filesChecked++;
      const relFile = path.relative(absSiteDir, fullPath).replace(/\\/g, "/");
      const raw = fs.readFileSync(fullPath, "utf8");
      const { data, body, hasFrontmatter } = parseFrontmatter(raw);

      if (!hasFrontmatter) {
        errors.push({
          file: relFile,
          code: "MISSING_FRONTMATTER",
          message: `Missing YAML/JSON frontmatter block`,
          line: 1,
        });
        continue;
      }

      if (kind === "posts") {
        if (typeof data.title !== "string" || !data.title.trim()) {
          errors.push({ file: relFile, code: "MISSING_FIELD", message: `Post requires non-empty "title"` });
        }
        if (!isStrictUtcIso(data.publish_at)) {
          errors.push({
            file: relFile,
            code: "INVALID_TIMESTAMP",
            message: `Post "publish_at" must be strict UTC ISO 8601 (YYYY-MM-DDTHH:MM:SSZ), got ${JSON.stringify(data.publish_at)}`,
          });
        }
      } else if (kind === "newsletters") {
        if (typeof data.subject !== "string" || !data.subject.trim()) {
          errors.push({ file: relFile, code: "MISSING_FIELD", message: `Newsletter requires non-empty "subject"` });
        }
        if (!isStrictUtcIso(data.send_at)) {
          errors.push({
            file: relFile,
            code: "INVALID_TIMESTAMP",
            message: `Newsletter "send_at" must be strict UTC ISO 8601 (YYYY-MM-DDTHH:MM:SSZ), got ${JSON.stringify(data.send_at)}`,
          });
        }
      } else if (kind === "promos") {
        if (typeof data.title !== "string" || !data.title.trim()) {
          errors.push({ file: relFile, code: "MISSING_FIELD", message: `Promo requires non-empty "title"` });
        }
        if (!Array.isArray(data.social) || data.social.length === 0) {
          errors.push({
            file: relFile,
            code: "MISSING_FIELD",
            message: `Promo requires non-empty "social" array`,
          });
        }
      } else if (kind === "automations") {
        if (typeof data.automation !== "string" || !data.automation.trim()) {
          errors.push({
            file: relFile,
            code: "MISSING_FIELD",
            message: `Automation step requires non-empty "automation" field`,
          });
        }
        if (typeof data.subject !== "string" || !data.subject.trim()) {
          errors.push({
            file: relFile,
            code: "MISSING_FIELD",
            message: `Automation step requires non-empty "subject" field`,
          });
        }
        const stepOrder = Number(data.step_order);
        if (!Number.isInteger(stepOrder) || stepOrder < 1) {
          errors.push({
            file: relFile,
            code: "INVALID_FIELD",
            message: `Automation step "step_order" must be an integer >= 1, got ${JSON.stringify(data.step_order)}`,
          });
        } else if (typeof data.automation === "string" && data.automation.trim()) {
          const stepKey = `${data.automation.trim().toLowerCase()}#${stepOrder}`;
          if (seenAutomationSteps.has(stepKey)) {
            errors.push({
              file: relFile,
              code: "DUPLICATE_STEP_ORDER",
              message: `Duplicate step_order ${stepOrder} for automation "${data.automation.trim()}"`,
            });
          } else {
            seenAutomationSteps.add(stepKey);
          }
        }
        if (data.delay_days !== undefined) {
          const delayDays = Number(data.delay_days);
          if (!Number.isInteger(delayDays) || delayDays < 0) {
            errors.push({
              file: relFile,
              code: "INVALID_FIELD",
              message: `Automation step "delay_days" must be an integer >= 0, got ${JSON.stringify(data.delay_days)}`,
            });
          }
        }
        if (data.status !== undefined && !["active", "paused", "draft"].includes(String(data.status).trim())) {
          errors.push({
            file: relFile,
            code: "INVALID_FIELD",
            message: `Automation step "status" must be "active", "paused", or "draft"`,
          });
        }
      }

      if (data.social !== undefined) {
        checkSocialRiders({
          riders: data.social,
          relFile,
          catalog,
          spoilerRules,
          siteUrl,
          limits,
          errors,
        });
      }

      const textFields = [data.title, data.subject, data.dek, data.preheader, data.excerpt, body]
        .filter((v) => typeof v === "string" && v.length > 0)
        .join("\n");

      checkTextTokensAndSpoilers({
        text: textFields,
        relFile,
        catalog,
        spoilerRules,
        errors,
        contextLabel: "content",
      });
    }
  }

  return {
    ok: errors.length === 0,
    filesChecked,
    errors,
  };
}

/**
 * Validate production deployment readiness for a PlotLint Press site directory.
 * @param {string} siteDir
 * @returns {{ ok: boolean, filesChecked: number, errors: Array<{ file: string, code: string, message: string, line?: number }> }}
 */
export function deployCheck(siteDir) {
  const absDir = path.resolve(siteDir || ".");
  const check = checkSite(absDir);
  const errors = [...check.errors];

  const configPath = path.join(absDir, "press.config.json");
  if (fs.existsSync(configPath)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
      if (String(cfg.site_url || "").includes("example.invalid")) {
        errors.push({
          file: "press.config.json",
          code: "PLACEHOLDER_SITE_URL",
          message: "Replace placeholder example.invalid site_url before production deploy",
        });
      }
    } catch {
      // already flagged by checkSite
    }
  }

  const wranglerPath = path.join(absDir, "wrangler.toml");
  if (!fs.existsSync(wranglerPath)) {
    errors.push({
      file: "wrangler.toml",
      code: "MISSING_WRANGLER",
      message: "wrangler.toml missing from site directory",
    });
  } else {
    const raw = fs.readFileSync(wranglerPath, "utf8");
    if (raw.includes("REPLACE_WITH_D1_ID")) {
      errors.push({
        file: "wrangler.toml",
        code: "PLACEHOLDER_D1_ID",
        message: "Replace REPLACE_WITH_D1_ID in wrangler.toml before production deploy",
      });
    }
  }

  const workerEntry = path.join(absDir, "src", "worker.js");
  if (!fs.existsSync(workerEntry)) {
    errors.push({
      file: "src/worker.js",
      code: "MISSING_WORKER_RUNTIME",
      message: "Worker runtime src/worker.js missing from site directory (re-run plotlint-press init)",
    });
  }

  return {
    ok: errors.length === 0,
    filesChecked: check.filesChecked,
    errors,
  };
}
