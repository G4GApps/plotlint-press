import fs from "node:fs";
import path from "node:path";
import { parseFrontmatter, renderMarkdown, estimateReadTime } from "./markdown.mjs";
import { sha256Hex } from "./crypto.mjs";
import { resolveTokens } from "./tokens.mjs";
import { extractSampleExcerptFromTxt } from "./bundle.mjs";

/**
 * Format a JS value as a SQLite literal for SQL emission.
 * @param {any} val
 * @returns {string}
 */
export function sqlLiteral(val) {
  if (val === null || val === undefined) return "NULL";
  if (typeof val === "boolean") return val ? "1" : "0";
  if (typeof val === "number") {
    return Number.isFinite(val) ? String(val) : "NULL";
  }
  if (typeof val === "object") {
    return sqlLiteral(JSON.stringify(val));
  }
  const str = String(val).replace(/\0/g, "");
  return `'${str.replace(/'/g, "''")}'`;
}

function collectMarkdownFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectMarkdownFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

function deriveExcerpt(markdownBody, maxLen = 220) {
  const plain = String(markdownBody ?? "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/^#{1,6}\s+.*$/gm, "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_`>]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  return plain.slice(0, maxLen - 1).trimEnd() + "…";
}

function derivePlainText(markdownBody) {
  return String(markdownBody ?? "")
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_`]/g, "")
    .trim();
}

function slugFromPath(baseDir, fullPath) {
  const rel = path.relative(baseDir, fullPath).replace(/\\/g, "/");
  return rel.replace(/\.md$/i, "").replace(/\//g, "-");
}

function readJsonIfExists(filePath, fallback) {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, "utf8"));
}

const SETTING_COLS = ["key", "value", "hint", "updated_at"];

const BOOK_COLS = [
  "book_id",
  "series_slug",
  "series_title",
  "number",
  "title",
  "subtitle",
  "status",
  "blurb",
  "cover_path",
  "word_count",
  "scene_count",
  "chapter_count",
  "store_links",
  "artifacts",
  "spoiler_guard",
  "updated_at",
];

const POST_COLS = [
  "id",
  "title",
  "dek",
  "category",
  "accent",
  "excerpt",
  "body_html",
  "read_time",
  "tags",
  "hero_caption",
  "hero_image",
  "featured",
  "publish_at",
  "status",
  "source_path",
  "content_hash",
  "created_at",
  "updated_at",
];

const NEWSLETTER_COLS = [
  "id",
  "subject",
  "preheader",
  "body_html",
  "body_text",
  "send_at",
  "status",
  "source_path",
  "content_hash",
  "created_at",
  "updated_at",
];

const SOCIAL_COLS = [
  "id",
  "platform",
  "body",
  "link_url",
  "media_url",
  "media_type",
  "post_at",
  "status",
  "newsletter_id",
  "source_path",
  "content_hash",
  "created_at",
  "updated_at",
];

function buildSettingSql(row) {
  const vals = SETTING_COLS.map((c) => sqlLiteral(row[c]));
  return (
    `INSERT INTO settings (${SETTING_COLS.join(", ")}) VALUES (${vals.join(", ")}) ` +
    `ON CONFLICT(key) DO UPDATE SET value = excluded.value, hint = excluded.hint, updated_at = excluded.updated_at`
  );
}

function buildBookSql(row) {
  const vals = BOOK_COLS.map((c) => sqlLiteral(row[c]));
  return (
    `INSERT INTO books_catalog (${BOOK_COLS.join(", ")}) VALUES (${vals.join(", ")}) ` +
    `ON CONFLICT(book_id) DO UPDATE SET ` +
    BOOK_COLS.filter((c) => c !== "book_id")
      .map((c) => `${c} = excluded.${c}`)
      .join(", ")
  );
}

function buildPostSql(row) {
  const vals = POST_COLS.map((c) => sqlLiteral(row[c]));
  const updates = POST_COLS.filter((c) => c !== "id" && c !== "created_at")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");
  return (
    `INSERT INTO posts (${POST_COLS.join(", ")}) VALUES (${vals.join(", ")}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${updates} WHERE posts.status NOT IN ('posted','sent','dismissed')`
  );
}

function buildNewsletterSql(row) {
  const vals = NEWSLETTER_COLS.map((c) => sqlLiteral(row[c]));
  const updates = NEWSLETTER_COLS.filter((c) => c !== "id" && c !== "created_at")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");
  return (
    `INSERT INTO newsletters (${NEWSLETTER_COLS.join(", ")}) VALUES (${vals.join(", ")}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${updates} WHERE newsletters.status NOT IN ('posted','sent','dismissed')`
  );
}

