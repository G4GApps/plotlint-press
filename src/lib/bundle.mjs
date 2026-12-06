import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter } from "./markdown.mjs";
import { findSpoilerHits } from "./tokens.mjs";

const VALID_BOOK_STATUSES = new Set(["planned", "drafting", "ready", "published"]);

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function isNonEmptyString(v) {
  return typeof v === "string" && v.trim().length > 0;
}

/**
 * Validate an author-bundle/v1 JSON object against the interchange contract.
 * @param {any} bundle
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function validateAuthorBundle(bundle) {
  const errors = [];
  if (!isPlainObject(bundle)) {
    return { ok: false, errors: ["Bundle must be a JSON object"] };
  }

  if (bundle.schema_version !== "author-bundle/v1") {
    errors.push(`schema_version must be "author-bundle/v1" (got ${JSON.stringify(bundle.schema_version)})`);
  }
  if (!isNonEmptyString(bundle.exported_at)) {
    errors.push("exported_at must be a non-empty string");
  }

  if (!isPlainObject(bundle.author)) {
    errors.push("author must be an object");
  } else {
    if (!isNonEmptyString(bundle.author.name)) errors.push("author.name must be a non-empty string");
    if (!isNonEmptyString(bundle.author.slug)) errors.push("author.slug must be a non-empty string");
  }

  if (!Array.isArray(bundle.series)) {
    errors.push("series must be an array");
  } else {
    bundle.series.forEach((s, idx) => {
      if (!isPlainObject(s)) {
        errors.push(`series[${idx}] must be an object`);
        return;
      }
      if (!isNonEmptyString(s.slug)) errors.push(`series[${idx}].slug must be a non-empty string`);
      if (!isNonEmptyString(s.title)) errors.push(`series[${idx}].title must be a non-empty string`);
      if (!isNonEmptyString(s.genre_pack)) errors.push(`series[${idx}].genre_pack must be a non-empty string`);
    });
  }

  if (!Array.isArray(bundle.books)) {
    errors.push("books must be an array");
  } else {
    bundle.books.forEach((b, idx) => {
      if (!isPlainObject(b)) {
        errors.push(`books[${idx}] must be an object`);
        return;
      }
      if (!isNonEmptyString(b.book_id)) errors.push(`books[${idx}].book_id must be a non-empty string`);
      if (!isNonEmptyString(b.series_slug)) errors.push(`books[${idx}].series_slug must be a non-empty string`);
      if (!Number.isInteger(b.number) || b.number < 1) {
        errors.push(`books[${idx}].number must be an integer >= 1`);
      }
      if (!isNonEmptyString(b.title)) errors.push(`books[${idx}].title must be a non-empty string`);
      if (!VALID_BOOK_STATUSES.has(b.status)) {
        errors.push(`books[${idx}].status must be one of planned|drafting|ready|published`);
      }
    });
  }

  if (bundle.blog_posts !== undefined) {
    if (!Array.isArray(bundle.blog_posts)) {
      errors.push("blog_posts must be an array when present");
    } else {
      bundle.blog_posts.forEach((p, idx) => {
        if (!isPlainObject(p)) {
          errors.push(`blog_posts[${idx}] must be an object`);
          return;
        }
        if (!isNonEmptyString(p.slug)) errors.push(`blog_posts[${idx}].slug must be a non-empty string`);
        if (!isNonEmptyString(p.title)) errors.push(`blog_posts[${idx}].title must be a non-empty string`);
        if (typeof p.body_markdown !== "string") {
          errors.push(`blog_posts[${idx}].body_markdown must be a string`);
        }
      });
    }
  }

  return { ok: errors.length === 0, errors };
}

function toStrictUtcIso(input, fallbackIso) {
  const candidates = [input, fallbackIso, new Date().toISOString()];
  for (const raw of candidates) {
    if (typeof raw !== "string" || !raw.trim()) continue;
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const candidate = `${trimmed}T12:00:00Z`;
      if (!Number.isNaN(Date.parse(candidate))) return candidate;
    }
    const parsed = Date.parse(trimmed);
    if (!Number.isNaN(parsed)) {
      return new Date(parsed).toISOString().replace(/\.\d{3}Z$/, "Z");
    }
  }
  return new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
}

function sanitizeSlug(slug) {
  const cleaned = String(slug ?? "")
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned || cleaned === "." || cleaned === "..") {
    throw new Error(`Invalid slug: ${JSON.stringify(slug)}`);
  }
  return cleaned;
}

function yamlQuote(str) {
  return JSON.stringify(String(str ?? ""));
}

function serializeYamlValue(val, indent = 0) {
  const pad = " ".repeat(indent);
  if (val === null || val === undefined) return "null";
  if (typeof val === "boolean" || typeof val === "number") return String(val);
  if (typeof val === "string") {
    if (val.includes("\n")) {
      const lines = val.split("\n").map((l) => `${" ".repeat(indent + 2)}${l}`);
      return `|\n${lines.join("\n")}`;
    }
    return yamlQuote(val);
  }
  if (Array.isArray(val)) {
    if (val.length === 0) return "[]";
    return (
      "\n" +
      val
        .map((item) => {
          if (isPlainObject(item)) {
            const entries = Object.entries(item);
            if (entries.length === 0) return `${pad}- {}`;
            const [firstK, firstV] = entries[0];
            const firstLine = `${pad}- ${firstK}: ${serializeYamlValue(firstV, indent + 2)}`;
            const rest = entries
              .slice(1)
              .map(([k, v]) => `${pad}  ${k}: ${serializeYamlValue(v, indent + 2)}`);
            return [firstLine, ...rest].join("\n");
          }
          return `${pad}- ${serializeYamlValue(item, indent + 2)}`;
        })
        .join("\n")
    );
  }
  if (isPlainObject(val)) {
    const entries = Object.entries(val);
    if (entries.length === 0) return "{}";
    return (
      "\n" +
      entries
        .map(([k, v]) => `${pad}${k}: ${serializeYamlValue(v, indent + 2)}`)
        .join("\n")
    );
  }
  return yamlQuote(String(val));
}

function formatFrontmatterMarkdown(data, body) {
  const lines = ["---"];
  for (const [key, val] of Object.entries(data)) {
    if (val === undefined) continue;
    lines.push(`${key}: ${serializeYamlValue(val, 2)}`);
  }
  lines.push("---", "");
  const cleanBody = String(body ?? "").replace(/^\n+/, "");
  return `${lines.join("\n")}${cleanBody}${cleanBody.endsWith("\n") ? "" : "\n"}`;
}

function normalizeChapterHeading(rawBlock) {
  const parts = String(rawBlock || "")
    .split(/\n+/)
    .map((l) => l.trim().replace(/^#+\s*/, ""))
    .filter(Boolean);
  if (!parts.length) return "Chapter 1 Excerpt";
  const head = parts[0].replace(/\b([A-Z])([A-Z]+)\b/g, (_, first, rest) => first + rest.toLowerCase());
  return parts.length > 1 ? `${head} · ${parts.slice(1).join(" ")}` : head;
}

