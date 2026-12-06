import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { execFileSync } from "node:child_process";

import { deployCheck } from "../lib/checker.mjs";

function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function readTomlString(raw, key) {
  const rx = new RegExp(`^[ \\t]*${escapeRegExp(key)}[ \\t]*=[ \\t]*"([^"]*)"`, "m");
  const m = rx.exec(raw);
  return m ? m[1] : "";
}

function patchTomlString(raw, key, value) {
  const rx = new RegExp(`^([ \\t]*${escapeRegExp(key)}[ \\t]*=[ \\t]*)"([^"]*)"`, "m");
  if (!rx.test(raw)) return raw;
  return raw.replace(rx, `$1${JSON.stringify(String(value))}`);
}

function defaultExec(cmd, args, cwd) {
  return execFileSync(cmd, args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function extractD1DatabaseId(outputText) {
  const tomlMatch = /database_id\s*=\s*"([0-9a-fA-F-]{8,})"/i.exec(outputText);
  if (tomlMatch) return tomlMatch[1];
  const uuidMatch = /\b([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i.exec(outputText);
  return uuidMatch ? uuidMatch[1] : "";
}

function safeHostname(siteUrl) {
  try {
    return new URL(siteUrl).hostname;
  } catch {
    return "example.invalid";
  }
}

/**
 * Interactive Cloudflare Workers setup wizard for an initialized PlotLint Press site.
 * Verifies Wrangler auth, guides D1/R2 setup, patches wrangler.toml, and runs deployCheck.
 *
 * @param {string} siteDir
 * @param {object} [options]
 * @param {boolean} [options.dryRun=false]
 * @param {NodeJS.ReadableStream} [options.input=process.stdin]
 * @param {NodeJS.WritableStream} [options.output=process.stdout]
 * @param {(cmd: string, args: string[], cwd: string) => string} [options.runner]
 * @returns {Promise<object>}
 */
export async function runSetupWizard(
  siteDir,
  { dryRun = false, input = process.stdin, output = process.stdout, runner } = {}
) {
  const absSiteDir = path.resolve(siteDir || ".");
  const wranglerPath = path.join(absSiteDir, "wrangler.toml");
  const configPath = path.join(absSiteDir, "press.config.json");

  if (!fs.existsSync(wranglerPath)) {
    throw new Error(`wrangler.toml not found in ${absSiteDir}. Run 'plotlint-press init' first.`);
  }

  const exec = runner || defaultExec;
  const writeLine = (msg = "") => {
    output.write(`${msg}\n`);
  };
  const actions = [];

  writeLine(`PlotLint Press Setup Wizard (${absSiteDir})${dryRun ? " [dry-run]" : ""}`);
  writeLine("");

  // 1. Verify Wrangler authentication
  let authenticated = false;
  if (dryRun && !runner) {
    actions.push("npx wrangler whoami (skipped in dry-run)");
    writeLine("[dry-run] Would verify Wrangler auth: npx wrangler whoami");
  } else {
    try {
      const whoamiOut = exec("npx", ["wrangler", "whoami"], absSiteDir);
      authenticated = true;
      actions.push("npx wrangler whoami");
      const firstLine = String(whoamiOut || "").trim().split("\n")[0] || "Authenticated";
      writeLine(`Wrangler auth OK: ${firstLine}`);
    } catch (err) {
      const detail = err?.stderr ? String(err.stderr).trim() : err?.message || "Not authenticated";
      writeLine(`Wrangler auth check failed: ${detail}`);
      writeLine("Run 'npx wrangler login' first, then re-run 'plotlint-press setup'.");
      return {
        ok: false,
        dryRun,
        authenticated: false,
        siteDir: absSiteDir,
        actions,
        deployCheck: deployCheck(absSiteDir),
      };
    }
  }

  const rawToml = fs.readFileSync(wranglerPath, "utf8");
  const config = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, "utf8")) : null;

  const currentSiteUrl = config?.site_url || readTomlString(rawToml, "SITE_URL") || "https://example.invalid";
  const currentDbName = readTomlString(rawToml, "database_name") || "press-db";
  const currentDbId = readTomlString(rawToml, "database_id") || "REPLACE_WITH_D1_ID";
  const currentBucket = readTomlString(rawToml, "bucket_name") || "press-media";

  const rl = readline.createInterface({ input, output });
  const iter = rl[Symbol.asyncIterator]();

  async function ask(label, defaultValue = "") {
    const suffix = defaultValue ? ` [${defaultValue}]` : "";
    output.write(`${label}${suffix}: `);
    try {
      const next = await iter.next();
      if (next.done) {
        return defaultValue;
      }
      const trimmed = String(next.value || "").trim();
      return trimmed || defaultValue;
    } catch {
      return defaultValue;
    }
  }

  async function askYesNo(label, defaultYes = false) {
    const hint = defaultYes ? "Y/n" : "y/N";
    const ans = await ask(`${label} (${hint})`, defaultYes ? "y" : "n");
    return /^y(es)?$/i.test(ans);
  }

  let siteUrl = currentSiteUrl;
  let fromEmail = readTomlString(rawToml, "FROM_EMAIL") || `hello@${safeHostname(siteUrl)}`;
  let d1DatabaseName = currentDbName;
  let d1DatabaseId = currentDbId;
  let r2BucketName = currentBucket;

  try {
    siteUrl = (await ask("Production Site URL", currentSiteUrl)).replace(/\/+$/, "");
    const defaultEmail =
      siteUrl !== currentSiteUrl || fromEmail.includes("example.invalid")
        ? `hello@${safeHostname(siteUrl)}`
        : fromEmail;
    fromEmail = await ask("Newsletter From / Reply-To email", defaultEmail);

    d1DatabaseName = await ask("Cloudflare D1 database name", currentDbName);
    const needsD1Id = !currentDbId || currentDbId === "REPLACE_WITH_D1_ID";
    const shouldCreateD1 = await askYesNo("Create D1 database via Wrangler now?", needsD1Id);
    if (shouldCreateD1) {
      if (dryRun) {
        actions.push(`npx wrangler d1 create ${d1DatabaseName} (dry-run)`);
        writeLine(`[dry-run] Would run: npx wrangler d1 create ${d1DatabaseName}`);
      } else {
        const d1Out = exec("npx", ["wrangler", "d1", "create", d1DatabaseName], absSiteDir);
        actions.push(`npx wrangler d1 create ${d1DatabaseName}`);
        const parsedId = extractD1DatabaseId(d1Out);
        if (parsedId) {
          d1DatabaseId = parsedId;
          writeLine(`Created D1 database ${d1DatabaseName} (id: ${d1DatabaseId})`);
        } else {
          writeLine("D1 database created, but could not parse database_id automatically.");
          d1DatabaseId = await ask("Enter D1 database_id", currentDbId);
        }
      }
    } else {
      d1DatabaseId = await ask("D1 database_id", currentDbId);
    }

    r2BucketName = await ask("Cloudflare R2 media bucket name", currentBucket);
    const shouldCreateR2 = await askYesNo("Create R2 bucket via Wrangler now?", false);
    if (shouldCreateR2) {
      if (dryRun) {
        actions.push(`npx wrangler r2 bucket create ${r2BucketName} (dry-run)`);
        writeLine(`[dry-run] Would run: npx wrangler r2 bucket create ${r2BucketName}`);
      } else {
        exec("npx", ["wrangler", "r2", "bucket", "create", r2BucketName], absSiteDir);
        actions.push(`npx wrangler r2 bucket create ${r2BucketName}`);
        writeLine(`Created R2 bucket ${r2BucketName}`);
      }
    }
  } finally {
    rl.close();
  }

  // Patch wrangler.toml & press.config.json
  let nextToml = rawToml;
  nextToml = patchTomlString(nextToml, "database_name", d1DatabaseName);
  nextToml = patchTomlString(nextToml, "database_id", d1DatabaseId);
  nextToml = patchTomlString(nextToml, "bucket_name", r2BucketName);
  nextToml = patchTomlString(nextToml, "SITE_URL", siteUrl);
  nextToml = patchTomlString(nextToml, "FROM_EMAIL", fromEmail);
  nextToml = patchTomlString(nextToml, "REPLY_TO", fromEmail);

  if (dryRun) {
    actions.push("patch wrangler.toml (dry-run)");
    writeLine("");
    writeLine(`[dry-run] Would patch wrangler.toml (database_name=${d1DatabaseName}, database_id=${d1DatabaseId}, bucket_name=${r2BucketName}, SITE_URL=${siteUrl})`);
  } else {
    fs.writeFileSync(wranglerPath, nextToml, "utf8");
    actions.push("patched wrangler.toml");
    if (config) {
      config.site_url = siteUrl;
      if (config.author && (!config.author.website || String(config.author.website).includes("example.invalid"))) {
        config.author.website = siteUrl;
      }
      if (config.email && typeof config.email === "object") {
        config.email.from_email = fromEmail;
        config.email.reply_to = fromEmail;
      }
      fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");
      actions.push("updated press.config.json");
    }
  }

  const check = deployCheck(absSiteDir);
  writeLine("");
  writeLine(`Deploy check: ${check.ok ? "READY" : "BLOCKED"} (${check.errors.length} issue(s))`);
  for (const err of check.errors) {
    writeLine(`  [${err.code}] ${err.file}: ${err.message}`);
  }
  writeLine("");
  writeLine("Next steps:");
  writeLine(`  1. Set Worker secrets: npx wrangler secret put ADMIN_PASSWORD SESSION_SECRET SETTINGS_KEY`);
  writeLine(`  2. Initialize D1 schema: npm run db:init`);
  writeLine(`  3. Sync content & deploy: npm run sync && npm run db:sync && npm run deploy`);

  return {
    ok: check.ok,
    dryRun,
    authenticated,
    siteDir: absSiteDir,
    siteUrl,
    fromEmail,
    d1DatabaseName,
    d1DatabaseId,
    r2BucketName,
    actions,
    deployCheck: check,
  };
}