function buildSocialSql(row) {
  const vals = SOCIAL_COLS.map((c) => sqlLiteral(row[c]));
  const updates = SOCIAL_COLS.filter((c) => c !== "id" && c !== "created_at")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");
  return (
    `INSERT INTO social_posts (${SOCIAL_COLS.join(", ")}) VALUES (${vals.join(", ")}) ` +
    `ON CONFLICT(id) DO UPDATE SET ${updates} WHERE social_posts.status NOT IN ('posted','sent','dismissed')`
  );
}

async function extractSocialRiders({ riders, kind, slug, relSource, newsletterId, catalog, siteUrl, nowIso }) {
  if (!Array.isArray(riders)) return [];
  const rows = [];
  for (let idx = 0; idx < riders.length; idx++) {
    const rider = riders[idx];
    if (!rider || typeof rider !== "object") continue;
    const platform = String(rider.platform || "").trim().toLowerCase();
    if (!platform) continue;

    const resolvedBody = resolveTokens(String(rider.body || ""), catalog, siteUrl).trimEnd();
    const resolvedLink =
      typeof rider.link_url === "string" && rider.link_url.trim()
        ? resolveTokens(rider.link_url.trim(), catalog, siteUrl)
        : null;
    const mediaUrl =
      typeof rider.media_url === "string" && rider.media_url.trim()
        ? resolveTokens(rider.media_url.trim(), catalog, siteUrl)
        : null;
    const mediaType = typeof rider.media_type === "string" && rider.media_type.trim() ? rider.media_type.trim() : null;
    const postAt = String(rider.post_at || "");
    const status = typeof rider.status === "string" && rider.status.trim() ? rider.status.trim() : "queued";
    const id = `${kind}-${slug}-${platform}-${idx}`;

    const contentHash = await sha256Hex(
      JSON.stringify({ platform, resolvedBody, resolvedLink, mediaUrl, mediaType, postAt, status })
    );

    rows.push({
      id,
      platform,
      body: resolvedBody,
      link_url: resolvedLink,
      media_url: mediaUrl,
      media_type: mediaType,
      post_at: postAt,
      status,
      newsletter_id: newsletterId ?? null,
      source_path: relSource,
      content_hash: contentHash,
      created_at: nowIso,
      updated_at: nowIso,
    });
  }
  return rows;
}

/**
 * Build an idempotent D1 sync plan (rows + deterministic SQL) from a PlotLint Press site directory.
 * @param {string} siteDir
 * @param {string} [nowIso]
 * @returns {Promise<{ books: any[], posts: any[], newsletters: any[], socialPosts: any[], settings: any[], sql: string }>}
 */
