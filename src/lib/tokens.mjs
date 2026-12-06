/**
 * Shared template token resolution and spoiler-wall detection.
 * Zero `node:*` imports so it runs in CLI, checker, sync, and Cloudflare Workers.
 */

export const PLATFORM_LIMITS = {
  bluesky: 300,
  x: 280,
  threads: 500,
  facebook: 2000,
  instagram: 2200,
};

const TOKEN_RE = /\{\{\s*([^}]+?)\s*\}\}/g;

function getBookLink(book, cleanSiteUrl) {
  if (book?.store_links && typeof book.store_links === "object") {
    if (
      typeof book.store_links.primary === "string" &&
      /^https?:\/\//i.test(book.store_links.primary.trim())
    ) {
      return book.store_links.primary.trim();
    }
    for (const val of Object.values(book.store_links)) {
      if (typeof val === "string" && /^https?:\/\//i.test(val.trim())) {
        return val.trim();
      }
    }
  }
  return `${cleanSiteUrl}/books/${book.book_id}`;
}

/**
 * Resolve `{{siteUrl}}` and `{{book:<book_id>}}` tokens against catalog & siteUrl.
 * Unknown tokens are left intact.
 * @param {string} text
 * @param {{ books?: Array<any> }} catalog
 * @param {string} [siteUrl]
 * @returns {string}
 */
export function resolveTokens(text, catalog = {}, siteUrl = "") {
  const input = String(text ?? "");
  const cleanSiteUrl = String(siteUrl ?? "").replace(/\/+$/, "");
  const books = Array.isArray(catalog?.books) ? catalog.books : [];
  const bookMap = new Map(books.map((b) => [b.book_id, b]));

  return input.replace(TOKEN_RE, (fullMatch, rawName) => {
    const token = rawName.trim();
    if (token === "siteUrl") {
      return cleanSiteUrl;
    }
    if (token.startsWith("book:")) {
      const bookId = token.slice(5).trim();
      const book = bookMap.get(bookId);
      if (book) {
        return getBookLink(book, cleanSiteUrl);
      }
    }
    return fullMatch;
  });
}

/**
 * Return unique unknown `{{...}}` token names not matching `siteUrl` or a known `book:<book_id>`.
 * @param {string} text
 * @param {{ books?: Array<any> }} catalog
 * @returns {string[]}
 */
export function findUnknownTokens(text, catalog = {}) {
  const input = String(text ?? "");
  const books = Array.isArray(catalog?.books) ? catalog.books : [];
  const bookIds = new Set(books.map((b) => b.book_id));
  const unknown = [];
  const seen = new Set();

  for (const match of input.matchAll(TOKEN_RE)) {
    const token = match[1].trim();
    if (token === "siteUrl") continue;
    if (token.startsWith("book:") && bookIds.has(token.slice(5).trim())) continue;
    if (!seen.has(token)) {
      seen.add(token);
      unknown.push(token);
    }
  }
  return unknown;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTermRegex(term) {
  const escaped = escapeRegExp(term);
  const startBoundary = /^[A-Za-z0-9_]/.test(term) ? "(?<![A-Za-z0-9_])" : "";
  const endBoundary = /[A-Za-z0-9_]$/.test(term) ? "(?![A-Za-z0-9_])" : "";
  return new RegExp(`${startBoundary}${escaped}${endBoundary}`, "i");
}

function buildSnippet(text, index, length) {
  const start = Math.max(0, index - 24);
  const end = Math.min(text.length, index + length + 24);
  const prefix = start > 0 ? "..." : "";
  const suffix = end < text.length ? "..." : "";
  return (prefix + text.slice(start, end) + suffix).replace(/\s+/g, " ").trim();
}

/**
 * Scan text against embargo/spoiler rules (non-published or explicitly guarded books).
 * Matches `antagonist_name` and `forbidden_terms` whole-word/phrase case-insensitively.
 * @param {string} text
 * @param {Array<{ book_id?: string, status?: string, always_guard?: boolean, guarded?: boolean, antagonist_name?: string, forbidden_terms?: string[] }>} spoilerRules
 * @returns {Array<{ book_id: string, term: string, snippet: string }>}
 */
export function findSpoilerHits(text, spoilerRules = []) {
  const input = String(text ?? "");
  if (!input || !Array.isArray(spoilerRules)) return [];

  const hits = [];
  for (const rule of spoilerRules) {
    if (!rule || typeof rule !== "object") continue;
    const isPublished = rule.status === "published";
    const explicitlyGuarded = rule.always_guard === true || rule.guarded === true;
    if (isPublished && !explicitlyGuarded) continue;

    const bookId = String(rule.book_id || "");
    const terms = [];
    if (typeof rule.antagonist_name === "string" && rule.antagonist_name.trim()) {
      terms.push(rule.antagonist_name.trim());
    }
    if (Array.isArray(rule.forbidden_terms)) {
      for (const t of rule.forbidden_terms) {
        if (typeof t === "string" && t.trim()) {
          terms.push(t.trim());
        }
      }
    }

    const seenTerms = new Set();
    for (const term of terms) {
      const key = term.toLowerCase();
      if (seenTerms.has(key)) continue;
      seenTerms.add(key);

      const rx = buildTermRegex(term);
      const match = rx.exec(input);
      if (match) {
        hits.push({
          book_id: bookId,
          term,
          snippet: buildSnippet(input, match.index, match[0].length),
        });
      }
    }
  }
  return hits;
}