/**
 * Automatically extract a spoiler-safe Chapter 1 opening excerpt from plain-text manuscript output.
 * Stops at scene breaks, Chapter 2, or any paragraph matching unpublished spoiler_guard terms.
 * @param {string} rawTxt
 * @param {object} [spoilerGuard]
 * @param {string} [status]
 * @param {number} [maxParagraphs]
 * @returns {{ sample_title: string, sample_excerpt: string[] } | null}
 */
export function extractSampleExcerptFromTxt(rawTxt, spoilerGuard = {}, status = "published", maxParagraphs = 12) {
  const normalized = String(rawTxt || "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;

  const blocks = normalized
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);
  if (!blocks.length) return null;

  let startIdx = 0;
  let sampleTitle = "Chapter 1 Excerpt";
  const ch1Idx = blocks.findIndex((b) => /^(?:#+\s*)?CHAPTER\s+(?:ONE|1)\b/im.test(b));
  if (ch1Idx >= 0) {
    sampleTitle = normalizeChapterHeading(blocks[ch1Idx]);
    startIdx = ch1Idx + 1;
  } else {
    while (
      startIdx < blocks.length &&
      (/^(?:copyright\b|©|all rights reserved|by\s+)/im.test(blocks[startIdx]) ||
        blocks[startIdx].split("\n").length > 2 && startIdx === 0)
    ) {
      startIdx++;
    }
  }

  const ruleTerms = [];
  if (spoilerGuard && typeof spoilerGuard === "object") {
    if (spoilerGuard.antagonist_name) ruleTerms.push(String(spoilerGuard.antagonist_name));
    if (Array.isArray(spoilerGuard.forbidden_terms)) {
      for (const t of spoilerGuard.forbidden_terms) {
        if (t) ruleTerms.push(String(t));
      }
    }
  }
  const activeRules =
    status !== "published" && ruleTerms.length > 0
      ? [{ book_id: "excerpt-guard", status, forbidden_terms: ruleTerms }]
      : [];

  const excerpt = [];
  for (let i = startIdx; i < blocks.length && excerpt.length < maxParagraphs; i++) {
    const blk = blocks[i];
    if (/^(?:\*\s*){3,}$|^-{3,}$/.test(blk)) break;
    if (/^(?:#+\s*)?CHAPTER\s+(?:TWO|2|THREE|3)\b/im.test(blk)) break;
    const flat = blk.replace(/\s*\n\s*/g, " ").trim();
    if (!flat) continue;
    if (activeRules.length > 0 && findSpoilerHits(flat, activeRules).length > 0) {
      break;
    }
    excerpt.push(flat);
  }

  if (!excerpt.length) return null;
  return { sample_title: sampleTitle, sample_excerpt: excerpt };
}

function copyBundleAsset(bundleDir, siteDir, bookId, rawAssetPath) {
  if (!isNonEmptyString(rawAssetPath)) return rawAssetPath ?? null;
  if (/^(?:https?:\/\/|\/assets\/)/i.test(rawAssetPath.trim())) {
    return rawAssetPath.trim();
  }

  const candidate = path.isAbsolute(rawAssetPath)
    ? path.resolve(rawAssetPath)
    : path.resolve(bundleDir, rawAssetPath);
  const relFromBundle = path.relative(path.resolve(bundleDir), candidate);
  if (relFromBundle.startsWith("..") || path.isAbsolute(relFromBundle)) {
    return rawAssetPath;
  }
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) {
    return rawAssetPath;
  }

  const safeBookId = sanitizeSlug(bookId);
  const destDir = path.join(siteDir, "public", "assets", safeBookId);
  fs.mkdirSync(destDir, { recursive: true });
  const fileName = path.basename(candidate);
  const destPath = path.join(destDir, fileName);
  fs.copyFileSync(candidate, destPath);
  return `/assets/${safeBookId}/${fileName}`;
}

/**
 * Import a PlotLint `author-bundle/v1` export (directory or `bundle.json` path)
 * into a PlotLint Press site directory.
 * @param {string} bundlePath
 * @param {string} siteDir
 * @returns {Promise<{ ok: boolean, author: object, seriesCount: number, bookCount: number, postCount: number, spoilerRuleCount: number }>}
 */
export async function importAuthorBundle(bundlePath, siteDir) {
  const absBundlePath = path.resolve(bundlePath);
  if (!fs.existsSync(absBundlePath)) {
    throw new Error(`Bundle path does not exist: ${absBundlePath}`);
  }
  const stat = fs.statSync(absBundlePath);
  const bundleDir = stat.isDirectory() ? absBundlePath : path.dirname(absBundlePath);
  const bundleFile = stat.isDirectory() ? path.join(absBundlePath, "bundle.json") : absBundlePath;

  if (!fs.existsSync(bundleFile)) {
    throw new Error(`Bundle file not found: ${bundleFile}`);
  }

  const bundle = JSON.parse(fs.readFileSync(bundleFile, "utf8"));
  const validation = validateAuthorBundle(bundle);
  if (!validation.ok) {
    throw new Error(`Invalid author bundle: ${validation.errors.join("; ")}`);
  }

  const absSiteDir = path.resolve(siteDir);
  const contentDir = path.join(absSiteDir, "content");
  const postsDir = path.join(contentDir, "posts");
  const newslettersDir = path.join(contentDir, "newsletters");
  const promosDir = path.join(contentDir, "promos");
  const assetsDir = path.join(absSiteDir, "public", "assets");

  for (const dir of [absSiteDir, contentDir, postsDir, newslettersDir, promosDir, assetsDir]) {
    fs.mkdirSync(dir, { recursive: true });
  }

  // Update or initialize press.config.json
  const configPath = path.join(absSiteDir, "press.config.json");
  let config;
  if (fs.existsSync(configPath)) {
    config = JSON.parse(fs.readFileSync(configPath, "utf8"));
  } else {
    config = {
      schema_version: 1,
      site_url: bundle.author.website || "https://example.invalid",
      site_title: `${bundle.author.name}`,
      newsletter_name: `${bundle.author.name} Dispatch`,
      tagline: bundle.author.tagline || "",
      accent_color: "#b45309",
      author: {},
    };
  }
  config.schema_version = 1;
  if (!isNonEmptyString(config.site_url)) {
    config.site_url = bundle.author.website || "https://example.invalid";
  }
  config.author = {
    ...(isPlainObject(config.author) ? config.author : {}),
    name: bundle.author.name,
    slug: bundle.author.slug,
  };
  if (bundle.author.tagline !== undefined) config.author.tagline = bundle.author.tagline;
  if (bundle.author.bio !== undefined) config.author.bio = bundle.author.bio;
  if (bundle.author.website !== undefined) config.author.website = bundle.author.website;

  fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", "utf8");

  // Merge series titles onto books and copy local cover/artifact files
  const seriesBySlug = new Map(bundle.series.map((s) => [s.slug, s]));
  const mergedBooks = bundle.books.map((book) => {
    const series = seriesBySlug.get(book.series_slug);
    const nextCover = copyBundleAsset(bundleDir, absSiteDir, book.book_id, book.cover_path);
    const nextArtifacts = isPlainObject(book.artifacts) ? { ...book.artifacts } : {};
    for (const key of ["epub_path", "txt_path", "print_pdf_path"]) {
      if (key in nextArtifacts && nextArtifacts[key]) {
        nextArtifacts[key] = copyBundleAsset(bundleDir, absSiteDir, book.book_id, nextArtifacts[key]);
      }
    }
    if (!Array.isArray(nextArtifacts.sample_excerpt) || nextArtifacts.sample_excerpt.length === 0) {
      const txtRel = typeof nextArtifacts.txt_path === "string" ? nextArtifacts.txt_path.replace(/^\/+/, "") : "";
      const txtOnSite = txtRel ? path.join(absSiteDir, "public", txtRel) : "";
      if (txtOnSite && fs.existsSync(txtOnSite) && fs.statSync(txtOnSite).isFile()) {
        const extracted = extractSampleExcerptFromTxt(
          fs.readFileSync(txtOnSite, "utf8"),
          book.spoiler_guard || {},
          book.status || "published",
        );
        if (extracted) {
          nextArtifacts.sample_title = nextArtifacts.sample_title || extracted.sample_title;
          nextArtifacts.sample_excerpt = extracted.sample_excerpt;
        }
      }
    }
    return {
      ...book,
      series_title: series?.title || book.series_title || book.series_slug,
      cover_path: nextCover,
      artifacts: nextArtifacts,
    };
  });

  const catalog = {
    schema_version: "author-bundle/v1",
    exported_at: bundle.exported_at,
    author: config.author,
    series: bundle.series,
    books: mergedBooks,
  };
  fs.writeFileSync(path.join(contentDir, "catalog.json"), JSON.stringify(catalog, null, 2) + "\n", "utf8");

  // Extract spoiler rules from books
  const spoilerRules = [];
  for (const book of mergedBooks) {
    if (isPlainObject(book.spoiler_guard)) {
      const antagonist =
        typeof book.spoiler_guard.antagonist_name === "string"
          ? book.spoiler_guard.antagonist_name.trim()
          : "";
      const forbidden = Array.isArray(book.spoiler_guard.forbidden_terms)
        ? book.spoiler_guard.forbidden_terms.filter((t) => typeof t === "string" && t.trim())
        : [];
      if (antagonist || forbidden.length > 0) {
        spoilerRules.push({
          book_id: book.book_id,
          title: book.title,
          status: book.status,
          antagonist_name: antagonist,
          forbidden_terms: forbidden,
        });
      }
    }
  }
  fs.writeFileSync(
    path.join(contentDir, "spoiler-rules.json"),
    JSON.stringify(spoilerRules, null, 2) + "\n",
    "utf8"
  );

  // Import blog_posts into content/posts/<slug>.md
  const blogPosts = Array.isArray(bundle.blog_posts) ? bundle.blog_posts : [];
  let postCount = 0;
  for (const post of blogPosts) {
    const slug = sanitizeSlug(post.slug);
    const destPath = path.join(postsDir, `${slug}.md`);
    const publishAt = toStrictUtcIso(post.date, bundle.exported_at);

    if (fs.existsSync(destPath)) {
      const existing = parseFrontmatter(fs.readFileSync(destPath, "utf8"));
      if (existing.data?.locked === true) {
        postCount++;
        continue;
      }
      const mergedData = {
        ...existing.data,
        title: post.title,
        publish_at: existing.data?.publish_at || publishAt,
        ...(post.book_id ? { book_id: post.book_id } : {}),
        status: existing.data?.status || "published",
      };
      fs.writeFileSync(destPath, formatFrontmatterMarkdown(mergedData, post.body_markdown), "utf8");
    } else {
      const frontmatter = {
        title: post.title,
        publish_at: publishAt,
        ...(post.book_id ? { book_id: post.book_id } : {}),
        status: "published",
      };
      fs.writeFileSync(destPath, formatFrontmatterMarkdown(frontmatter, post.body_markdown), "utf8");
    }
    postCount++;
  }

  return {
    ok: true,
    author: config.author,
    seriesCount: bundle.series.length,
    bookCount: mergedBooks.length,
    postCount,
    spoilerRuleCount: spoilerRules.length,
  };
}