export async function buildSyncPlan(siteDir, nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z")) {
  const absSiteDir = path.resolve(siteDir);
  const configPath = path.join(absSiteDir, "press.config.json");
  const hasConfigFile = fs.existsSync(configPath);
  const config = hasConfigFile ? JSON.parse(fs.readFileSync(configPath, "utf8")) : {};
  const catalog = readJsonIfExists(path.join(absSiteDir, "content", "catalog.json"), {
    series: [],
    books: [],
  });
  const siteUrl = typeof config.site_url === "string" ? config.site_url : "";
  const seriesBySlug = new Map(
    (Array.isArray(catalog.series) ? catalog.series : []).map((s) => [s.slug, s.title])
  );

  // 1. Books
  const rawBooks = Array.isArray(catalog.books) ? [...catalog.books] : [];
  rawBooks.sort((a, b) => String(a.book_id).localeCompare(String(b.book_id)));
  const books = rawBooks.map((b) => {
    const artifacts = b.artifacts && typeof b.artifacts === "object" ? { ...b.artifacts } : {};
    if (!Array.isArray(artifacts.sample_excerpt) || artifacts.sample_excerpt.length === 0) {
      const txtPath = typeof artifacts.txt_path === "string" ? artifacts.txt_path.trim() : "";
      if (txtPath.startsWith("/")) {
        const diskTxt = path.join(absSiteDir, "public", txtPath.replace(/^\/+/, ""));
        if (fs.existsSync(diskTxt) && fs.statSync(diskTxt).isFile()) {
          const extracted = extractSampleExcerptFromTxt(
            fs.readFileSync(diskTxt, "utf8"),
            b.spoiler_guard || {},
            String(b.status || "planned"),
          );
          if (extracted) {
            artifacts.sample_title = artifacts.sample_title || extracted.sample_title;
            artifacts.sample_excerpt = extracted.sample_excerpt;
          }
        }
      }
    }
    return {
      book_id: String(b.book_id),
      series_slug: String(b.series_slug),
      series_title: b.series_title || seriesBySlug.get(b.series_slug) || null,
      number: Number(b.number ?? 1),
      title: String(b.title),
      subtitle: b.subtitle ?? null,
      status: String(b.status || "planned"),
      blurb: b.blurb ?? null,
      cover_path: b.cover_path ?? null,
      word_count: Number(b.word_count ?? 0),
      scene_count: Number(b.scene_count ?? 0),
      chapter_count: Number(b.chapter_count ?? 0),
      store_links: JSON.stringify(b.store_links || {}),
      artifacts: JSON.stringify(artifacts),
      spoiler_guard: JSON.stringify(b.spoiler_guard || {}),
      updated_at: nowIso,
    };
  });

  const posts = [];
  const newsletters = [];
  const socialPosts = [];

  // 2. Posts
  const postsDir = path.join(absSiteDir, "content", "posts");
  for (const fullPath of collectMarkdownFiles(postsDir)) {
    const relSource = path.relative(absSiteDir, fullPath).replace(/\\/g, "/");
    const slug = slugFromPath(postsDir, fullPath);
    const { data, body } = parseFrontmatter(fs.readFileSync(fullPath, "utf8"));

    const resolvedBody = resolveTokens(body, catalog, siteUrl);
    const bodyHtml = renderMarkdown(resolvedBody);
    const excerpt = data.excerpt
      ? resolveTokens(String(data.excerpt), catalog, siteUrl)
      : deriveExcerpt(resolvedBody);
    const tags = Array.isArray(data.tags)
      ? JSON.stringify(data.tags)
      : typeof data.tags === "string"
        ? data.tags
        : null;
    const status = typeof data.status === "string" && data.status.trim() ? data.status.trim() : "published";
    const publishAt = String(data.publish_at || nowIso);

    const contentHash = await sha256Hex(
      JSON.stringify({
        title: data.title,
        dek: data.dek ?? null,
        category: data.category ?? null,
        accent: data.accent ?? null,
        excerpt,
        bodyHtml,
        tags,
        hero_caption: data.hero_caption ?? null,
        hero_image: data.hero_image ?? null,
        featured: data.featured ? 1 : 0,
        publishAt,
        status,
      })
    );

    posts.push({
      id: slug,
      title: String(data.title || slug),
      dek: data.dek ? resolveTokens(String(data.dek), catalog, siteUrl) : null,
      category: data.category ? String(data.category) : null,
      accent: data.accent ? String(data.accent) : null,
      excerpt,
      body_html: bodyHtml,
      read_time: data.read_time ? String(data.read_time) : estimateReadTime(resolvedBody),
      tags,
      hero_caption: data.hero_caption ? String(data.hero_caption) : null,
      hero_image: data.hero_image ? String(data.hero_image) : null,
      featured: data.featured ? 1 : 0,
      publish_at: publishAt,
      status,
      source_path: relSource,
      content_hash: contentHash,
      created_at: nowIso,
      updated_at: nowIso,
    });

    socialPosts.push(
      ...(await extractSocialRiders({
        riders: data.social,
        kind: "post",
        slug,
        relSource,
        newsletterId: null,
        catalog,
        siteUrl,
        nowIso,
      }))
    );
  }

  // 3. Newsletters
  const newslettersDir = path.join(absSiteDir, "content", "newsletters");
  for (const fullPath of collectMarkdownFiles(newslettersDir)) {
    const relSource = path.relative(absSiteDir, fullPath).replace(/\\/g, "/");
    const slug = slugFromPath(newslettersDir, fullPath);
    const { data, body } = parseFrontmatter(fs.readFileSync(fullPath, "utf8"));

    const resolvedBody = resolveTokens(body, catalog, siteUrl);
    const bodyHtml = renderMarkdown(resolvedBody);
    const bodyText = derivePlainText(resolvedBody);
    const preheader = data.preheader ? resolveTokens(String(data.preheader), catalog, siteUrl) : null;
    const sendAt = String(data.send_at || nowIso);
    const status = typeof data.status === "string" && data.status.trim() ? data.status.trim() : "queued";

    const contentHash = await sha256Hex(
      JSON.stringify({ subject: data.subject, preheader, bodyHtml, sendAt, status })
    );

    newsletters.push({
      id: slug,
      subject: String(data.subject || slug),
      preheader,
      body_html: bodyHtml,
      body_text: bodyText,
      send_at: sendAt,
      status,
      source_path: relSource,
      content_hash: contentHash,
      created_at: nowIso,
      updated_at: nowIso,
    });

    socialPosts.push(
      ...(await extractSocialRiders({
        riders: data.social,
        kind: "newsletter",
        slug,
        relSource,
        newsletterId: slug,
        catalog,
        siteUrl,
        nowIso,
      }))
    );
  }

  // 4. Promos
  const promosDir = path.join(absSiteDir, "content", "promos");
  for (const fullPath of collectMarkdownFiles(promosDir)) {
    const relSource = path.relative(absSiteDir, fullPath).replace(/\\/g, "/");
    const slug = slugFromPath(promosDir, fullPath);
    const { data } = parseFrontmatter(fs.readFileSync(fullPath, "utf8"));

    socialPosts.push(
      ...(await extractSocialRiders({
        riders: data.social,
        kind: "promo",
        slug,
        relSource,
        newsletterId: null,
        catalog,
        siteUrl,
        nowIso,
      }))
    );
  }

  const settings = [];
  if (hasConfigFile) {
    settings.push({
      key: "press_config",
      value: JSON.stringify(config),
      hint: "press.config.json",
      updated_at: nowIso,
    });
  }

  const statements = [
    ...settings.map(buildSettingSql),
    ...books.map(buildBookSql),
    ...posts.map(buildPostSql),
    ...newsletters.map(buildNewsletterSql),
    ...socialPosts.map(buildSocialSql),
  ];

  const sql = statements.length > 0 ? statements.map((s) => `${s};`).join("\n") + "\n" : "";
  return { books, posts, newsletters, socialPosts, settings, sql };
}

function buildParameterizedUpsert(table, cols, conflictCol, guardWhere = "") {
  const placeholders = cols.map(() => "?").join(", ");
  const updates = cols
    .filter((c) => c !== conflictCol && c !== "created_at")
    .map((c) => `${c} = excluded.${c}`)
    .join(", ");
  const whereClause = guardWhere ? ` WHERE ${guardWhere}` : "";
  return `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${placeholders}) ON CONFLICT(${conflictCol}) DO UPDATE SET ${updates}${whereClause}`;
}

/**
 * Execute parameterized idempotent sync upserts directly against a D1 / D1Memory instance.
 * @param {string} siteDir
 * @param {any} db
 * @param {string} [nowIso]
 * @returns {Promise<{ books: number, posts: number, newsletters: number, socialPosts: number, settings: number }>}
 */
export async function applySyncToD1(siteDir, db, nowIso) {
  const plan = await buildSyncPlan(siteDir, nowIso);
  const stmts = [];

  const settingSql = buildParameterizedUpsert("settings", SETTING_COLS, "key");
  for (const row of plan.settings) {
    stmts.push(db.prepare(settingSql).bind(...SETTING_COLS.map((c) => row[c] ?? null)));
  }

  const bookSql = buildParameterizedUpsert("books_catalog", BOOK_COLS, "book_id");
  for (const row of plan.books) {
    stmts.push(db.prepare(bookSql).bind(...BOOK_COLS.map((c) => row[c] ?? null)));
  }

  const postSql = buildParameterizedUpsert(
    "posts",
    POST_COLS,
    "id",
    "posts.status NOT IN ('posted','sent','dismissed')"
  );
  for (const row of plan.posts) {
    stmts.push(db.prepare(postSql).bind(...POST_COLS.map((c) => row[c] ?? null)));
  }

  const newsletterSql = buildParameterizedUpsert(
    "newsletters",
    NEWSLETTER_COLS,
    "id",
    "newsletters.status NOT IN ('posted','sent','dismissed')"
  );
  for (const row of plan.newsletters) {
    stmts.push(db.prepare(newsletterSql).bind(...NEWSLETTER_COLS.map((c) => row[c] ?? null)));
  }

  const socialSql = buildParameterizedUpsert(
    "social_posts",
    SOCIAL_COLS,
    "id",
    "social_posts.status NOT IN ('posted','sent','dismissed')"
  );
  for (const row of plan.socialPosts) {
    stmts.push(db.prepare(socialSql).bind(...SOCIAL_COLS.map((c) => row[c] ?? null)));
  }

  if (stmts.length > 0) {
    await db.batch(stmts);
  }

  return {
    books: plan.books.length,
    posts: plan.posts.length,
    newsletters: plan.newsletters.length,
    socialPosts: plan.socialPosts.length,
    settings: plan.settings.length,
  };
}
