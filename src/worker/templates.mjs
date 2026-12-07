import { escapeHtml } from "../lib/markdown.mjs";
import { PLATFORM_LIMITS } from "../lib/tokens.mjs";
import { SOCIAL_STUDIO_CSS } from "./social-studio.mjs";

const VALID_THEMES = new Set(["editorial-paper", "coastal-slate", "midnight-ink"]);

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  if (typeof raw === "object") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function escapeXml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatDate(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toISOString().slice(0, 10);
}

function formatBookStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "published") return "Published";
  if (s === "ready") return "Ready";
  if (s === "drafting") return "Forthcoming · Spoiler Embargo";
  if (s === "planned") return "Planned · Spoiler Embargo";
  if (s === "upcoming") return "Upcoming · Spoiler Embargo";
  return status || "Book";
}

function mediaSrc(pathVal) {
  if (!pathVal) return "";
  if (/^https?:\/\//i.test(pathVal) || pathVal.startsWith("/")) return pathVal;
  return `/media/${pathVal.replace(/^\/+/, "")}`;
}

function absoluteUrl(baseUrl, pathOrUrl) {
  if (!pathOrUrl) return "";
  if (/^https?:\/\//i.test(pathOrUrl)) return pathOrUrl;
  const cleanBase = String(baseUrl || "").replace(/\/+$/, "");
  const cleanPath = pathOrUrl.startsWith("/") ? pathOrUrl : `/${pathOrUrl}`;
  return cleanBase ? `${cleanBase}${cleanPath}` : cleanPath;
}

function safeJsonLd(obj) {
  if (!obj) return "";
  return JSON.stringify(obj).replace(/<\//g, "<\\/");
}

function resolveTheme(config) {
  const raw = String(config?.theme || "editorial-paper").trim();
  return VALID_THEMES.has(raw) ? raw : "editorial-paper";
}

function hexLuminance(hex) {
  const clean = String(hex || "").trim().replace(/^#/, "");
  if (!/^[0-9a-f]{6}$/i.test(clean)) return null;
  const ch = [0, 2, 4].map((i) => {
    const n = parseInt(clean.slice(i, i + 2), 16) / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

function resolveAccessibleAccent(rawAccent, theme) {
  const fallback =
    theme === "midnight-ink" ? "#e8b468" : theme === "coastal-slate" ? "#2b5b7a" : "#b83630";
  const candidate = String(rawAccent || "").trim() || fallback;
  const lum = hexLuminance(candidate);
  if (lum === null) return fallback;
  if (theme === "midnight-ink") {
    return lum < 0.35 ? "#e8b468" : candidate;
  }
  return lum > 0.145 ? fallback : candidate;
}

function formatRetailerLabel(rawKey) {
  const k = String(rawKey || "").trim();
  const norm = k.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  if (norm === "amazon" || norm === "kindle" || norm === "amazon_kindle") return "Amazon Kindle";
  if (norm === "apple" || norm === "apple_books" || norm === "ibooks") return "Apple Books";
  if (norm === "kobo") return "Kobo";
  if (norm === "bookshop" || norm === "bookshop_org") return "Bookshop.org";
  if (norm === "direct" || norm === "direct_store" || norm === "direct_checkout" || norm === "payment_link") {
    return "Direct Store";
  }
  return k;
}

function extractRetailerLinks(config, book) {
  if (!book) return [];
  const storeLinks = safeJsonParse(book.store_links, {});
  const linkEntries = Object.entries(storeLinks || {}).filter(
    ([key, url]) =>
      key !== "price" &&
      key !== "formats" &&
      !key.startsWith("_") &&
      typeof url === "string" &&
      /^(https?:\/\/|\/)/i.test(url.trim()),
  );
  if (linkEntries.length > 0) {
    return linkEntries.map(([label, rawUrl]) => {
      const url = rawUrl.trim();
      return {
        label: formatRetailerLabel(label),
        url,
        external: /^https?:\/\//i.test(url) && !url.includes("demo.plotlint.com"),
      };
    });
  }
  if (config?.demo_mode && String(book.status || "").toLowerCase() === "published") {
    const encodedId = encodeURIComponent(book.book_id);
    return [
      ["kindle", "Kindle (Preview)"],
      ["apple-books", "Apple Books"],
      ["kobo", "Kobo"],
      ["bookshop", "Bookshop.org"],
      ["direct", "Direct Store"],
    ].map(([slug, label]) => ({
      label,
      url: `/demo-store/${encodedId}/${slug}`,
      external: false,
    }));
  }
  return [];
}

function renderBook3d({ book, coverPath, title, badgeText = "", linkHref = "", priorityAlt = "" }) {
  const src = coverPath ? mediaSrc(coverPath) : "";
  if (!src) return "";
  const alt = priorityAlt || `${title || book?.title || "Book"} cover`;
  const inner = `<span class="book-3d">
    <img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}">
  </span>${badgeText ? `<span class="book-3d-caption">${escapeHtml(badgeText)}</span>` : ""}`;
  return linkHref
    ? `<a class="book-3d-wrap" href="${escapeHtml(linkHref)}" aria-label="View ${escapeHtml(title || book?.title || "book")}">${inner}</a>`
    : `<div class="book-3d-wrap">${inner}</div>`;
}

function renderReaderMagnetCard(config, { idPrefix = "page", leadBook = null, fullBleed = false } = {}) {
  const magnet = config?.reader_magnet;
  if (!magnet || !magnet.title) return "";
  const turnstileSiteKey = String(config?.turnstile_site_key || "").trim();
  const excerptHref = leadBook ? `/books/${encodeURIComponent(leadBook.book_id)}#chapter-preview` : "/books";
  const excerptLabel = leadBook
    ? `Read Chapter 1 of ${leadBook.title} Free`
    : "Browse Free Chapter 1 Excerpts";
  const tagVal = String(magnet.tag || "reader-magnet").trim() || "reader-magnet";
  const ctaLabel = String(magnet.cta_label || "Send Me the Free Bonus").trim();
  const desc =
    String(magnet.description || "").trim() ||
    "Enter your email to confirm your subscription and unlock this bonus EPUB edition in your inbox.";
  const coverHtml = magnet.cover_path
    ? renderBook3d({
        coverPath: magnet.cover_path,
        title: magnet.title,
        priorityAlt: `${magnet.title} cover`,
      })
    : "";

  const formHtml = `<form id="${escapeHtml(idPrefix)}-magnet-form" class="subscribe-form magnet-subscribe-form" method="post" action="/api/subscribe">
    <label class="sr-only" for="${escapeHtml(idPrefix)}-magnet-email">Email address for ${escapeHtml(magnet.title)}</label>
    <input id="${escapeHtml(idPrefix)}-magnet-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required>
    <input type="hidden" name="tag" value="${escapeHtml(tagVal)}">
    <div class="hp-field" aria-hidden="true">
      <label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label>
    </div>
    ${turnstileSiteKey ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(turnstileSiteKey)}" style="flex-basis:100%;"></div>` : ""}
    <button class="btn" type="submit">${escapeHtml(ctaLabel)}</button>
  </form>
  <p id="${escapeHtml(idPrefix)}-magnet-msg" class="muted" data-subscribe-msg role="status" aria-live="polite" style="margin-bottom:0.4rem;"></p>`;

  if (fullBleed) {
    return `<section class="full-bleed magnet-band" aria-labelledby="${escapeHtml(idPrefix)}-magnet-heading">
  <div class="container magnet-band-grid${coverHtml ? "" : " is-single"}">
    ${coverHtml ? `<div class="magnet-band-cover">${coverHtml}</div>` : ""}
    <div class="magnet-band-copy">
      <div class="launch-kicker">Free Subscriber Bonus &middot; Email-Gated EPUB</div>
      <h2 id="${escapeHtml(idPrefix)}-magnet-heading">${escapeHtml(magnet.title)}</h2>
      <p class="magnet-band-desc">${escapeHtml(desc)}</p>
      <ul class="magnet-perks">
        <li>Instant EPUB download</li>
        <li>100% spoiler-free before Book 1</li>
        <li>Unsubscribe in one click</li>
      </ul>
      ${formHtml}
      <p class="magnet-band-foot">Prefer to preview in your browser first? <a href="${escapeHtml(excerptHref)}">${escapeHtml(excerptLabel)} &rarr;</a> (public excerpt, no email required).</p>
    </div>
  </div>
</section>`;
  }

  return `<section class="card magnet-card section" aria-labelledby="${escapeHtml(idPrefix)}-magnet-heading">
  <div class="${coverHtml ? "magnet-card-grid" : ""}">
    ${coverHtml ? `<div style="max-width:170px;">${coverHtml}</div>` : ""}
    <div>
      <div class="kicker">Free Subscriber Bonus &middot; Email-Gated EPUB</div>
      <h2 id="${escapeHtml(idPrefix)}-magnet-heading">${escapeHtml(magnet.title)}</h2>
      <p>${escapeHtml(desc)}</p>
      ${formHtml}
      <p class="muted" style="margin:0.35rem 0 0;">Prefer to preview in your browser first? <a href="${escapeHtml(excerptHref)}">${escapeHtml(excerptLabel)} &rarr;</a> (public excerpt, no email required).</p>
    </div>
  </div>
</section>`;
}

export function renderLayout({
  config,
  title,
  description = "",
  content,
  announcements = [],
  canonicalPath = "",
  canonicalUrl = "",
  ogType = "website",
  ogImage = "",
  ogImageAlt = "",
  noindex = false,
  jsonLd = null,
  dashboardShell = false,
  hasFullBleedTop = false,
}) {
  const siteTitle = config?.site_title || config?.author?.name || "PlotLint Press";
  const authorName = config?.author?.name || siteTitle;
  const newsletterName = config?.newsletter_name || `${authorName} Dispatches`;
  const tagline = config?.tagline || config?.author?.tagline || "";
  const subscribeBlurb =
    config?.subscribe_blurb || "New release alerts and behind-the-scenes letters — zero spoilers, ever.";
  const theme = resolveTheme(config);
  const accent = resolveAccessibleAccent(config?.accent_color, theme);
  const themeColor =
    theme === "midnight-ink" ? "#121519" : theme === "coastal-slate" ? "#f2f6f9" : "#faf7f2";
  const pageTitle =
    !title || title === "Home"
      ? tagline
        ? `${siteTitle} — ${tagline}`
        : siteTitle
      : `${title} — ${siteTitle}`;
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const resolvedCanonical = noindex
    ? ""
    : canonicalUrl || (baseUrl ? `${baseUrl}${canonicalPath || "/"}` : "");
  const resolvedDescription = description || tagline || "";
  const isDemo = Boolean(config?.demo_mode);
  const rawOgImage =
    ogImage || config?.og_image || config?.author?.photo || config?.author_photo || (isDemo ? "/assets/og-demo.png" : "");
  const resolvedOgImage = rawOgImage ? absoluteUrl(baseUrl, mediaSrc(rawOgImage)) : "";
  const isOgBanner = rawOgImage.includes("og-");
  const resolvedOgAlt =
    ogImageAlt ||
    (resolvedDescription &&
    !pageTitle.includes(resolvedDescription) &&
    pageTitle.length + resolvedDescription.length < 140
      ? `${pageTitle} — ${resolvedDescription}`
      : pageTitle);
  const twitterCard = ogType === "book" && !isOgBanner ? "summary" : resolvedOgImage ? "summary_large_image" : "summary";
  const turnstileSiteKey = String(config?.turnstile_site_key || "").trim();

  const demoCurrentPath = canonicalPath && canonicalPath.startsWith("/") ? canonicalPath : "/";
  const demoThemeLink = (key, label) => {
    const activeTheme = theme === key;
    const href = `${demoCurrentPath}?theme=${encodeURIComponent(key)}`;
    return `<a href="${escapeHtml(href)}" class="demo-theme-pill${activeTheme ? " is-active" : ""}"${activeTheme ? ' aria-current="true"' : ""}>${escapeHtml(label)}</a>`;
  };
  const demoBarHtml = isDemo
    ? `<div class="demo-bar" role="region" aria-label="Interactive demo controls">
  <div class="container demo-bar-inner">
    <div class="demo-bar-meta">
      <span class="demo-pill-live">Live Read-Only PlotLint Press Demo</span>
      <span class="demo-guard-text">Spoiler guard active</span>
    </div>
    <div class="demo-bar-actions">
      ${
        demoCurrentPath === "/dashboard"
          ? `<a class="demo-nav-pill" href="/">Public Author Site</a>`
          : `<a class="demo-nav-pill" href="/dashboard">Explore Admin CMS &amp; Spoiler Guard</a>`
      }
      <span class="demo-theme-group" role="group" aria-label="Preview site theme">
        ${demoThemeLink("editorial-paper", "Paper")}
        ${demoThemeLink("coastal-slate", "Slate")}
        ${demoThemeLink("midnight-ink", "Midnight")}
      </span>
      <a class="demo-cta-pill" href="https://plotlint.com/pricing">Get PlotLint Press &rarr;</a>
    </div>
  </div>
</div>`
    : "";

  const bannerHtml = (announcements || [])
    .map((a) => {
      const ctaUrl = String(a.cta_url || "").trim();
      const opensModal = ctaUrl === "/newsletter" || ctaUrl === "#subscribe" || ctaUrl === "#footer-subscribe-form";
      const modalAttrs = opensModal
        ? ` data-open-subscribe-modal="1"${a.title ? ` data-modal-title="${escapeHtml(a.title)}"` : ""}`
        : "";
      return `<div class="announcement-banner" role="region" aria-label="Announcement">
  <div class="container announcement-inner">
    <div class="announcement-copy">
      ${a.eyebrow ? `<span class="eyebrow">${escapeHtml(a.eyebrow)}</span>` : ""}
      <strong>${escapeHtml(a.title)}</strong>
      ${a.body ? `<span class="announcement-body">${escapeHtml(a.body)}</span>` : ""}
    </div>
    ${
      a.cta_label && a.cta_url
        ? `<a class="announcement-cta" href="${escapeHtml(a.cta_url)}"${modalAttrs}>${escapeHtml(a.cta_label)} <span aria-hidden="true">&rarr;</span></a>`
        : ""
    }
  </div>
</div>`;
    })
    .join("\n");

  const jsonLdScripts = (Array.isArray(jsonLd) ? jsonLd : jsonLd ? [jsonLd] : [])
    .filter(Boolean)
    .map((item) => `  <script type="application/ld+json">${safeJsonLd(item)}</script>`)
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en" data-theme="${escapeHtml(theme)}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(pageTitle)}</title>
  ${resolvedDescription ? `<meta name="description" content="${escapeHtml(resolvedDescription)}">` : ""}
  <meta name="robots" content="${noindex ? "noindex, nofollow" : "index, follow"}">
  <meta name="theme-color" content="${escapeHtml(themeColor)}">
  ${resolvedCanonical ? `<link rel="canonical" href="${escapeHtml(resolvedCanonical)}">` : ""}
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" type="image/svg+xml" href="/favicon.svg">
  <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <meta property="og:type" content="${escapeHtml(ogType || "website")}">
  <meta property="og:site_name" content="${escapeHtml(siteTitle)}">
  <meta property="og:locale" content="en_US">
  <meta property="og:title" content="${escapeHtml(pageTitle)}">
  ${resolvedDescription ? `<meta property="og:description" content="${escapeHtml(resolvedDescription)}">` : ""}
  ${resolvedCanonical ? `<meta property="og:url" content="${escapeHtml(resolvedCanonical)}">` : ""}
  ${resolvedOgImage ? `<meta property="og:image" content="${escapeHtml(resolvedOgImage)}">` : ""}
  ${resolvedOgImage && isOgBanner ? `<meta property="og:image:width" content="1200">\n  <meta property="og:image:height" content="630">` : ""}
  ${resolvedOgImage ? `<meta property="og:image:alt" content="${escapeHtml(resolvedOgAlt)}">` : ""}
  <meta name="twitter:card" content="${escapeHtml(twitterCard)}">
  <meta name="twitter:title" content="${escapeHtml(pageTitle)}">
  ${resolvedDescription ? `<meta name="twitter:description" content="${escapeHtml(resolvedDescription)}">` : ""}
  ${resolvedOgImage ? `<meta name="twitter:image" content="${escapeHtml(resolvedOgImage)}">` : ""}
  ${resolvedOgImage ? `<meta name="twitter:image:alt" content="${escapeHtml(resolvedOgAlt)}">` : ""}
  <link rel="alternate" type="application/rss+xml" title="${escapeHtml(siteTitle)} RSS" href="/feed.xml">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Fraunces:ital,opsz,wght@0,9..144,600..700;1,9..144,700&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap">
${jsonLdScripts}
  ${turnstileSiteKey ? `<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>` : ""}
  <style>
    :root,
    [data-theme="editorial-paper"] {
      --paper: #faf7f2;
      --paper-alt: #f2ece2;
      --card: #ffffff;
      --ink: #1c1917;
      --muted: #57534e;
      --rule: #e5dfd5;
      --rule-strong: #d4ccc0;
      --field-border: #827b73;
      --header-bg: rgba(250, 247, 242, 0.94);
      --danger: #b42318;
      --accent: ${escapeHtml(accent)};
      --accent-ink: #ffffff;
      --sage: #246a52;
      --sage-soft: #e7f4ee;
      --input-bg: #ffffff;
      --demo-bg: #ebe3d5;
      --demo-ink: #35302c;
      --serif: "Fraunces", Georgia, "Palatino Linotype", serif;
      --prose: "Newsreader", Georgia, "Palatino Linotype", serif;
      --sans: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --hand: "Caveat", Georgia, cursive;
    }
    [data-theme="coastal-slate"] {
      --paper: #f2f6f9;
      --paper-alt: #e4ecf1;
      --card: #ffffff;
      --ink: #16232e;
      --muted: #4f6373;
      --rule: #cbd7e0;
      --rule-strong: #b8c7d4;
      --field-border: #687b8a;
      --header-bg: rgba(242, 246, 249, 0.94);
      --danger: #b42318;
      --accent: ${escapeHtml(accent)};
      --accent-ink: #ffffff;
      --sage: #246a52;
      --sage-soft: #e7f4ee;
      --input-bg: #ffffff;
      --demo-bg: #e4ecf1;
      --demo-ink: #273746;
    }
    [data-theme="midnight-ink"] {
      color-scheme: dark;
      --paper: #121519;
      --paper-alt: #1a1f26;
      --card: #20262e;
      --ink: #ece8df;
      --muted: #9da8b6;
      --rule: #313945;
      --rule-strong: #424d5c;
      --field-border: #6c7785;
      --header-bg: rgba(18, 21, 25, 0.94);
      --danger: #fca5a5;
      --accent: ${escapeHtml(accent)};
      --accent-ink: #121519;
      --sage: #3ecf8e;
      --sage-soft: #182c25;
      --input-bg: #15191f;
      --demo-bg: #1a1f26;
      --demo-ink: #d5dde7;
    }
    *, *::before, *::after { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: var(--paper);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 16px;
      line-height: 1.62;
      overflow-x: clip;
      max-width: 100%;
      -webkit-font-smoothing: antialiased;
    }
    img, svg { max-width: 100%; height: auto; }
    [hidden] { display: none !important; }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }
    .skip-link {
      position: absolute;
      left: -9999px;
      top: 0.75rem;
      z-index: 200;
      padding: 0.65rem 1.1rem;
      background: var(--accent);
      color: var(--accent-ink);
      font-family: var(--sans);
      font-weight: 700;
      border-radius: 8px;
      text-decoration: none;
    }
    .skip-link:focus,
    .skip-link:focus-visible {
      left: 0.75rem;
      outline: 2px solid var(--ink);
      outline-offset: 2px;
    }
    :focus-visible {
      outline: 2px solid var(--accent);
      outline-offset: 2px;
    }
    .announcement-banner :focus-visible {
      outline-color: var(--paper);
    }
    main:focus { outline: none; }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
    a { color: var(--accent); text-decoration-thickness: 1px; text-underline-offset: 3px; }
    a:hover { text-decoration-thickness: 2px; }
    input:not([type="checkbox"]):not([type="radio"]), textarea, select {
      background: var(--input-bg);
      color: var(--ink);
      border: 1px solid var(--field-border);
      border-radius: 10px;
      font-family: var(--sans);
      font-size: 16px;
      min-height: 46px;
      width: 100%;
      min-width: 0;
      max-width: 100%;
    }
    input:not([type="checkbox"]):not([type="radio"])::placeholder,
    textarea::placeholder {
      color: var(--muted);
      opacity: 1;
    }
    input[type="checkbox"], input[type="radio"] {
      width: auto;
      min-height: 20px;
      accent-color: var(--accent);
    }
    .dash-grid-2 { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; }
    .dash-grid-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
    .dash-grid-ann-top { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 0.6rem; }
    .dash-grid-ann-cta { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 110px; gap: 0.6rem; }
    .container { width: min(1060px, calc(100% - 2.5rem)); margin: 0 auto; }
    .demo-bar {
      background: var(--demo-bg);
      color: var(--demo-ink);
      font-family: var(--sans);
      font-size: 0.82rem;
      font-weight: 600;
      padding: 0.25rem 0;
      border-bottom: 1px solid var(--rule);
    }
    .demo-bar-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.35rem 0.9rem;
    }
    .demo-bar-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.5rem;
    }
    .demo-pill-live { font-weight: 700; color: var(--ink); }
    .demo-guard-text { font-weight: 500; color: var(--demo-ink); }
    .demo-bar-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem;
    }
    .demo-bar a {
      display: inline-flex;
      align-items: center;
      min-height: 44px;
      padding: 0 0.65rem;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
      color: var(--ink);
    }
    .demo-nav-pill {
      border: 1px solid var(--rule-strong);
      background: var(--card);
    }
    .demo-theme-group {
      display: inline-flex;
      align-items: center;
      gap: 0.2rem;
    }
    .demo-theme-pill {
      border: 1px solid transparent;
      color: var(--demo-ink);
    }
    .demo-theme-pill.is-active {
      background: var(--ink);
      color: var(--paper);
    }
    .demo-cta-pill {
      background: var(--accent);
      color: var(--accent-ink) !important;
      border: 1px solid var(--accent);
    }
    .announcement-banner {
      background: var(--ink);
      color: var(--paper);
      font-family: var(--sans);
      font-size: 0.85rem;
      line-height: 1.35;
      padding: 0.5rem 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    }
    [data-theme="midnight-ink"] .announcement-banner {
      background: var(--paper-alt);
      color: var(--ink);
      border-bottom-color: var(--rule);
    }
    [data-theme="midnight-ink"] .announcement-banner :focus-visible {
      outline-color: var(--accent);
    }
    .announcement-inner {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.85rem;
    }
    .announcement-copy {
      display: flex;
      flex-wrap: nowrap;
      align-items: center;
      gap: 0.55rem;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
    }
    .announcement-copy .eyebrow {
      flex: 0 0 auto;
      white-space: nowrap;
      background: rgba(255, 255, 255, 0.12);
      color: inherit;
      border: 1px solid rgba(255, 255, 255, 0.22);
      font-size: 0.68rem;
      padding: 0.16rem 0.52rem;
    }
    [data-theme="midnight-ink"] .announcement-copy .eyebrow {
      background: rgba(255, 255, 255, 0.08);
      border-color: var(--rule-strong);
    }
    .announcement-copy strong {
      flex: 0 0 auto;
      white-space: nowrap;
      font-weight: 700;
    }
    .announcement-body {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      opacity: 0.84;
    }
    .announcement-cta {
      flex: 0 0 auto;
      white-space: nowrap;
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-height: 32px;
      padding: 0.34rem 0.9rem;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-ink);
      border: 1px solid rgba(255, 255, 255, 0.16);
      font-family: var(--sans);
      font-size: 0.82rem;
      font-weight: 700;
      letter-spacing: 0.01em;
      text-decoration: none;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.22);
      transition: transform 0.14s ease, filter 0.14s ease, box-shadow 0.14s ease;
    }
    .announcement-cta:hover {
      filter: brightness(1.08);
      transform: translateY(-1px);
      box-shadow: 0 3px 10px rgba(0, 0, 0, 0.28);
      text-decoration: none;
    }
    .eyebrow {
      font-family: var(--sans);
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-weight: 700;
      padding: 0.15rem 0.5rem;
      border-radius: 999px;
      background: var(--accent);
      color: var(--accent-ink);
    }
    .site-header {
      position: sticky;
      top: 0;
      z-index: 30;
      border-bottom: 1px solid var(--rule);
      padding: 0.95rem 0;
      background: var(--header-bg);
      backdrop-filter: blur(8px);
    }
    .nav-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
    }
    .brand {
      font-family: var(--serif);
      font-size: 1.38rem;
      font-weight: 700;
      color: var(--ink);
      text-decoration: none;
      letter-spacing: -0.02em;
    }
    .nav-links {
      display: flex;
      align-items: center;
      gap: 1.5rem;
      font-family: var(--sans);
      font-size: 0.94rem;
    }
    .nav-links a { color: var(--muted); text-decoration: none; font-weight: 500; }
    .nav-links a:hover { color: var(--accent); }
    .press-menu-btn {
      display: none;
      width: 44px;
      height: 44px;
      align-items: center;
      justify-content: center;
      border-radius: 8px;
      border: 1px solid var(--field-border);
      background: var(--card);
      color: var(--ink);
      cursor: pointer;
    }
    .press-mobile-nav {
      display: none;
      flex-direction: column;
      gap: 0.3rem;
      padding: 0.75rem 0 0.35rem;
    }
    .press-mobile-nav.is-open { display: flex; }
    .press-mobile-nav a {
      display: flex;
      align-items: center;
      min-height: 44px;
      padding: 0 0.75rem;
      border-radius: 8px;
      color: var(--ink);
      text-decoration: none;
      font-weight: 500;
    }
    .press-mobile-nav a:hover { background: var(--paper-alt); }
    main { padding: 3rem 0 4.5rem; min-height: 60vh; }
    h1, h2, h3 {
      font-family: var(--serif);
      line-height: 1.15;
      letter-spacing: -0.02em;
      margin-top: 0;
      color: var(--ink);
    }
    h1 { font-size: clamp(2rem, 4vw, 3.1rem); margin-bottom: 0.75rem; }
    h2 { font-size: clamp(1.45rem, 2.5vw, 1.85rem); margin-bottom: 0.9rem; }
    .lead { font-family: var(--prose); font-size: 1.24rem; color: var(--muted); margin-top: 0; line-height: 1.55; }
    .muted { color: var(--muted); font-family: var(--sans); font-size: 0.88rem; }
    .kicker {
      display: inline-flex;
      align-items: center;
      gap: 0.55rem;
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
      margin-bottom: 0.65rem;
    }
    .kicker::before {
      content: "";
      width: 22px;
      height: 2px;
      background: var(--accent);
      display: inline-block;
    }
    .safe-pill {
      display: inline-block;
      margin-top: 0.85rem;
      padding: 0.3rem 0.75rem;
      border-radius: 999px;
      background: var(--sage-soft);
      color: var(--sage);
      font-size: 0.78rem;
      font-weight: 600;
    }
    .hero-showcase {
      display: grid;
      grid-template-columns: minmax(220px, 310px) minmax(0, 1fr);
      gap: 3rem;
      align-items: center;
      padding-bottom: 2.75rem;
      border-bottom: 1px solid var(--rule);
    }
    .hero-cover-link {
      display: block;
      border-radius: 12px;
      overflow: hidden;
      aspect-ratio: 2 / 3;
      box-shadow: 10px 22px 44px rgba(28, 25, 23, 0.25);
      background: #181a1f;
    }
    .hero-cover-link img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .hero-actions { display: flex; flex-wrap: wrap; gap: 0.75rem; margin-top: 1.25rem; }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
      gap: 1.5rem;
    }
    .card {
      background: var(--card);
      border: 1px solid var(--rule);
      border-radius: 16px;
      padding: 1.45rem;
    }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 46px;
      background: var(--accent);
      color: var(--accent-ink);
      font-family: var(--sans);
      font-size: 0.94rem;
      font-weight: 600;
      padding: 0 1.2rem;
      border-radius: 10px;
      border: 1px solid var(--accent);
      text-decoration: none;
      cursor: pointer;
    }
    .btn-sm { min-height: 44px; padding: 0 0.95rem; font-size: 0.86rem; }
    .btn-outline {
      background: var(--card);
      border-color: var(--field-border);
      color: var(--ink);
    }
    .badge {
      display: inline-block;
      font-family: var(--sans);
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 600;
      padding: 0.18rem 0.5rem;
      border: 1px solid var(--rule);
      border-radius: 999px;
      color: var(--muted);
      background: var(--paper-alt);
    }
    .cover-img {
      width: 100%;
      aspect-ratio: 2 / 3;
      object-fit: cover;
      border-radius: 10px;
      border: 1px solid var(--rule);
      margin-bottom: 1rem;
      display: block;
      background: var(--paper-alt);
      box-shadow: 6px 14px 28px rgba(28, 25, 23, 0.14);
    }
    .book-detail-grid {
      display: grid;
      grid-template-columns: minmax(190px, 280px) minmax(0, 1fr);
      gap: 2rem;
      align-items: start;
    }
    .author-hero {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 1.5rem;
      padding-bottom: 2rem;
      border-bottom: 1px solid var(--rule);
    }
    .author-photo {
      width: 104px;
      height: 104px;
      border-radius: 50%;
      object-fit: cover;
      border: 2px solid var(--rule);
      flex-shrink: 0;
    }
    .section { margin-top: 3rem; }
    .site-footer {
      border-top: 1px solid var(--rule);
      background: var(--paper-alt);
      padding: 2.75rem 0;
    }
    .footer-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 1.75rem;
      align-items: start;
    }
    .footer-hand {
      font-family: var(--hand);
      font-size: 1.45rem;
      color: var(--accent);
      font-weight: 700;
      margin: 0 0 0.25rem;
    }
    .subscribe-form {
      display: flex;
      flex-wrap: wrap;
      gap: 0.55rem;
      margin-top: 0.65rem;
    }
    .subscribe-form input[type="email"] {
      flex: 1 1 210px;
      padding: 0.55rem 0.85rem;
    }
    .hp-field {
      position: absolute;
      left: -9999px;
      width: 1px;
      height: 1px;
      overflow: hidden;
    }
    .prose {
      font-family: var(--prose);
      font-size: 1.12rem;
      line-height: 1.72;
      max-width: 720px;
    }
    .prose img { max-width: 100%; height: auto; border-radius: 10px; }
    .prose blockquote {
      border-left: 3px solid var(--accent);
      margin: 1.25rem 0;
      padding: 0.25rem 1.1rem;
      color: var(--muted);
      font-style: italic;
    }
    .magnet-card {
      border-left: 4px solid var(--accent);
      margin-top: 2rem;
    }
    .retailer-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.65rem;
      margin-top: 1rem;
    }
    .badge-connected {
      background: var(--sage-soft);
      color: var(--sage);
      border-color: var(--sage);
    }
    .tag-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem;
      align-items: center;
    }
    details.card summary {
      cursor: pointer;
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      min-height: 44px;
      font-weight: 600;
      color: var(--ink);
    }
    details.card summary::-webkit-details-marker { display: none; }
    details.card summary > span:first-child { flex: 1; }
    details.card summary::after {
      content: "+";
      font-weight: 700;
      color: var(--muted);
      margin-left: 0.35rem;
    }
    details.card[open] summary::after { content: "\\2212"; }
    details.card[open] summary {
      margin-bottom: 0.9rem;
      padding-bottom: 0.65rem;
      border-bottom: 1px solid var(--rule);
    }
    @media (max-width: 760px) {
      .announcement-copy .eyebrow,
      .announcement-body { display: none; }
      .announcement-copy strong { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 0.84rem; }
      .announcement-cta { min-height: 36px; padding: 0.32rem 0.78rem; font-size: 0.8rem; }
      .container { width: calc(100% - 2rem); }
      .nav-links { display: none; }
      .press-menu-btn { display: inline-flex; }
      main { padding: 2rem 0 3.25rem; }
      .dash-grid-2, .dash-grid-3, .dash-grid-ann-top, .dash-grid-ann-cta {
        grid-template-columns: minmax(0, 1fr);
      }
      .hero-showcase {
        grid-template-columns: minmax(0, 1fr);
        gap: 1.6rem;
        text-align: center;
      }
      .hero-cover-link {
        width: 220px;
        margin: 0 auto;
      }
      .kicker { justify-content: center; }
      .hero-actions { justify-content: center; flex-direction: column; }
      .hero-actions .btn { width: 100%; }
      .retailer-actions .btn { width: 100%; }
      .book-detail-grid { grid-template-columns: minmax(0, 1fr); }
    }
    /* Press Dashboard App Shell + Settings */
    body.is-dashboard-shell main.press-shell-main-root {
      padding: 0;
      width: 100%;
      max-width: none;
      margin: 0;
    }
    .press-shell {
      display: grid;
      grid-template-columns: 244px minmax(0, 1fr);
      min-height: 100vh;
      align-items: start;
    }
    .press-sidebar {
      position: sticky;
      top: 0;
      align-self: start;
      height: 100vh;
      overflow-y: auto;
      background: var(--paper-alt);
      border-right: 1px solid var(--rule);
      padding: 1.1rem 0.75rem 1.25rem;
      display: flex;
      flex-direction: column;
      gap: 0.9rem;
      z-index: 60;
    }
    .press-sidebar-brand {
      padding: 0.2rem 0.5rem 0.7rem;
      border-bottom: 1px solid var(--rule);
    }
    .press-sidebar-name {
      font-family: var(--serif);
      font-size: 1.08rem;
      font-weight: 700;
      color: var(--ink);
      line-height: 1.2;
      display: block;
    }
    .press-sidebar-role {
      font-family: var(--sans);
      font-size: 0.76rem;
      color: var(--muted);
      margin-top: 0.15rem;
      display: block;
    }
    .press-nav-group {
      display: grid;
      gap: 0.2rem;
    }
    .press-nav-label {
      font-family: var(--sans);
      font-size: 0.7rem;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--muted);
      padding: 0.35rem 0.55rem 0.15rem;
    }
    .press-nav-btn,
    .press-nav-link {
      appearance: none;
      width: 100%;
      text-align: left;
      background: transparent;
      border: 1px solid transparent;
      border-left: 3px solid transparent;
      border-radius: 8px;
      color: var(--ink);
      font-family: var(--sans);
      font-size: 0.89rem;
      font-weight: 500;
      padding: 0.45rem 0.65rem;
      min-height: 40px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.45rem;
      cursor: pointer;
      text-decoration: none;
    }
    .press-nav-btn:hover,
    .press-nav-link:hover {
      background: var(--card);
    }
    .press-nav-btn.is-active,
    .press-nav-btn[aria-current="page"] {
      background: var(--card);
      border-color: var(--rule);
      border-left-color: var(--accent);
      color: var(--accent);
      font-weight: 700;
    }
    .press-nav-badge {
      font-size: 0.74rem;
      font-weight: 700;
      padding: 0.1rem 0.45rem;
      border-radius: 999px;
      background: var(--paper);
      border: 1px solid var(--rule);
      color: var(--muted);
    }
    .press-nav-badge.is-alert {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-ink);
    }
    .press-sidebar-foot {
      margin-top: auto;
      padding-top: 0.75rem;
      border-top: 1px solid var(--rule);
      display: grid;
      gap: 0.25rem;
    }
    .press-main-col { min-width: 0; }
    .press-main {
      min-width: 0;
      width: 100%;
      max-width: 1360px;
      padding: 1.35rem clamp(1rem, 2.5vw, 2.25rem) 3rem;
    }
    .press-mobile-bar {
      display: none;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      padding: 0.5rem 1rem;
      min-height: 56px;
      background: var(--paper-alt);
      border-bottom: 1px solid var(--rule);
      position: sticky;
      top: 0;
      z-index: 45;
    }
    .press-main-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      padding-bottom: 0.85rem;
      margin-bottom: 1rem;
      border-bottom: 1px solid var(--rule);
    }
    .press-page-title {
      margin: 0;
      font-family: var(--serif);
      font-size: clamp(1.5rem, 2.2vw, 2rem);
      line-height: 1.15;
    }
    .press-view { min-width: 0; }
    .press-drawer-backdrop {
      display: none;
      position: fixed;
      inset: 0;
      background: rgba(18, 21, 25, 0.56);
      z-index: 55;
    }
    .press-drawer-backdrop.is-open { display: block; }
    .press-drawer-close {
      display: none;
      margin-left: auto;
      min-height: 36px;
      padding: 0 0.65rem;
    }
    /* Two-column Settings shell */
    .settings-shell {
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr);
      gap: 1.5rem;
      align-items: start;
    }
    .settings-nav {
      position: sticky;
      top: 1.25rem;
      display: grid;
      gap: 0.3rem;
    }
    .settings-nav-btn {
      appearance: none;
      width: 100%;
      text-align: left;
      background: transparent;
      border: 1px solid transparent;
      border-left: 3px solid transparent;
      border-radius: 9px;
      padding: 0.55rem 0.8rem;
      min-height: 44px;
      color: var(--ink);
      font-family: var(--sans);
      font-size: 0.9rem;
      font-weight: 600;
      cursor: pointer;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
    }
    .settings-nav-btn:hover { background: var(--paper-alt); }
    .settings-nav-btn.is-active,
    .settings-nav-btn[aria-current="page"] {
      background: var(--card);
      border-color: var(--rule);
      border-left-color: var(--accent);
      color: var(--accent);
    }
    .settings-stack {
      display: grid;
      gap: 1.1rem;
    }
    .settings-sec-head h2 {
      margin: 0;
      font-family: var(--serif);
      font-size: 1.35rem;
    }
    .settings-sec-head p {
      margin: 0.3rem 0 0;
      color: var(--muted);
      font-size: 0.92rem;
    }
    @media (max-width: 959px) {
      .press-shell { grid-template-columns: 1fr; }
      .press-mobile-bar { display: flex; }
      .press-sidebar {
        position: fixed;
        top: 0;
        left: 0;
        bottom: 0;
        width: min(288px, 86vw);
        height: 100vh;
        transform: translateX(-105%);
        transition: transform 0.18s ease;
        box-shadow: 0 24px 48px rgba(0, 0, 0, 0.28);
      }
      .press-sidebar.is-open { transform: translateX(0); }
      .press-drawer-close { display: inline-flex; }
      .press-nav-btn, .press-nav-link { min-height: 44px; }
    }
    @media (max-width: 899px) {
      .settings-shell { grid-template-columns: 1fr; gap: 1rem; }
      .settings-nav {
        position: static;
        display: flex;
        flex-wrap: wrap;
        gap: 0.4rem;
      }
      .settings-nav-btn {
        width: auto;
        border: 1px solid var(--field-border);
        border-left-width: 1px;
        border-radius: 999px;
        padding: 0.45rem 0.9rem;
      }
      .settings-nav-btn.is-active,
      .settings-nav-btn[aria-current="page"] {
        border-color: var(--accent);
        background: var(--card);
      }
    }
    /* Author-Friendly Forms, Expandable Guides & Toolbars */
    select {
      height: 46px;
      padding: 0.45rem 0.65rem;
      box-sizing: border-box;
    }
    input:not([type="checkbox"]):not([type="radio"]) {
      height: 46px;
      box-sizing: border-box;
    }
    textarea {
      height: auto;
      box-sizing: border-box;
    }
    .dash-help-card {
      background: var(--card);
      border: 1px solid var(--rule);
      border-left: 4px solid var(--sage);
      border-radius: 14px;
      padding: 0.85rem 1.1rem;
      margin-bottom: 1rem;
    }
    .dash-help-card summary {
      cursor: pointer;
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      font-weight: 700;
      color: var(--ink);
      min-height: 36px;
    }
    .dash-help-card summary::-webkit-details-marker { display: none; }
    .dash-help-card summary::after {
      content: "Show guide \u25BE";
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--accent);
      flex-shrink: 0;
    }
    .dash-help-card[open] summary::after { content: "Hide guide \u25B4"; }
    .dash-help-card[open] summary {
      padding-bottom: 0.65rem;
      margin-bottom: 0.75rem;
      border-bottom: 1px solid var(--rule);
    }
    .dash-help-body {
      display: grid;
      gap: 0.7rem;
      font-size: 0.92rem;
      color: var(--ink);
    }
    .dash-glossary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
      gap: 0.55rem 0.9rem;
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .dash-glossary li {
      background: var(--paper-alt);
      border: 1px solid var(--rule);
      border-radius: 10px;
      padding: 0.55rem 0.75rem;
      font-size: 0.86rem;
      line-height: 1.45;
    }
    .dash-help-links {
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem 1.15rem;
      align-items: center;
      font-size: 0.88rem;
      font-weight: 600;
    }
    .dash-help-links a {
      color: var(--accent);
      text-decoration: underline;
      text-underline-offset: 3px;
    }
    .dash-field {
      position: relative;
      display: flex;
      flex-direction: column;
      gap: 0.3rem;
      min-width: 0;
    }
    .dash-field-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.35rem;
      flex-wrap: nowrap;
    }
    .dash-field-label {
      font-size: 0.88rem;
      font-weight: 600;
      color: var(--ink);
    }
    .dash-field-hint {
      font-size: 0.8rem;
      color: var(--muted);
      line-height: 1.38;
      margin: 0;
    }
    .dash-tip {
      display: inline-block;
      position: static;
      flex-shrink: 0;
    }
    .dash-tip summary {
      cursor: pointer;
      list-style: none;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 999px;
      border: 1px solid var(--field-border);
      background: var(--paper-alt);
      color: var(--ink);
      font-size: 0.74rem;
      font-weight: 700;
      line-height: 1;
    }
    .dash-tip summary::-webkit-details-marker { display: none; }
    .dash-tip[open] summary {
      border-color: var(--accent);
      background: var(--accent);
      color: var(--accent-ink);
    }
    .dash-tip-body {
      position: absolute;
      left: 0;
      right: 0;
      top: 1.85rem;
      z-index: 40;
      padding: 0.6rem 0.75rem;
      border-radius: 9px;
      border: 1px solid var(--field-border);
      background: var(--card);
      color: var(--ink);
      font-size: 0.82rem;
      line-height: 1.45;
      box-shadow: 0 12px 28px rgba(0, 0, 0, 0.16);
    }
    .dash-preset-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
      padding: 0.65rem 0.8rem;
      border-radius: 10px;
      border: 1px solid var(--rule);
      background: var(--paper-alt);
    }
    .dash-md-bar {
      display: flex;
      flex-direction: column;
      gap: 0.4rem;
      padding: 0.45rem 0.65rem;
      border: 1px solid var(--rule);
      border-bottom: none;
      border-radius: 10px 10px 0 0;
      background: var(--paper-alt);
    }
    .dash-md-top {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.4rem;
    }
    .dash-md-links {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.65rem;
      font-size: 0.78rem;
      font-weight: 600;
    }
    .dash-md-sheet {
      border-top: 1px dashed var(--rule);
      padding-top: 0.4rem;
      font-size: 0.78rem;
      color: var(--muted);
    }
    .dash-md-sheet summary {
      cursor: pointer;
      color: var(--ink);
      font-weight: 600;
      list-style: none;
      display: inline-flex;
      align-items: center;
      gap: 0.3rem;
    }
    .dash-md-sheet summary::-webkit-details-marker { display: none; }
    .dash-md-sheet-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(175px, 1fr));
      gap: 0.35rem 0.65rem;
      margin-top: 0.45rem;
      padding: 0.45rem 0.55rem;
      border-radius: 8px;
      background: var(--card);
      border: 1px solid var(--rule);
    }
    .dash-md-sheet-grid code {
      color: var(--ink);
      font-weight: 600;
    }
    .dash-md-bar + textarea {
      border-top-left-radius: 0 !important;
      border-top-right-radius: 0 !important;
    }
    .dash-md-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem;
      align-items: center;
    }
    .dash-md-chip {
      appearance: none;
      border: 1px solid var(--field-border);
      background: var(--card);
      color: var(--ink);
      font-family: var(--sans);
      font-size: 0.78rem;
      font-weight: 600;
      padding: 0.25rem 0.6rem;
      min-height: 32px;
      border-radius: 7px;
      cursor: pointer;
    }
    .dash-md-chip:hover { border-color: var(--accent); color: var(--accent); }
    .dash-advanced {
      border: 1px dashed var(--rule-strong);
      border-radius: 10px;
      padding: 0.55rem 0.8rem;
      background: var(--paper);
    }
    .dash-advanced summary {
      cursor: pointer;
      list-style: none;
      font-size: 0.85rem;
      font-weight: 600;
      color: var(--muted);
      min-height: 32px;
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .dash-advanced summary::-webkit-details-marker { display: none; }
    .dash-advanced summary::after { content: "Expand \u25BE"; font-size: 0.78rem; }
    .dash-advanced[open] summary::after { content: "Collapse \u25B4"; }
    .dash-advanced-inner {
      margin-top: 0.6rem;
      display: grid;
      gap: 0.6rem;
    }
    .dash-ann-preview {
      border-radius: 10px;
      border: 1px solid var(--rule);
      background: var(--ink);
      color: var(--paper);
      padding: 0.75rem 1rem;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.65rem;
      font-size: 0.9rem;
    }
    /* Editorial KPI & Chart.js Visual Reporting */
    .dash-kpi-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 0.85rem;
      margin-bottom: 1rem;
    }
    .dash-kpi-card {
      background: var(--card);
      border: 1px solid var(--rule);
      border-top: 3px solid var(--accent);
      border-radius: 14px;
      padding: 1rem 1.15rem;
      display: grid;
      gap: 0.25rem;
    }
    .dash-kpi-card.is-sage { border-top-color: var(--sage); }
    .dash-kpi-card.is-ink { border-top-color: var(--ink); }
    .dash-kpi-label {
      font-size: 0.76rem;
      font-weight: 700;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .dash-kpi-num {
      font-family: var(--serif);
      font-size: clamp(1.7rem, 2.4vw, 2.15rem);
      font-weight: 700;
      line-height: 1.1;
      color: var(--ink);
    }
    .dash-kpi-sub {
      font-size: 0.84rem;
      color: var(--muted);
    }
    .dash-charts-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 1rem;
      margin-top: 0.5rem;
    }
    .dash-chart-card {
      background: var(--card);
      border: 1px solid var(--rule);
      border-radius: 14px;
      padding: 1.05rem 1.15rem;
      display: grid;
      gap: 0.65rem;
      min-width: 0;
    }
    .dash-chart-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 0.5rem;
      flex-wrap: wrap;
    }
    .dash-chart-head h2,
    .dash-chart-head h3 {
      margin: 0;
      font-family: var(--serif);
      font-size: 1.12rem;
    }
    .dash-chart-sub {
      margin: 0.15rem 0 0;
      font-size: 0.82rem;
      color: var(--muted);
    }
    .dash-chart-wrap {
      position: relative;
      height: 250px;
      width: 100%;
    }
    .dash-chart-wrap.is-compact { height: 210px; }
    @media (max-width: 900px) {
      .dash-charts-grid { grid-template-columns: minmax(0, 1fr); }
    }
    /* Bookstore Launch Showcase System */
    body.has-launch-hero main#main-content {
      padding-top: 0;
    }
    .full-bleed {
      width: 100vw;
      margin-left: calc(50% - 50vw);
    }
    .book-3d-wrap {
      display: inline-block;
      width: 100%;
      text-decoration: none;
      color: inherit;
    }
    .book-3d {
      position: relative;
      display: block;
      width: 100%;
      aspect-ratio: 2 / 3;
      border-radius: 3px 8px 8px 3px;
      background: #141a24;
      box-shadow:
        5px 0 0 -1px #ebe3d3,
        6px 0 0 -1px #c7bba6,
        9px 0 0 -2px #e4dac8,
        10px 0 0 -2px #b7aa94,
        0 20px 42px rgba(8, 12, 18, 0.36),
        0 8px 18px rgba(8, 12, 18, 0.22);
      transition: transform 0.22s ease, box-shadow 0.22s ease;
    }
    [data-theme="midnight-ink"] .book-3d {
      box-shadow:
        5px 0 0 -1px #363e4a,
        6px 0 0 -1px #1e242d,
        9px 0 0 -2px #2c333e,
        10px 0 0 -2px #161a21,
        0 22px 44px rgba(0, 0, 0, 0.55),
        0 8px 18px rgba(0, 0, 0, 0.35);
    }
    .book-3d-wrap:hover .book-3d {
      transform: translateY(-4px);
    }
    .book-3d img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
      border-radius: 3px 8px 8px 3px;
    }
    .book-3d::before {
      content: "";
      position: absolute;
      left: 0;
      top: 0;
      bottom: 0;
      width: 14px;
      background: linear-gradient(90deg, rgba(0, 0, 0, 0.38), rgba(255, 255, 255, 0.14) 45%, transparent);
      border-radius: 3px 0 0 3px;
      pointer-events: none;
      z-index: 2;
    }
    .book-3d-caption {
      display: block;
      margin-top: 0.9rem;
      text-align: center;
      font-family: var(--sans);
      font-size: 0.74rem;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: #f0c878;
    }
    .launch-hero-band {
      background-color: #131a24;
      background-size: cover;
      background-position: center;
      color: #faf6ee;
      padding: 2.15rem 0 3.5rem;
      border-bottom: 3px solid #f0c878;
    }
    .launch-nameplate {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 0.65rem 1.25rem;
      padding-bottom: 1.25rem;
      margin-bottom: 2rem;
      border-bottom: 1px solid rgba(250, 246, 238, 0.18);
    }
    .launch-nameplate h1 {
      margin: 0;
      font-family: var(--serif);
      font-size: clamp(1.55rem, 2.2vw, 1.95rem);
      color: #fdfaf3;
      line-height: 1.1;
    }
    .launch-nameplate-tag {
      font-size: 0.8rem;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: #f0c878;
    }
    .launch-hero-grid {
      display: grid;
      grid-template-columns: minmax(220px, 305px) minmax(0, 1fr);
      gap: 3.1rem;
      align-items: center;
    }
    .launch-kicker {
      font-family: var(--sans);
      font-size: 0.76rem;
      font-weight: 700;
      letter-spacing: 0.13em;
      text-transform: uppercase;
      color: #f0c878;
      margin-bottom: 0.6rem;
    }
    .launch-title {
      font-family: var(--serif);
      font-size: clamp(2.1rem, 3.8vw, 3.1rem);
      line-height: 1.06;
      color: #ffffff;
      margin: 0 0 0.85rem;
    }
    .launch-blurb {
      font-family: var(--prose);
      font-size: 1.2rem;
      line-height: 1.6;
      color: rgba(250, 246, 238, 0.9);
      margin: 0 0 1.35rem;
      max-width: 58ch;
    }
    .launch-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 0.7rem;
      margin-bottom: 1.15rem;
    }
    .btn-hero-ghost {
      background: rgba(255, 255, 255, 0.1);
      color: #fdfaf3;
      border-color: rgba(255, 255, 255, 0.34);
    }
    .btn-hero-ghost:hover {
      background: rgba(255, 255, 255, 0.18);
      color: #ffffff;
    }
    .launch-retailers {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.45rem;
      font-size: 0.82rem;
      color: rgba(250, 246, 238, 0.78);
    }
    .launch-retailer-chip {
      display: inline-flex;
      align-items: center;
      min-height: 34px;
      padding: 0.25rem 0.78rem;
      border-radius: 999px;
      border: 1px solid rgba(250, 246, 238, 0.28);
      background: rgba(255, 255, 255, 0.08);
      color: #fdfaf3;
      text-decoration: none;
      font-weight: 600;
      font-size: 0.82rem;
    }
    .launch-retailer-chip:hover {
      background: rgba(240, 200, 120, 0.18);
      border-color: #f0c878;
      color: #ffffff;
      text-decoration: none;
    }
    .launch-safe-seal {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      margin-top: 1rem;
      padding: 0.28rem 0.78rem;
      border-radius: 999px;
      background: rgba(20, 48, 39, 0.86);
      border: 1px solid rgba(94, 212, 162, 0.45);
      color: #b7f4d8;
      font-size: 0.78rem;
      font-weight: 600;
    }
    .praise-band {
      background: var(--paper-alt);
      border-bottom: 1px solid var(--rule);
      padding: 2.1rem 0;
    }
    .praise-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.5rem;
    }
    .praise-item {
      border-left: 3px solid var(--accent);
      padding-left: 1rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.45rem;
    }
    .praise-quote {
      font-family: var(--prose);
      font-style: italic;
      font-size: 1.03rem;
      line-height: 1.52;
      color: var(--ink);
      margin: 0;
    }
    .praise-src {
      font-size: 0.76rem;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
    }
    .excerpt-page {
      background: #fffdf9;
      color: #1c1917;
      border: 1px solid var(--rule-strong);
      border-radius: 16px;
      padding: 2.2rem clamp(1.25rem, 4vw, 3.2rem);
      box-shadow: 0 14px 36px rgba(28, 25, 23, 0.07);
    }
    [data-theme="midnight-ink"] .excerpt-page {
      background: var(--card);
      color: var(--ink);
      box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
    }
    .excerpt-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 0.5rem;
      border-bottom: 1px solid var(--rule);
      padding-bottom: 0.8rem;
      margin-bottom: 1.45rem;
      font-size: 0.76rem;
      font-weight: 700;
      letter-spacing: 0.11em;
      text-transform: uppercase;
      color: var(--muted);
    }
    .excerpt-ornament {
      text-align: center;
      font-size: 1.15rem;
      color: var(--accent);
      margin-bottom: 0.35rem;
    }
    .excerpt-prose {
      font-family: var(--prose);
      font-size: 1.15rem;
      line-height: 1.78;
      max-width: 66ch;
      margin: 0 auto;
    }
    .dropcap::first-letter {
      float: left;
      font-family: var(--serif);
      font-size: 3.55rem;
      line-height: 0.84;
      padding: 0.12rem 0.55rem 0 0;
      color: var(--accent);
      font-weight: 700;
    }
    .shelf-head {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      flex-wrap: wrap;
      gap: 0.5rem 1rem;
      margin-bottom: 1.35rem;
    }
    .shelf-head h2 { margin-bottom: 0; }
    .shelf-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1.65rem;
    }
    .shelf-card {
      background: var(--card);
      border: 1px solid var(--rule);
      border-radius: 16px;
      padding: 1.3rem;
      display: flex;
      flex-direction: column;
      gap: 0.65rem;
    }
    .shelf-card-cover {
      max-width: 240px;
      width: 100%;
      margin: 0 auto 0.5rem;
    }
    .shelf-card h3 {
      margin: 0;
      font-size: 1.28rem;
    }
    .shelf-card h3 a {
      color: var(--ink);
      text-decoration: none;
    }
    .shelf-card h3 a:hover {
      color: var(--accent);
      text-decoration: underline;
    }
    .magnet-band {
      background-color: #161d29;
      background-image:
        radial-gradient(circle at 22% 48%, rgba(184, 54, 48, 0.2), transparent 52%),
        linear-gradient(120deg, #121822 0%, #1d2736 100%);
      color: #faf6ee;
      padding: 3.25rem 0;
      margin-top: 3rem;
      border-top: 2px solid #f0c878;
      border-bottom: 2px solid #f0c878;
    }
    .magnet-band-grid {
      display: grid;
      grid-template-columns: minmax(170px, 225px) minmax(0, 1fr);
      gap: 2.75rem;
      align-items: center;
    }
    .magnet-band-grid.is-single {
      grid-template-columns: minmax(0, 1fr);
    }
    .magnet-band h2 { color: #ffffff; margin-bottom: 0.65rem; }
    .magnet-band-desc { color: rgba(250, 246, 238, 0.88); max-width: 58ch; margin: 0 0 0.9rem; }
    .magnet-perks {
      display: flex;
      flex-wrap: wrap;
      gap: 0.45rem 1.2rem;
      list-style: none;
      margin: 0 0 0.85rem;
      padding: 0;
      font-size: 0.84rem;
      font-weight: 600;
      color: #f0c878;
    }
    .magnet-band input[type="email"] {
      background: #ffffff;
      color: #1c1917;
      border-color: rgba(255, 255, 255, 0.4);
    }
    .magnet-band input[type="email"]::placeholder {
      color: #57534e;
    }
    .magnet-band .muted { color: rgba(250, 246, 238, 0.85); }
    .magnet-band-foot {
      margin: 0.4rem 0 0;
      font-size: 0.88rem;
      color: rgba(250, 246, 238, 0.8);
    }
    .magnet-band-foot a { color: #f0c878; font-weight: 600; }
    .magnet-card-grid {
      display: grid;
      grid-template-columns: 165px minmax(0, 1fr);
      gap: 1.5rem;
      align-items: center;
    }
    .author-spread {
      background: var(--paper-alt);
      border: 1px solid var(--rule);
      border-radius: 18px;
      padding: 2rem clamp(1.25rem, 3.5vw, 2.5rem);
      display: grid;
      grid-template-columns: 170px minmax(0, 1fr);
      gap: 2rem;
      align-items: center;
    }
    .author-spread.no-photo { grid-template-columns: minmax(0, 1fr); }
    .author-spread .author-photo {
      width: 170px;
      height: 170px;
      border-radius: 50%;
      object-fit: cover;
      background: #faf6ee;
      border: 3px solid var(--card);
      box-shadow: 0 0 0 2px var(--accent), 0 12px 26px rgba(0, 0, 0, 0.14);
    }
    .detail-hero-band {
      background-color: #141c27;
      background-size: cover;
      background-position: center;
      color: #faf6ee;
      padding: 2.5rem 0 3rem;
      border-bottom: 3px solid #f0c878;
      margin-bottom: 2.5rem;
    }
    .detail-hero-band a:not(.btn):not(.launch-retailer-chip) { color: #f0c878; }
    @media (max-width: 860px) {
      .launch-hero-grid,
      .magnet-band-grid,
      .author-spread,
      .magnet-card-grid {
        grid-template-columns: minmax(0, 1fr);
        gap: 1.65rem;
      }
      .launch-hero-grid > div:first-child,
      .magnet-band-cover,
      .author-spread .author-photo {
        max-width: 220px;
        margin: 0 auto;
      }
      .launch-hero-grid > div:last-child,
      .author-spread { text-align: center; }
      .launch-actions,
      .launch-retailers,
      .magnet-perks { justify-content: center; }
      .praise-grid,
      .shelf-grid { grid-template-columns: minmax(0, 1fr); }
    }
    /* Reader Signup Modal */
    .press-modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 1200;
      background: rgba(13, 19, 29, 0.74);
      backdrop-filter: blur(4px);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 1.25rem;
      overflow-y: auto;
    }
    .press-modal {
      position: relative;
      width: min(640px, 100%);
      background-color: var(--card);
      color: var(--ink);
      border: 1px solid var(--rule-strong);
      border-top: 4px solid var(--accent);
      border-radius: 18px;
      box-shadow: 0 28px 64px rgba(0, 0, 0, 0.44);
      padding: 1.75rem 1.85rem;
      margin: auto;
    }
    .press-modal-close {
      position: absolute;
      top: 0.85rem;
      right: 0.85rem;
      width: 40px;
      height: 40px;
      border-radius: 10px;
      border: 1px solid var(--rule-strong);
      background: var(--paper-alt);
      color: var(--ink);
      font-size: 1.35rem;
      line-height: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }
    .press-modal-close:hover {
      border-color: var(--accent);
      color: var(--accent);
    }
    .press-modal-grid {
      display: grid;
      grid-template-columns: 158px minmax(0, 1fr);
      gap: 1.5rem;
      align-items: center;
    }
    .press-modal-perks {
      display: flex;
      flex-wrap: wrap;
      gap: 0.35rem 0.9rem;
      list-style: none;
      padding: 0;
      margin: 0.55rem 0 0.85rem;
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--sage);
    }
    @media (max-width: 620px) {
      .press-modal { padding: 1.4rem 1.2rem; }
      .press-modal-grid { grid-template-columns: minmax(0, 1fr); gap: 1.15rem; }
      .press-modal-cover { max-width: 132px; margin: 0 auto; }
    }
  </style>
</head>
<body class="theme-${escapeHtml(theme)}${dashboardShell ? " is-dashboard-shell" : ""}${hasFullBleedTop ? " has-launch-hero" : ""}">
  <a class="skip-link" href="#main-content">Skip to main content</a>
  ${demoBarHtml}
  ${
    dashboardShell
      ? ""
      : `${bannerHtml}
  <header class="site-header">
    <div class="container">
      <div class="nav-bar">
        <a class="brand" href="/">${escapeHtml(siteTitle)}</a>
        <nav class="nav-links" aria-label="Primary">
          <a href="/"${canonicalPath === "/" ? ' aria-current="page"' : ""}>Home</a>
          <a href="/books"${canonicalPath === "/books" || canonicalPath.startsWith("/books/") ? ' aria-current="page"' : ""}>Books</a>
          <a href="/blog"${canonicalPath === "/blog" || canonicalPath.startsWith("/blog/") ? ' aria-current="page"' : ""}>Blog</a>
          <a href="/about"${canonicalPath === "/about" ? ' aria-current="page"' : ""}>About</a>
          <a href="/newsletter"${canonicalPath === "/newsletter" ? ' aria-current="page"' : ""}>Newsletter</a>
        </nav>
        <button id="press-menu-btn" class="press-menu-btn" type="button" aria-label="Toggle navigation" aria-expanded="false" aria-controls="press-mobile-nav">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M4 7H20M4 12H20M4 17H20" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>
          </svg>
        </button>
      </div>
      <nav id="press-mobile-nav" class="press-mobile-nav" aria-label="Mobile navigation" hidden>
        <a href="/"${canonicalPath === "/" ? ' aria-current="page"' : ""}>Home</a>
        <a href="/books"${canonicalPath === "/books" || canonicalPath.startsWith("/books/") ? ' aria-current="page"' : ""}>Books</a>
        <a href="/blog"${canonicalPath === "/blog" || canonicalPath.startsWith("/blog/") ? ' aria-current="page"' : ""}>Blog</a>
        <a href="/about"${canonicalPath === "/about" ? ' aria-current="page"' : ""}>About</a>
        <a href="/newsletter"${canonicalPath === "/newsletter" ? ' aria-current="page"' : ""}>Newsletter</a>
      </nav>
    </div>
  </header>`
  }
  <main id="main-content" tabindex="-1" class="${dashboardShell ? "press-shell-main-root" : "container"}">
    ${content}
  </main>
  ${
    dashboardShell
      ? ""
      : (() => {
          const m = config?.reader_magnet;
          const hasMagnet = Boolean(m && m.title);
          const mTag = hasMagnet ? String(m.tag || "reader-magnet").trim() || "reader-magnet" : "";
          const mCta = hasMagnet ? String(m.cta_label || "Send Me the Free Bonus").trim() : "Subscribe Free";
          const mDesc = hasMagnet
            ? String(m.description || "").trim() || subscribeBlurb
            : subscribeBlurb;
          const mCover =
            hasMagnet && m.cover_path
              ? `<div class="press-modal-cover">${renderBook3d({ coverPath: m.cover_path, title: m.title })}</div>`
              : "";
          const defaultModalTitle = hasMagnet
            ? `Follow ${authorName} & Get ${m.title}`
            : `Follow ${authorName}`;

          return `<footer class="site-footer">
    <div class="container footer-grid">
      <div>
        <strong>${escapeHtml(newsletterName)}</strong>
        ${tagline ? `<p class="muted">${escapeHtml(tagline)}</p>` : ""}
        <p class="muted">&copy; ${new Date().getUTCFullYear()} ${escapeHtml(authorName)} &middot; <a href="/feed.xml">RSS</a> &middot; <a href="/sitemap.xml">Sitemap</a></p>
      </div>
      <div>
        <p class="footer-hand">Zero spoilers, ever.</p>
        <label for="footer-subscribe-email"><strong>Subscribe to reader dispatches</strong> &mdash; ${escapeHtml(subscribeBlurb)}</label>
        <form id="footer-subscribe-form" class="subscribe-form" method="post" action="/api/subscribe">
          <input id="footer-subscribe-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required>
          <div class="hp-field" aria-hidden="true">
            <label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label>
          </div>
          ${turnstileSiteKey ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(turnstileSiteKey)}" style="flex-basis:100%;"></div>` : ""}
          <button class="btn" type="submit">Subscribe</button>
        </form>
        <p id="footer-subscribe-msg" class="muted" role="status" aria-live="polite"></p>
      </div>
    </div>
  </footer>
  <div id="press-subscribe-modal" class="press-modal-backdrop" hidden>
    <div class="press-modal" role="dialog" aria-modal="true" aria-labelledby="press-modal-title">
      <button type="button" id="press-modal-close" class="press-modal-close" aria-label="Close signup dialog">&times;</button>
      <div class="${mCover ? "press-modal-grid" : ""}">
        ${mCover}
        <div>
          <div class="kicker">${escapeHtml(hasMagnet ? "Free Subscriber Bonus · Zero Spoilers" : `${newsletterName} · Zero Spoilers`)}</div>
          <h2 id="press-modal-title" style="padding-right:2.2rem;margin-bottom:0.5rem;">${escapeHtml(defaultModalTitle)}</h2>
          <p style="margin:0 0 0.5rem;">${escapeHtml(mDesc)}</p>
          <ul class="press-modal-perks">
            ${hasMagnet ? "<li>Free EPUB bonus included</li>" : ""}
            <li>New chapter &amp; release alerts</li>
            <li>Zero spoilers, ever</li>
          </ul>
          <form id="modal-subscribe-form" class="subscribe-form" method="post" action="/api/subscribe">
            <label class="sr-only" for="modal-subscribe-email">Email address to follow ${escapeHtml(authorName)}</label>
            <input id="modal-subscribe-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required>
            ${mTag ? `<input type="hidden" name="tag" value="${escapeHtml(mTag)}">` : ""}
            <div class="hp-field" aria-hidden="true">
              <label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label>
            </div>
            ${turnstileSiteKey ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(turnstileSiteKey)}" style="flex-basis:100%;"></div>` : ""}
            <button class="btn" type="submit">${escapeHtml(mCta)}</button>
          </form>
          <p id="modal-subscribe-msg" class="muted" data-subscribe-msg role="status" aria-live="polite" style="margin:0.55rem 0 0;"></p>
        </div>
      </div>
    </div>
  </div>`;
        })()
  }
  <script>
    (function () {
      var mBtn = document.getElementById("press-menu-btn");
      var mNav = document.getElementById("press-mobile-nav");
      if (mBtn && mNav) {
        function setMenu(open, restore) {
          mNav.hidden = !open;
          mNav.classList.toggle("is-open", open);
          mBtn.setAttribute("aria-expanded", open ? "true" : "false");
          if (!open && restore) mBtn.focus();
        }
        mBtn.addEventListener("click", function () {
          setMenu(mNav.hidden, false);
        });
        mNav.querySelectorAll("a").forEach(function (lnk) {
          lnk.addEventListener("click", function () { setMenu(false, false); });
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && !mNav.hidden) {
            setMenu(false, true);
          }
        });
      }
      var subModal = document.getElementById("press-subscribe-modal");
      var subClose = document.getElementById("press-modal-close");
      var subTitle = document.getElementById("press-modal-title");
      var subEmail = document.getElementById("modal-subscribe-email");
      var defaultSubTitle = subTitle ? subTitle.textContent : "";
      var lastSubTrigger = null;
      function openSubModal(trigger) {
        if (!subModal) return;
        lastSubTrigger = trigger || document.activeElement;
        if (subTitle) {
          var customTitle = trigger && trigger.getAttribute("data-modal-title");
          subTitle.textContent = customTitle || defaultSubTitle;
        }
        subModal.hidden = false;
        document.body.style.overflow = "hidden";
        if (subEmail) setTimeout(function () { subEmail.focus(); }, 20);
      }
      function closeSubModal() {
        if (!subModal || subModal.hidden) return;
        subModal.hidden = true;
        document.body.style.overflow = "";
        if (lastSubTrigger && typeof lastSubTrigger.focus === "function") {
          lastSubTrigger.focus();
        }
      }
      if (subModal) {
        document.addEventListener("click", function (e) {
          var trig = e.target && e.target.closest && e.target.closest("[data-open-subscribe-modal], a[href='#footer-subscribe-form'], a[href='#subscribe']");
          if (!trig) return;
          e.preventDefault();
          openSubModal(trig);
        });
        if (subClose) subClose.addEventListener("click", closeSubModal);
        subModal.addEventListener("click", function (e) {
          if (e.target === subModal) closeSubModal();
        });
        document.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && !subModal.hidden) closeSubModal();
        });
      }
      var forms = document.querySelectorAll("form.subscribe-form");
      if (!forms.length || !window.fetch) return;
      forms.forEach(function (form) {
        var msg =
          (form.parentElement && form.parentElement.querySelector("[data-subscribe-msg]")) ||
          document.getElementById("footer-subscribe-msg");
        form.addEventListener("submit", function (e) {
          e.preventDefault();
          var data = new FormData(form);
          var payload = {
            email: data.get("email"),
            company: data.get("company"),
            turnstile_token: data.get("cf-turnstile-response") || ""
          };
          var tagVal = data.get("tag");
          if (tagVal) payload.tag = String(tagVal);
          if (msg) msg.textContent = "Sending...";
          fetch("/api/subscribe", {
            method: "POST",
            headers: { "content-type": "application/json", "accept": "application/json" },
            body: JSON.stringify(payload)
          })
            .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, body: j }; }); })
            .then(function (res) {
              if (!msg) return;
              if (!res.ok) {
                msg.textContent = (res.body && res.body.error) || "Subscription failed.";
              } else if (res.body && res.body.demo) {
                msg.textContent = res.body.message || "Demo mode: subscription simulated.";
                if (res.body.magnet_preview_url) {
                  msg.appendChild(document.createTextNode(" "));
                  var lnk = document.createElement("a");
                  lnk.href = String(res.body.magnet_preview_url);
                  lnk.className = "btn btn-sm btn-outline";
                  lnk.style.marginTop = "0.45rem";
                  lnk.textContent = "Preview Bonus Download \u2192";
                  msg.appendChild(lnk);
                }
              } else if (res.body.status === "active") {
                msg.textContent = "You are subscribed.";
                form.reset();
              } else {
                msg.textContent = payload.tag
                  ? "Check your inbox to confirm your subscription and unlock your bonus."
                  : "Check your inbox to confirm your subscription.";
                form.reset();
              }
            })
            .catch(function () {
              if (msg) msg.textContent = "Network error. Please try again.";
            });
        });
      });
    })();
  </script>
  <script src="/api/beta-feedback.js" data-feedback-endpoint="https://app.plotlint.com/api/feedback" data-feedback-source="press" defer></script>
</body>
</html>`;
}

export function renderHomePage({ config, books = [], latestPosts = [], announcements = [] }) {
  const authorName = config?.author?.name || config?.site_title || "Author";
  const tagline = config?.tagline || config?.author?.tagline || "";
  const bio = config?.author?.bio || "";
  const authorPhoto = config?.author?.photo || config?.author_photo || "";
  const heroImage = config?.hero_image ? mediaSrc(config.hero_image) : "";
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const praiseList = Array.isArray(config?.praise) ? config.praise : [];

  const leadBook = books[0];
  const leadArtifacts = safeJsonParse(leadBook?.artifacts, {});
  const leadRetailers = extractRetailerLinks(config, leadBook);
  const sampleParagraphs = Array.isArray(leadArtifacts.sample_excerpt)
    ? leadArtifacts.sample_excerpt
    : typeof leadArtifacts.sample_excerpt === "string" && leadArtifacts.sample_excerpt.trim()
      ? leadArtifacts.sample_excerpt.split(/\n{2,}/).filter(Boolean)
      : [];

  const heroBgStyle = heroImage
    ? `background-image: linear-gradient(100deg, rgba(13,19,29,0.72) 0%, rgba(13,19,29,0.88) 54%, rgba(13,19,29,0.95) 100%), url('${escapeHtml(heroImage)}');`
    : `background-image: radial-gradient(circle at 22% 45%, rgba(184, 54, 48, 0.22), transparent 55%), linear-gradient(125deg, #131a24 0%, #1d2838 100%);`;

  const hasFeaturedShowcase = Boolean(leadBook && leadBook.cover_path);
  const heroSectionHtml = hasFeaturedShowcase
    ? `<section class="full-bleed launch-hero-band" style="${heroBgStyle}">
  <div class="container">
    <div class="launch-nameplate">
      <h1>${escapeHtml(authorName)}</h1>
      ${tagline ? `<div class="launch-nameplate-tag">${escapeHtml(tagline)}</div>` : ""}
    </div>
    <div class="launch-hero-grid">
      <div>
        ${renderBook3d({
          book: leadBook,
          coverPath: leadBook.cover_path,
          title: leadBook.title,
          linkHref: `/books/${encodeURIComponent(leadBook.book_id)}`,
          badgeText: `${formatBookStatus(leadBook.status)} · Book ${leadBook.number}`,
        })}
      </div>
      <div>
        <div class="launch-kicker">${escapeHtml(leadBook.series_title || leadBook.series_slug)} &middot; Book ${escapeHtml(leadBook.number)}</div>
        <h2 class="launch-title">${escapeHtml(leadBook.title)}</h2>
        ${leadBook.blurb ? `<p class="launch-blurb">${escapeHtml(leadBook.blurb)}</p>` : ""}
        <div class="launch-actions">
          <a class="btn" href="/books/${escapeHtml(leadBook.book_id)}#chapter-preview">Read Chapter 1 Excerpt</a>
          ${
            leadArtifacts.epub_path
              ? `<a class="btn btn-hero-ghost" href="${escapeHtml(mediaSrc(leadArtifacts.epub_path))}" download>Free EPUB Sample</a>`
              : ""
          }
          <a class="btn btn-hero-ghost" href="/books">Explore Series (${books.length})</a>
        </div>
        ${
          leadRetailers.length
            ? `<div class="launch-retailers">
          <span>Where to read:</span>
          ${leadRetailers
            .map(
              (r) =>
                `<a class="launch-retailer-chip" href="${escapeHtml(r.url)}"${r.external ? ' rel="noopener noreferrer"' : ""}>${escapeHtml(r.label)}</a>`,
            )
            .join("")}
        </div>`
            : ""
        }
        <div><span class="launch-safe-seal">Spoiler-Safe Canon &middot; Zero future book leaks</span></div>
      </div>
    </div>
  </div>
</section>`
    : `<section class="author-hero section" style="margin-top:0;">
  ${authorPhoto ? `<img class="author-photo" src="${escapeHtml(mediaSrc(authorPhoto))}" alt="${escapeHtml(authorName)}">` : ""}
  <div>
    <h1>${escapeHtml(authorName)}</h1>
    ${tagline ? `<p class="lead">${escapeHtml(tagline)}</p>` : ""}
    ${bio ? `<p>${escapeHtml(bio)}</p>` : ""}
    <div class="hero-actions"><a class="btn" href="/books">Explore the Books</a> <a class="btn btn-outline" href="/blog">Read the Blog</a></div>
  </div>
</section>`;

  const praiseHtml = praiseList.length
    ? `<section class="full-bleed praise-band" aria-label="Editorial praise">
  <div class="container praise-grid">
    ${praiseList
      .slice(0, 3)
      .map(
        (p) => `<blockquote class="praise-item" style="margin:0;">
      <p class="praise-quote">&ldquo;${escapeHtml(p.quote)}&rdquo;</p>
      <footer class="praise-src">${escapeHtml(p.attribution)}${p.source ? ` &middot; ${escapeHtml(p.source)}` : ""}</footer>
    </blockquote>`,
      )
      .join("\n    ")}
  </div>
</section>`
    : "";

  const excerptShowcaseHtml =
    hasFeaturedShowcase && sampleParagraphs.length
      ? `<section class="section" aria-labelledby="home-excerpt-heading">
  <div class="excerpt-page">
    <div class="excerpt-header">
      <span>Look Inside &middot; Chapter Preview</span>
      <span>${escapeHtml(leadBook.title)} &middot; ${leadBook.word_count > 0 ? `${leadBook.word_count.toLocaleString("en-US")} words` : "Spoiler-Safe Sample"}</span>
    </div>
    <div class="excerpt-ornament" aria-hidden="true">&#10086;</div>
    <h2 id="home-excerpt-heading" style="text-align:center;margin-bottom:1.35rem;">${escapeHtml(leadArtifacts.sample_title || "Chapter One")}</h2>
    <div class="excerpt-prose">
      ${sampleParagraphs
        .slice(0, 2)
        .map((p, idx) => `<p${idx === 0 ? ' class="dropcap"' : ""}>${escapeHtml(p)}</p>`)
        .join("\n      ")}
      <div class="hero-actions" style="justify-content:center;margin-top:1.5rem;">
        <a class="btn" href="/books/${escapeHtml(leadBook.book_id)}#chapter-preview">Continue Reading Chapter 1 &rarr;</a>
        ${
          leadArtifacts.epub_path
            ? `<a class="btn btn-outline" href="${escapeHtml(mediaSrc(leadArtifacts.epub_path))}" download>Download Free EPUB</a>`
            : ""
        }
      </div>
    </div>
  </div>
</section>`
      : "";

  const booksHtml = books.length
    ? `<div class="shelf-grid">${books
        .slice(0, 6)
        .map((b) => {
          const stats = [];
          if (b.word_count > 0) stats.push(`${b.word_count.toLocaleString("en-US")} words`);
          if (b.chapter_count > 0) stats.push(`${b.chapter_count} chapters`);
          return `<article class="shelf-card">
  ${
    b.cover_path
      ? `<div class="shelf-card-cover">${renderBook3d({
          book: b,
          coverPath: b.cover_path,
          title: b.title,
          linkHref: `/books/${encodeURIComponent(b.book_id)}`,
        })}</div>`
      : ""
  }
  <div class="muted" style="font-weight:700;letter-spacing:0.05em;text-transform:uppercase;font-size:0.74rem;">Book ${String(b.number).padStart(2, "0")} <span class="badge">${escapeHtml(formatBookStatus(b.status))}</span></div>
  <h3><a href="/books/${escapeHtml(b.book_id)}">${escapeHtml(b.title)}</a></h3>
  ${b.blurb ? `<p style="margin:0;font-size:0.94rem;">${escapeHtml(b.blurb)}</p>` : ""}
  ${stats.length ? `<p class="muted" style="margin:auto 0 0;">${escapeHtml(stats.join(" · "))}</p>` : ""}
</article>`;
        })
        .join("\n")}</div>`
    : `<p class="muted">No books cataloged yet.</p>`;

  const magnetCardHtml = renderReaderMagnetCard(config, {
    idPrefix: "home",
    leadBook,
    fullBleed: true,
  });

  const authorSpreadHtml = hasFeaturedShowcase
    ? `<section class="section" aria-labelledby="home-author-heading">
  <div class="author-spread${authorPhoto ? "" : " no-photo"}">
    ${authorPhoto ? `<img class="author-photo" src="${escapeHtml(mediaSrc(authorPhoto))}" alt="${escapeHtml(authorName)}">` : ""}
    <div>
      <div class="kicker">Meet the Author</div>
      <h2 id="home-author-heading">${escapeHtml(authorName)}</h2>
      ${bio ? `<p style="margin-top:0;">${escapeHtml(bio)}</p>` : ""}
      <p style="font-family:var(--hand);font-size:1.55rem;color:var(--accent);margin:0 0 0.5rem;">&mdash; ${escapeHtml(authorName)}</p>
      <a href="/about" style="font-weight:600;">About ${escapeHtml(authorName)} &amp; Series Guide &rarr;</a>
    </div>
  </div>
</section>`
    : "";

  const postsHtml = latestPosts.length
    ? `<div class="grid">${latestPosts
        .map(
          (p) => `<article class="card">
  <div class="muted">${escapeHtml(formatDate(p.publish_at))}${p.category ? ` &middot; <span class="badge">${escapeHtml(p.category)}</span>` : ""}</div>
  <h3 style="margin-top:0.55rem;"><a href="/blog/${escapeHtml(p.id)}" style="color:var(--ink);text-decoration:none;">${escapeHtml(p.title)}</a></h3>
  ${p.dek ? `<p>${escapeHtml(p.dek)}</p>` : p.excerpt ? `<p>${escapeHtml(p.excerpt)}</p>` : ""}
  <p style="margin-bottom:0;"><a href="/blog/${escapeHtml(p.id)}">Read Dispatch &rarr;</a></p>
</article>`,
        )
        .join("\n")}</div>`
    : `<p class="muted">No published dispatches yet.</p>`;

  const content = `${heroSectionHtml}
${praiseHtml}
${excerptShowcaseHtml}
<section class="section">
  <div class="shelf-head">
    <h2>${escapeHtml(leadBook?.series_title || "Books")}</h2>
    <a href="/books" style="font-weight:600;">Browse Full Reading Order (${books.length}) &rarr;</a>
  </div>
  ${booksHtml}
</section>
${magnetCardHtml}
${authorSpreadHtml}
<section class="section">
  <div class="shelf-head">
    <h2>Latest Field Notes</h2>
    <a href="/blog" style="font-weight:600;">All Dispatches &rarr;</a>
  </div>
  ${postsHtml}
</section>`;

  const homeDescription =
    tagline && bio && !bio.includes(tagline)
      ? `${tagline}. ${bio}`
      : bio || tagline || `${authorName} — official author reading room and book catalog.`;

  const personLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: authorName,
    url: absoluteUrl(baseUrl, "/"),
    ...(bio || tagline ? { description: homeDescription } : {}),
    ...(authorPhoto ? { image: absoluteUrl(baseUrl, mediaSrc(authorPhoto)) } : {}),
  };

  const webSiteLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: config?.site_title || authorName,
    url: absoluteUrl(baseUrl, "/"),
    description: homeDescription,
    author: { "@type": "Person", name: authorName },
  };

  return renderLayout({
    config,
    title: "Home",
    description: homeDescription,
    content,
    announcements,
    canonicalPath: "/",
    ogType: "website",
    ogImage: authorPhoto || "",
    jsonLd: [personLd, webSiteLd],
    hasFullBleedTop: hasFeaturedShowcase,
  });
}

export function renderBooksPage({ config, books = [], announcements = [] }) {
  const groups = new Map();
  for (const b of books) {
    const key = b.series_slug || "standalone";
    if (!groups.has(key)) {
      groups.set(key, {
        slug: key,
        title: b.series_title || key,
        items: [],
      });
    }
    groups.get(key).items.push(b);
  }

  let body = `<h1>Books</h1>`;
  if (!books.length) {
    body += `<p class="muted">No books have been added to the catalog yet.</p>`;
  } else {
    for (const group of groups.values()) {
      group.items.sort((a, b) => (a.number || 0) - (b.number || 0));
      body += `<section class="section">
  <h2>${escapeHtml(group.title)}</h2>
  <div class="shelf-grid">
    ${group.items
      .map((b) => {
        const stats = [];
        if (b.word_count > 0) stats.push(`${b.word_count.toLocaleString("en-US")} words`);
        if (b.chapter_count > 0) stats.push(`${b.chapter_count} chapters`);
        return `<article class="shelf-card">
      ${
        b.cover_path
          ? `<div class="shelf-card-cover">${renderBook3d({
              book: b,
              coverPath: b.cover_path,
              title: b.title,
              linkHref: `/books/${encodeURIComponent(b.book_id)}`,
            })}</div>`
          : ""
      }
      <div class="muted">Book ${escapeHtml(b.number)} <span class="badge">${escapeHtml(formatBookStatus(b.status))}</span></div>
      <h3><a href="/books/${escapeHtml(b.book_id)}">${escapeHtml(b.title)}</a></h3>
      ${b.subtitle ? `<p class="muted">${escapeHtml(b.subtitle)}</p>` : ""}
      ${b.blurb ? `<p>${escapeHtml(b.blurb)}</p>` : ""}
      ${stats.length ? `<p class="muted">${escapeHtml(stats.join(" · "))}</p>` : ""}
      <p style="margin-bottom:0;margin-top:auto;"><a href="/books/${escapeHtml(b.book_id)}">Read Details &amp; Excerpt &rarr;</a></p>
    </article>`;
      })
      .join("\n")}
  </div>
</section>`;
    }
  }

  const authorName = config?.author?.name || config?.site_title || "Author";
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const pageDesc = `Explore published and upcoming books, series guides, and editions by ${authorName}.`;
  const collectionLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `Books Catalog & Series — ${authorName}`,
    url: absoluteUrl(baseUrl, "/books"),
    description: pageDesc,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "Books", item: absoluteUrl(baseUrl, "/books") },
    ],
  };

  return renderLayout({
    config,
    title: "Books Catalog & Series",
    description: pageDesc,
    content: body,
    announcements,
    canonicalPath: "/books",
    jsonLd: [collectionLd, breadcrumbLd],
  });
}

export function renderBookDetailPage({ config, book, seriesBooks = [], announcements = [] }) {
  const storeLinks = safeJsonParse(book.store_links, {});
  const artifacts = safeJsonParse(book.artifacts, {});
  const metaPrice = String(storeLinks?.price || book.price || "").trim();
  const metaFormats = String(storeLinks?.formats || book.formats || "").trim();
  const retailers = extractRetailerLinks(config, book);
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const authorName = config?.author?.name || config?.site_title || "Author";
  const heroImage = config?.hero_image ? mediaSrc(config.hero_image) : "";
  const canonicalPath = `/books/${encodeURIComponent(book.book_id)}`;

  const statsParts = [];
  if (book.word_count > 0) statsParts.push(`${book.word_count.toLocaleString("en-US")} words`);
  if (book.chapter_count > 0) statsParts.push(`${book.chapter_count} chapters`);
  if (book.scene_count > 0) statsParts.push(`${book.scene_count} scenes`);
  if (metaFormats) statsParts.push(metaFormats);
  if (metaPrice) statsParts.push(metaPrice);

  const sampleParagraphs = Array.isArray(artifacts.sample_excerpt)
    ? artifacts.sample_excerpt
    : typeof artifacts.sample_excerpt === "string" && artifacts.sample_excerpt.trim()
      ? artifacts.sample_excerpt.split(/\n{2,}/)
      : [];

  const primaryActions = [];
  if (sampleParagraphs.length) {
    primaryActions.push(`<a class="btn" href="#chapter-preview">Read Chapter 1 Excerpt</a>`);
  }
  if (artifacts.epub_path) {
    primaryActions.push(
      `<a class="btn btn-hero-ghost" href="${escapeHtml(mediaSrc(artifacts.epub_path))}" download>Download Sample (.epub)</a>`,
    );
  }
  if (artifacts.txt_path) {
    primaryActions.push(
      `<a class="btn btn-hero-ghost" href="${escapeHtml(mediaSrc(artifacts.txt_path))}" download>Download Sample (.txt)</a>`,
    );
  }

  const heroBgStyle = heroImage
    ? `background-image: linear-gradient(100deg, rgba(13,19,29,0.78) 0%, rgba(13,19,29,0.92) 100%), url('${escapeHtml(heroImage)}');`
    : `background-image: radial-gradient(circle at 22% 45%, rgba(184, 54, 48, 0.22), transparent 55%), linear-gradient(125deg, #131a24 0%, #1d2838 100%);`;

  const coverHtml = book.cover_path
    ? `<div>${renderBook3d({ book, coverPath: book.cover_path, title: book.title })}</div>`
    : "";

  const infoHtml = `<div>
  <div class="launch-kicker"><a href="/books"><span aria-hidden="true">&larr;</span> All Books</a> &middot; ${escapeHtml(book.series_title || book.series_slug)} #${escapeHtml(book.number)} &middot; ${escapeHtml(formatBookStatus(book.status))}</div>
  <h1 class="launch-title" style="margin-top:0.25rem;">${escapeHtml(book.title)}</h1>
  ${book.subtitle ? `<p class="launch-blurb" style="font-style:italic;margin-bottom:0.65rem;">${escapeHtml(book.subtitle)}</p>` : ""}
  ${book.blurb ? `<p class="launch-blurb">${escapeHtml(book.blurb)}</p>` : ""}
  ${statsParts.length ? `<p style="color:rgba(250,246,238,0.78);font-size:0.9rem;margin:0 0 1.15rem;">${escapeHtml(statsParts.join(" · "))}</p>` : ""}
  ${primaryActions.length ? `<div class="launch-actions">${primaryActions.join("\n")}</div>` : ""}
  ${
    retailers.length
      ? `<div class="launch-retailers">
    <span>Where to buy:</span>
    ${retailers
      .map(
        (r) =>
          `<a class="launch-retailer-chip" href="${escapeHtml(r.url)}"${r.external ? ' rel="noopener noreferrer"' : ""}>${escapeHtml(r.label)}</a>`,
      )
      .join("")}
  </div>`
      : ""
  }
</div>`;

  const excerptSection = sampleParagraphs.length
    ? `<section id="chapter-preview" class="section" style="margin-top:0;">
  <div class="excerpt-page">
    <div class="excerpt-header">
      <span>Free Preview &middot; Spoiler-Safe</span>
      <span>${escapeHtml(book.title)}</span>
    </div>
    <div class="excerpt-ornament" aria-hidden="true">&#10086;</div>
    <h2 style="text-align:center;margin-bottom:1.35rem;">${escapeHtml(artifacts.sample_title || "Chapter 1 Excerpt")}</h2>
    <div class="excerpt-prose">
      ${sampleParagraphs.map((p, idx) => `<p${idx === 0 ? ' class="dropcap"' : ""}>${escapeHtml(p)}</p>`).join("\n      ")}
      <p style="margin-top:1.5rem;text-align:center;"><a class="btn btn-outline" href="#footer-subscribe-form" data-open-subscribe-modal="1" data-modal-title="Follow ${escapeHtml(authorName)} for New Chapters &amp; Releases">Follow ${escapeHtml(authorName)} for New Chapters &amp; Releases</a></p>
    </div>
  </div>
</section>`
    : "";

  const readingOrderSection =
    seriesBooks.length > 1
      ? `<section class="section">
  <h2>${escapeHtml(book.series_title || book.series_slug)} Reading Order</h2>
  <div class="shelf-grid">
    ${seriesBooks
      .map((sb) => {
        const current = sb.book_id === book.book_id;
        return `<article class="shelf-card">
      ${
        sb.cover_path
          ? `<div class="shelf-card-cover">${renderBook3d({
              book: sb,
              coverPath: sb.cover_path,
              title: sb.title,
              linkHref: `/books/${encodeURIComponent(sb.book_id)}`,
            })}</div>`
          : ""
      }
      <div class="muted">Book ${escapeHtml(sb.number)} <span class="badge">${escapeHtml(formatBookStatus(sb.status))}</span></div>
      <h3><a href="/books/${escapeHtml(sb.book_id)}"${current ? ' aria-current="page"' : ""}>${escapeHtml(sb.title)}</a></h3>
      <p class="muted" style="margin-bottom:0;">${current ? "Currently viewing" : `<a href="/books/${escapeHtml(sb.book_id)}">View Book &rarr;</a>`}</p>
    </article>`;
      })
      .join("\n")}
  </div>
</section>`
      : "";

  const content = `<section class="full-bleed detail-hero-band" style="${heroBgStyle}">
  <div class="container">
    <div class="${book.cover_path ? "launch-hero-grid" : ""}">${coverHtml}${infoHtml}</div>
  </div>
</section>
${excerptSection}
${readingOrderSection}`;

  const bookLd = {
    "@context": "https://schema.org",
    "@type": "Book",
    name: book.title,
    url: absoluteUrl(baseUrl, canonicalPath),
    author: {
      "@type": "Person",
      name: authorName,
    },
    ...(book.blurb || book.subtitle ? { description: book.blurb || book.subtitle } : {}),
    ...(book.cover_path ? { image: absoluteUrl(baseUrl, mediaSrc(book.cover_path)) } : {}),
    ...(book.series_title || book.series_slug
      ? { isPartOf: { "@type": "BookSeries", name: book.series_title || book.series_slug } }
      : {}),
    ...(book.number ? { position: book.number } : {}),
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "Books", item: absoluteUrl(baseUrl, "/books") },
      { "@type": "ListItem", position: 3, name: book.title, item: absoluteUrl(baseUrl, canonicalPath) },
    ],
  };

  return renderLayout({
    config,
    title: book.title,
    description: book.blurb || book.subtitle || "",
    content,
    announcements,
    canonicalPath,
    ogType: "book",
    ogImage: book.cover_path || "",
    jsonLd: [bookLd, breadcrumbLd],
    hasFullBleedTop: true,
  });
}

export function renderBlogIndex({ config, posts = [], announcements = [] }) {
  const listHtml = posts.length
    ? posts
        .map(
          (p) => `<article class="card" style="margin-bottom:1.15rem;">
  <div class="muted">${escapeHtml(formatDate(p.publish_at))}${p.category ? ` &middot; ${escapeHtml(p.category)}` : ""}${p.read_time ? ` &middot; ${escapeHtml(p.read_time)}` : ""}</div>
  <h2 style="margin-top:0.35rem;"><a href="/blog/${escapeHtml(p.id)}">${escapeHtml(p.title)}</a></h2>
  ${p.dek ? `<p>${escapeHtml(p.dek)}</p>` : p.excerpt ? `<p>${escapeHtml(p.excerpt)}</p>` : ""}
</article>`,
        )
        .join("\n")
    : `<p class="muted">No published blog posts yet.</p>`;

  const authorName = config?.author?.name || config?.site_title || "Author";
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const pageDesc = `Field notes, behind-the-scenes dispatches, and craft essays from ${authorName}.`;
  const blogLd = {
    "@context": "https://schema.org",
    "@type": "Blog",
    name: `Blog & Field Notes — ${authorName}`,
    url: absoluteUrl(baseUrl, "/blog"),
    description: pageDesc,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl(baseUrl, "/blog") },
    ],
  };

  return renderLayout({
    config,
    title: "Blog & Field Notes",
    description: pageDesc,
    content: `<h1>Blog</h1>\n${listHtml}`,
    announcements,
    canonicalPath: "/blog",
    jsonLd: [blogLd, breadcrumbLd],
  });
}

export function renderBlogPost({ config, post, announcements = [] }) {
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const authorName = config?.author?.name || config?.site_title || "Author";
  const canonicalPath = `/blog/${encodeURIComponent(post.id)}`;

  const content = `<article class="prose">
  <div class="muted"><a href="/blog"><span aria-hidden="true">&larr;</span> Blog</a> &middot; ${escapeHtml(formatDate(post.publish_at))}${post.category ? ` &middot; ${escapeHtml(post.category)}` : ""}${post.read_time ? ` &middot; ${escapeHtml(post.read_time)}` : ""}</div>
  <h1 style="margin-top:0.5rem;">${escapeHtml(post.title)}</h1>
  ${post.dek ? `<p class="lead">${escapeHtml(post.dek)}</p>` : ""}
  ${
    post.hero_image
      ? `<figure style="margin:1.25rem 0;">
      <img src="${escapeHtml(mediaSrc(post.hero_image))}" alt="${escapeHtml(post.title)}">
      ${post.hero_caption ? `<figcaption class="muted">${escapeHtml(post.hero_caption)}</figcaption>` : ""}
    </figure>`
      : ""
  }
  <div>${post.body_html || ""}</div>
  <p style="margin-top:1.75rem;"><a class="btn btn-outline" href="#footer-subscribe-form" data-open-subscribe-modal="1" data-modal-title="Follow ${escapeHtml(authorName)} for New Dispatches &amp; Releases">Follow ${escapeHtml(authorName)} for New Dispatches &amp; Releases</a></p>
</article>`;

  const postLd = {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: post.title,
    url: absoluteUrl(baseUrl, canonicalPath),
    datePublished: post.publish_at,
    author: {
      "@type": "Person",
      name: authorName,
    },
    ...(post.dek || post.excerpt ? { description: post.dek || post.excerpt } : {}),
    ...(post.hero_image ? { image: absoluteUrl(baseUrl, mediaSrc(post.hero_image)) } : {}),
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "Blog", item: absoluteUrl(baseUrl, "/blog") },
      { "@type": "ListItem", position: 3, name: post.title, item: absoluteUrl(baseUrl, canonicalPath) },
    ],
  };

  const rawDek = String(post.dek || "").trim();
  const rawExcerpt = String(post.excerpt || "").replace(/\s+/g, " ").trim();
  const resolvedPostDesc =
    rawDek.length >= 70
      ? rawDek
      : rawExcerpt.length >= 70
        ? rawExcerpt.slice(0, 158)
        : rawDek || rawExcerpt || "";

  return renderLayout({
    config,
    title: post.title,
    description: resolvedPostDesc,
    content,
    announcements,
    canonicalPath,
    ogType: "article",
    ogImage: post.hero_image || "",
    jsonLd: [postLd, breadcrumbLd],
  });
}

export function renderAboutPage({ config, books = [], announcements = [] }) {
  const authorName = config?.author?.name || config?.site_title || "Author";
  const bio =
    config?.author?.bio ||
    `${authorName} writes fair-play coastal mysteries grounded in small-town history, harbor archives, and memorable amateur sleuths.`;
  const tagline = config?.tagline || config?.author?.tagline || "";
  const authorPhoto = config?.author?.photo || config?.author_photo || "";
  const newsletterName = config?.newsletter_name || `${authorName} Dispatches`;
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");

  const orderHtml = books.length
    ? `<section class="section">
  <h2>Series Reading Order</h2>
  <div class="shelf-grid">
    ${books
      .map(
        (b) => `<article class="shelf-card">
      ${
        b.cover_path
          ? `<div class="shelf-card-cover">${renderBook3d({
              book: b,
              coverPath: b.cover_path,
              title: b.title,
              linkHref: `/books/${encodeURIComponent(b.book_id)}`,
            })}</div>`
          : ""
      }
      <div class="muted">${escapeHtml(b.series_title || b.series_slug)} &middot; Book ${escapeHtml(b.number)} <span class="badge">${escapeHtml(formatBookStatus(b.status))}</span></div>
      <h3><a href="/books/${escapeHtml(b.book_id)}">${escapeHtml(b.title)}</a></h3>
      ${b.blurb ? `<p>${escapeHtml(b.blurb)}</p>` : ""}
    </article>`,
      )
      .join("\n")}
  </div>
</section>`
    : "";

  const rawAbout = config?.author?.about;
  const aboutParagraphs = Array.isArray(rawAbout)
    ? rawAbout.map((p) => String(p || "").trim()).filter(Boolean)
    : typeof rawAbout === "string" && rawAbout.trim()
      ? rawAbout.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
      : [
          `Join ${newsletterName} for behind-the-scenes dispatches, sample chapters, and release alerts protected by automated spoiler safeguards.`,
        ];

  const content = `<section class="card">
  <div class="${authorPhoto ? "book-detail-grid" : ""}">
    ${authorPhoto ? `<div><img class="author-photo" style="width:160px;height:160px;" src="${escapeHtml(mediaSrc(authorPhoto))}" alt="${escapeHtml(authorName)}"></div>` : ""}
    <div>
      <div class="kicker">Author &amp; Series Guide</div>
      <h1>About ${escapeHtml(authorName)}</h1>
      ${tagline ? `<p class="lead">${escapeHtml(tagline)}</p>` : ""}
      <div class="prose">
        <p>${escapeHtml(bio)}</p>
        ${aboutParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n        ")}
      </div>
      <div class="hero-actions">
        <a class="btn" href="/books">Explore All Books</a>
        <a class="btn btn-outline" href="/newsletter">Read ${escapeHtml(newsletterName)}</a>
      </div>
    </div>
  </div>
</section>
${orderHtml}`;

  const personLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: authorName,
    url: absoluteUrl(baseUrl, "/about"),
    description: bio,
    ...(authorPhoto ? { image: absoluteUrl(baseUrl, mediaSrc(authorPhoto)) } : {}),
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "About", item: absoluteUrl(baseUrl, "/about") },
    ],
  };

  return renderLayout({
    config,
    title: `About ${authorName}`,
    description: bio,
    content,
    announcements,
    canonicalPath: "/about",
    ogImage: authorPhoto || "",
    jsonLd: [personLd, breadcrumbLd],
  });
}

export function renderNewsletterArchive({ config, issues = [], announcements = [] }) {
  const name = config?.newsletter_name || "Newsletter Archive";
  const authorName = config?.author?.name || config?.site_title || "Author";
  const newsletterBlurb =
    config?.newsletter_blurb ||
    `Subscribe for reader dispatches, behind-the-scenes updates from ${authorName}, and advance notice before each new release.`;
  const magnetHtml = renderReaderMagnetCard(config, { idPrefix: "newsletter" });
  const leadMagnetHtml =
    magnetHtml ||
    `<section class="card" style="margin-bottom:1.5rem;">
  <div class="kicker">Free Reader Dispatches &middot; Spoiler-Safe</div>
  <h2>Join ${escapeHtml(name)}</h2>
  <p>${escapeHtml(newsletterBlurb)}</p>
  <div class="hero-actions" style="margin-top:0.85rem;">
    <a class="btn" href="#footer-subscribe-form" data-open-subscribe-modal="1">Subscribe Free</a>
    <a class="btn btn-outline" href="/books">Browse Books &amp; Excerpts</a>
  </div>
</section>`;
  const body = issues.length
    ? issues
        .map(
          (i) => `<article class="card" style="margin-bottom:1.25rem;">
  <div class="muted">${escapeHtml(formatDate(i.sent_at || i.send_at))}</div>
  <h2 style="margin-top:0.35rem;">${escapeHtml(i.subject)}</h2>
  ${i.preheader ? `<p class="muted">${escapeHtml(i.preheader)}</p>` : ""}
  <div class="prose">${i.body_html || ""}</div>
</article>`,
        )
        .join("\n")
    : `<p class="muted">No newsletter issues have been sent yet.</p>`;

  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const newsletterTitle =
    `${name} — ${authorName}`.length >= 30 ? name : "Newsletter & Reader Dispatches";
  const pageDesc = `Archive of reader dispatches, release notes, and updates from ${name} by ${authorName}.`;
  const collectionLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: `${newsletterTitle} — ${authorName}`,
    url: absoluteUrl(baseUrl, "/newsletter"),
    description: pageDesc,
  };
  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: absoluteUrl(baseUrl, "/") },
      { "@type": "ListItem", position: 2, name: "Newsletter", item: absoluteUrl(baseUrl, "/newsletter") },
    ],
  };

  return renderLayout({
    config,
    title: newsletterTitle,
    description: pageDesc,
    content: `<h1>${escapeHtml(name)}</h1>\n${leadMagnetHtml}\n${body}`,
    announcements,
    canonicalPath: "/newsletter",
    jsonLd: [collectionLd, breadcrumbLd],
  });
}

export function renderRssFeed({ config, siteUrl, posts = [] }) {
  const base = String(siteUrl || config?.site_url || "https://example.invalid").replace(/\/+$/, "");
  const siteTitle = config?.site_title || config?.author?.name || "PlotLint Press";
  const desc = config?.tagline || config?.author?.tagline || `${siteTitle} RSS Feed`;

  const items = posts
    .map((p) => {
      const link = `${base}/blog/${encodeURIComponent(p.id)}`;
      const pub = p.publish_at ? new Date(p.publish_at) : new Date();
      const pubDate = Number.isNaN(pub.getTime()) ? new Date().toUTCString() : pub.toUTCString();
      const summary = p.dek || p.excerpt || "";
      return `    <item>
      <title>${escapeXml(p.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(summary || p.body_html || "")}</description>
    </item>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${escapeXml(base)}</link>
    <description>${escapeXml(desc)}</description>
${items}
  </channel>
</rss>`;
}

export function renderSitemap({ siteUrl, books = [], posts = [] }) {
  const base = String(siteUrl || "https://example.invalid").replace(/\/+$/, "");
  const urls = [
    { loc: `${base}/`, lastmod: null },
    { loc: `${base}/books`, lastmod: null },
    { loc: `${base}/about`, lastmod: null },
    { loc: `${base}/blog`, lastmod: null },
    { loc: `${base}/newsletter`, lastmod: null },
    ...books.map((b) => ({
      loc: `${base}/books/${encodeURIComponent(b.book_id)}`,
      lastmod: b.updated_at ? formatDate(b.updated_at) : null,
    })),
    ...posts.map((p) => ({
      loc: `${base}/blog/${encodeURIComponent(p.id)}`,
      lastmod: p.updated_at || p.publish_at ? formatDate(p.updated_at || p.publish_at) : null,
    })),
  ];

  const entries = urls
    .map(
      (u) => `  <url>
    <loc>${escapeXml(u.loc)}</loc>${u.lastmod ? `\n    <lastmod>${escapeXml(u.lastmod)}</lastmod>` : ""}
  </url>`,
    )
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries}
</urlset>`;
}

export function renderStatusPage({
  config,
  heading,
  message,
  actionUrl = "/",
  actionLabel = "Return Home",
  extraHtml = "",
  announcements = [],
  canonicalPath = "",
}) {
  const content = `<section class="card" style="max-width:620px;margin:1.5rem auto;">
  <h1>${escapeHtml(heading)}</h1>
  <p>${escapeHtml(message)}</p>
  ${extraHtml}
  ${actionUrl ? `<p style="margin-top:1.25rem;"><a class="btn" href="${escapeHtml(actionUrl)}">${escapeHtml(actionLabel)}</a></p>` : ""}
</section>`;

  return renderLayout({ config, title: heading, content, announcements, canonicalPath, noindex: true });
}

export function renderDashboardHtml({ config, siteUrl, authenticated = false }) {
  const siteTitle = config?.site_title || config?.author?.name || "PlotLint Press";
  const authorName = config?.author?.name || siteTitle;
  const authorPhotoRaw = config?.author?.photo_path || config?.author?.avatar || "";
  const authorPhotoUrl = authorPhotoRaw ? mediaSrc(authorPhotoRaw) : "";
  const authorHandle = config?.author?.bluesky || "";
  const base = String(siteUrl || config?.site_url || "").replace(/\/+$/, "");
  const isDemo = Boolean(config?.demo_mode);
  const platformLimitsJson = JSON.stringify({
    ...PLATFORM_LIMITS,
    ...(config?.platforms?.limits || {}),
  }).replace(/<\//g, "<\\/");

  const content = `<style>${SOCIAL_STUDIO_CSS}</style>
<div id="dashboard-root" data-authenticated="${authenticated ? "true" : "false"}" data-demo="${isDemo ? "true" : "false"}" data-site-url="${escapeHtml(base)}">
  <section id="login-panel" class="card" style="max-width:440px;margin:3rem auto;${authenticated ? "display:none;" : ""}">
    <h1 style="margin:0 0 0.35rem;font-size:1.65rem;">Sign in to ${escapeHtml(siteTitle)}</h1>
    <p class="muted" style="margin:0 0 1rem;">Operations console for your books, newsletter, and social studio.</p>
    <form id="login-form">
      <label for="admin-password" class="muted">Admin Password</label>
      <input id="admin-password" type="password" name="password" autocomplete="current-password" required style="width:100%;padding:0.55rem;margin:0.4rem 0 0.85rem;">
      <div style="display:flex;gap:0.6rem;align-items:center;">
        <button class="btn" type="submit">Sign in</button>
        <a class="btn btn-outline" href="/">Back to Site</a>
      </div>
      <p id="login-error" class="muted" role="alert" style="color:var(--danger);"></p>
    </form>
  </section>

  <section id="app-panel" style="${authenticated ? "" : "display:none;"}">
    <div id="press-drawer-backdrop" class="press-drawer-backdrop"></div>
    <div class="press-shell">
      <aside id="press-sidebar" class="press-sidebar" aria-label="Dashboard sidebar">
        <div class="press-sidebar-brand">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.5rem;">
            <span class="press-sidebar-name">${escapeHtml(siteTitle)}</span>
            <button type="button" id="press-drawer-close" class="btn btn-sm btn-outline press-drawer-close" aria-label="Close sidebar">Close</button>
          </div>
          <span class="press-sidebar-role">PlotLint Press${isDemo ? " &middot; Interactive Tour" : ""}</span>
        </div>

        <nav id="dash-tabs" aria-label="Dashboard sections" style="display:grid;gap:0.75rem;">
          <div class="press-nav-group">
            <button id="dash-tab-overview" class="press-nav-btn is-active" data-tab="overview" aria-current="page" type="button"><span>Overview</span></button>
          </div>

          <div class="press-nav-group">
            <span class="press-nav-label">Publishing</span>
            <button id="dash-tab-books" class="press-nav-btn" data-tab="books" type="button"><span>Books</span><span id="nav-badge-books" class="press-nav-badge" hidden></span></button>
            <button id="dash-tab-posts" class="press-nav-btn" data-tab="posts" type="button"><span>Posts</span></button>
            <button id="dash-tab-announcements" class="press-nav-btn" data-tab="announcements" type="button"><span>Announcements</span></button>
            <button id="dash-tab-media" class="press-nav-btn" data-tab="media" type="button"><span>Media</span></button>
          </div>

          <div class="press-nav-group">
            <span class="press-nav-label">Audience</span>
            <button id="dash-tab-newsletters" class="press-nav-btn" data-tab="newsletters" type="button"><span>Newsletters</span></button>
            <button id="dash-tab-automations" class="press-nav-btn" data-tab="automations" type="button"><span>Automations</span></button>
            <button id="dash-tab-subscribers" class="press-nav-btn" data-tab="subscribers" type="button"><span>Subscribers</span><span id="nav-badge-subscribers" class="press-nav-badge" hidden></span></button>
          </div>

          <div class="press-nav-group">
            <span class="press-nav-label">Channels</span>
            <button id="dash-tab-social" class="press-nav-btn" data-tab="social" type="button"><span>Social Studio</span></button>
            <button id="dash-tab-replies" class="press-nav-btn" data-tab="replies" type="button"><span>Replies</span><span id="nav-badge-replies" class="press-nav-badge is-alert" hidden></span></button>
          </div>
        </nav>

        <div class="press-sidebar-foot">
          <button id="dash-tab-settings" class="press-nav-btn" data-tab="settings" type="button"><span>Settings</span></button>
          <a class="press-nav-link" href="/"><span>View Site</span><span aria-hidden="true">&#8599;</span></a>
          <button id="logout-btn" class="press-nav-link" type="button" style="${authenticated && !isDemo ? "" : "display:none;"}">Log out</button>
        </div>
      </aside>

      <div class="press-main-col">
        <div class="press-mobile-bar">
          <button type="button" id="press-drawer-open" class="btn btn-sm btn-outline" aria-label="Open dashboard menu" aria-expanded="false" aria-controls="press-sidebar">&#9776; Menu</button>
          <strong id="press-mobile-section-label">Overview</strong>
          <a class="btn btn-sm btn-outline" href="/">Site &#8599;</a>
        </div>

        <div class="press-main">
          ${
            isDemo
              ? `<div class="card" style="margin:0 0 1rem;border-left:4px solid var(--accent);">
            <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;">
              <div>
                <strong>Interactive Read-Only Admin Tour</strong>
                <p class="muted" style="margin:0.2rem 0 0;">All workflows below are unlocked with live data from ${escapeHtml(siteTitle)}. Try <strong>Social Studio</strong>, <strong>Spoiler Guard</strong>, or configure channels in <strong>Settings</strong>. Server writes remain safely sandboxed.</p>
              </div>
              <a class="btn btn-sm" href="https://plotlint.com/pricing">Launch Your Author Site &rarr;</a>
            </div>
          </div>`
              : ""
          }
          <div class="press-main-header">
            <div>
              <h1 id="dash-page-title" class="press-page-title">Overview</h1>
              <p id="dash-page-subtitle" class="muted" style="margin:0.2rem 0 0;">${escapeHtml(siteTitle)} operations console${isDemo ? " (interactive demo)" : ""}</p>
            </div>
          </div>
          <div id="dash-status" class="muted" role="status" aria-live="polite" style="margin-bottom:0.75rem;"></div>
          <div id="dash-view" class="press-view">Loading...</div>
        </div>
      </div>
    </div>
  </section>
</div>
<script src="/api/dashboard/chart.js"></script>
<script src="/api/dashboard/social-studio.js"></script>
<script src="/api/beta-feedback.js" data-feedback-endpoint="https://app.plotlint.com/api/feedback" data-feedback-source="press" defer></script>
<script>
(function () {
  var PLATFORM_LIMITS = ${platformLimitsJson};
  var SITE_TITLE = ${JSON.stringify(siteTitle).replace(/<\//g, "<\\/")};
  var AUTHOR_NAME = ${JSON.stringify(authorName).replace(/<\//g, "<\\/")};
  var AUTHOR_HANDLE = ${JSON.stringify(authorHandle).replace(/<\//g, "<\\/")};
  var AUTHOR_PHOTO_URL = ${JSON.stringify(authorPhotoUrl).replace(/<\//g, "<\\/")};
  var SITE_URL = ${JSON.stringify(base).replace(/<\//g, "<\\/")};
  var IS_DEMO = ${isDemo ? "true" : "false"};
  var root = document.getElementById("dashboard-root");
  var loginPanel = document.getElementById("login-panel");
  var appPanel = document.getElementById("app-panel");
  var logoutBtn = document.getElementById("logout-btn");
  var dashStatus = document.getElementById("dash-status");
  var dashView = document.getElementById("dash-view");
  var pageTitleEl = document.getElementById("dash-page-title");
  var pageSubEl = document.getElementById("dash-page-subtitle");
  var mobileLabelEl = document.getElementById("press-mobile-section-label");
  var sidebarEl = document.getElementById("press-sidebar");
  var drawerBackdropEl = document.getElementById("press-drawer-backdrop");
  var drawerOpenBtn = document.getElementById("press-drawer-open");
  var drawerCloseBtn = document.getElementById("press-drawer-close");
  var activeTab = "overview";
  var activeSettingsSub = "email";
  var cachedPosts = [];
  var cachedSpoilerRules = [];
  var cachedAutomations = [];
  var demoAutomationsOverlay = [];
  var cachedSettings = null;
  var settingsChannelTests = {};
  var settingsEmailTestOut = null;
  var demoSettingsOverlay = { values: {}, cleared: {} };
  var subscriberTagFilter = "";

  var TAB_META = {
    overview: { title: "Overview", subtitle: "Publishing health, scheduled dispatches, and Spoiler Guard readiness." },
    books: { title: "Books Catalog", subtitle: "Manage book blurbs, status, formats, and retailer purchase links." },
    posts: { title: "Blog Posts", subtitle: "Write and publish author dispatches, essays, and updates." },
    announcements: { title: "Announcements", subtitle: "Control the site-wide announcement banner shown to readers." },
    media: { title: "Media Library", subtitle: "Upload covers and graphics stored on Cloudflare R2." },
    newsletters: { title: "Newsletters", subtitle: "Draft issues, target reader tags, and run email test sends." },
    automations: { title: "Automations & Drip Sequences", subtitle: "Welcome sequences and spoiler-checked reader follow-ups." },
    subscribers: { title: "Subscribers", subtitle: "Filter subscribers by tag and manage list segmentation." },
    social: { title: "Social Studio", subtitle: "Compose once across Bluesky, X, Threads, Facebook, and Instagram." },
    replies: { title: "Reader Replies", subtitle: "Review and respond to reader mentions with Spoiler Guard enabled." },
    settings: { title: "Settings", subtitle: "Configure email delivery, social channels, and encryption security." }
  };

  function setDrawerOpen(open, restoreFocus) {
    if (!sidebarEl || !drawerBackdropEl) return;
    sidebarEl.classList.toggle("is-open", open);
    drawerBackdropEl.classList.toggle("is-open", open);
    if (drawerOpenBtn) drawerOpenBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (open && drawerCloseBtn) {
      drawerCloseBtn.focus();
    } else if (!open && restoreFocus && drawerOpenBtn) {
      drawerOpenBtn.focus();
    }
  }
  if (drawerOpenBtn) drawerOpenBtn.addEventListener("click", function () { setDrawerOpen(true, false); });
  if (drawerCloseBtn) drawerCloseBtn.addEventListener("click", function () { setDrawerOpen(false, true); });
  if (drawerBackdropEl) drawerBackdropEl.addEventListener("click", function () { setDrawerOpen(false, false); });
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape" && sidebarEl && sidebarEl.classList.contains("is-open")) {
      setDrawerOpen(false, true);
    }
  });

  function applyDemoOverlay(rawSettings) {
    if (!IS_DEMO || !rawSettings) return rawSettings;
    var out = JSON.parse(JSON.stringify(rawSettings));
    var map = {};
    (out.keys || []).forEach(function (k) { map[k.key] = k; });
    Object.keys(demoSettingsOverlay.cleared).forEach(function (k) {
      if (demoSettingsOverlay.cleared[k] && map[k]) {
        map[k].configured = false;
        map[k].hint = "";
        map[k].updated_at = null;
      }
    });
    Object.keys(demoSettingsOverlay.values).forEach(function (k) {
      var val = String(demoSettingsOverlay.values[k] || "").trim();
      if (!val) return;
      if (!map[k]) {
        map[k] = { key: k, secret: k.indexOf("key") !== -1 || k.indexOf("secret") !== -1 || k.indexOf("token") !== -1 || k.indexOf("password") !== -1, configured: true, source: "db", hint: "", updated_at: utcNowIso() };
        out.keys.push(map[k]);
      }
      map[k].configured = true;
      map[k].source = "db";
      map[k].hint = val.length <= 4 ? "configured" : (val.slice(0, 2) + "..." + val.slice(-3));
      map[k].updated_at = utcNowIso();
    });
    return out;
  }

  function syncUrlHash(tab, sub) {
    var h = tab === "settings" ? ("#settings/" + (sub || "email")) : ("#" + tab);
    try {
      if (window.location.hash !== h) history.replaceState(null, "", h);
    } catch (e) {}
  }

  function parseUrlHash() {
    var raw = String(window.location.hash || "").replace(/^#/, "");
    if (!raw) return null;
    if (raw.indexOf("settings/") === 0) {
      var sub = raw.slice("settings/".length);
      if (["email", "social", "security"].indexOf(sub) !== -1) return { tab: "settings", sub: sub };
      return { tab: "settings", sub: "email" };
    }
    if (TAB_META[raw]) return { tab: raw, sub: activeSettingsSub };
    return null;
  }

  function refreshSidebarBadges() {
    api("/api/dashboard/overview").then(function (ov) {
      var bEl = document.getElementById("nav-badge-books");
      var sEl = document.getElementById("nav-badge-subscribers");
      if (bEl) {
        if (ov.booksCount > 0) { bEl.textContent = String(ov.booksCount); bEl.hidden = false; }
        else bEl.hidden = true;
      }
      if (sEl) {
        if (ov.activeSubscribers > 0) { sEl.textContent = String(ov.activeSubscribers); sEl.hidden = false; }
        else sEl.hidden = true;
      }
    }).catch(function () {});
    api("/api/dashboard/replies").then(function (rp) {
      var rEl = document.getElementById("nav-badge-replies");
      if (!rEl) return;
      var openCnt = (rp.items || []).filter(function (r) { return r.status === "new" || r.status === "held"; }).length;
      if (openCnt > 0) { rEl.textContent = String(openCnt); rEl.hidden = false; }
      else rEl.hidden = true;
    }).catch(function () {});
  }

  var STANDARD_RETAILERS = [
    { field: "link_amazon_kindle", key: "Amazon Kindle", label: "Amazon / Kindle", placeholder: "https://www.amazon.com/dp/...", aliases: ["amazon kindle", "amazon / kindle", "kindle", "amazon", "amazon-kindle", "amazon_kindle"] },
    { field: "link_apple_books", key: "Apple Books", label: "Apple Books", placeholder: "https://books.apple.com/...", aliases: ["apple books", "apple", "apple-books", "apple_books", "ibooks"] },
    { field: "link_kobo", key: "Kobo", label: "Kobo", placeholder: "https://www.kobo.com/...", aliases: ["kobo"] },
    { field: "link_bookshop", key: "Bookshop.org", label: "Bookshop.org", placeholder: "https://bookshop.org/...", aliases: ["bookshop.org", "bookshop", "bookshop_org"] },
    { field: "link_direct", key: "Direct Store", label: "Direct Checkout / Payment Link", placeholder: "https://buy.stripe.com/...", aliases: ["direct store", "direct checkout / payment link", "direct", "direct-store", "direct_store", "stripe", "payhip", "shopify"] }
  ];

  function pickStoreLink(sl, aliases) {
    var keys = Object.keys(sl || {});
    for (var i = 0; i < keys.length; i++) {
      var lk = keys[i].toLowerCase().trim();
      if (aliases.indexOf(lk) !== -1 && typeof sl[keys[i]] === "string") {
        return sl[keys[i]];
      }
    }
    return "";
  }

  function extractExtraStoreLinks(sl) {
    var known = { price: true, formats: true };
    STANDARD_RETAILERS.forEach(function (r) {
      r.aliases.forEach(function (a) { known[a] = true; });
    });
    var extra = {};
    Object.keys(sl || {}).forEach(function (k) {
      if (!known[k.toLowerCase().trim()] && typeof sl[k] === "string" && sl[k].trim()) {
        extra[k] = sl[k].trim();
      }
    });
    return extra;
  }

  function renderSettingField(keyMap, keyName, labelText, placeholderText) {
    var k = keyMap[keyName] || { key: keyName, secret: false, configured: false, hint: "" };
    var sid = "setting-" + String(keyName).replace(/[^a-zA-Z0-9_-]/g, "_");
    var hintText = k.hint ? " (saved: " + k.hint + ")" : (k.configured ? " (configured)" : "");
    if (keyName === "email_provider") {
      return "<div style=\\"margin-bottom:0.75rem;\\">" +
        "<label class=\\"muted\\" for=\\"" + esc(sid) + "\\">" + esc(labelText) + esc(hintText) + "</label>" +
        "<select id=\\"" + esc(sid) + "\\" name=\\"email_provider\\" style=\\"padding:0.45rem;margin-top:0.25rem;\\">" +
        "<option value=\\"\\">Keep current" + (k.hint ? " (" + esc(k.hint) + ")" : "") + "</option>" +
        "<option value=\\"resend\\">Resend (Recommended)</option>" +
        "<option value=\\"ses\\">Amazon SES (High Volume)</option>" +
        "</select></div>";
    }
    return "<div style=\\"margin-bottom:0.75rem;\\">" +
      "<label class=\\"muted\\" for=\\"" + esc(sid) + "\\">" + esc(labelText) + esc(hintText) + "</label>" +
      "<input id=\\"" + esc(sid) + "\\" type=\\"" + (k.secret ? "password" : "text") + "\\" name=\\"" + esc(keyName) + "\\" placeholder=\\"" + esc(placeholderText || "Leave blank to keep") + "\\" style=\\"padding:0.45rem;margin-top:0.25rem;\\">" +
      "</div>";
  }

  function renderConnectionAccordion(title, isConnected, innerHtml, badgeLabel) {
    var label = badgeLabel || (isConnected ? "Connected" : "Not configured");
    var badgeCls = isConnected ? "badge badge-connected" : "badge";
    return "<details class=\\"card\\" style=\\"margin-bottom:0.85rem;\\">" +
      "<summary><span>" + esc(title) + "</span><span class=\\"" + badgeCls + "\\">" + esc(label) + "</span></summary>" +
      "<div>" + innerHtml + "</div>" +
      "</details>";
  }

  function esc(v) {
    return String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
  }

  function setStatus(msg, isError) {
    dashStatus.textContent = msg || "";
    dashStatus.style.color = isError ? "var(--danger)" : "var(--muted)";
  }

  async function api(path, opts) {
    var r = await fetch(path, opts || {});
    if (r.status === 401) {
      loginPanel.style.display = "";
      appPanel.style.display = "none";
      logoutBtn.style.display = "none";
      throw new Error("Unauthorized");
    }
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) {
      var errMsg = data.error || ("Request failed (" + r.status + ")");
      if (Array.isArray(data.hits) && data.hits.length) {
        errMsg += ": " + data.hits.map(function (h) { return h.term + " (" + h.book_id + ")"; }).join(", ");
      }
      throw new Error(errMsg);
    }
    return data;
  }

  function utcNowIso() {
    return new Date().toISOString().slice(0, 19) + "Z";
  }

  function isoToLocalDatetime(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function localDatetimeToIso(val) {
    if (!val) return utcNowIso();
    var s = String(val).trim();
    if (/Z$/.test(s)) return s;
    var d = new Date(s);
    return Number.isNaN(d.getTime()) ? utcNowIso() : d.toISOString().slice(0, 19) + "Z";
  }

  function slugifyText(str) {
    return String(str || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  }

  var activeCharts = [];
  function destroyDashboardCharts() {
    while (activeCharts.length) {
      var ch = activeCharts.pop();
      try { if (ch && typeof ch.destroy === "function") ch.destroy(); } catch (e) {}
    }
  }

  function hexToRgba(colorStr, alpha) {
    var s = String(colorStr || "").trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) {
      var n = parseInt(s.slice(1), 16);
      return "rgba(" + ((n >> 16) & 255) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + alpha + ")";
    }
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      var r = parseInt(s[1] + s[1], 16);
      var g = parseInt(s[2] + s[2], 16);
      var b = parseInt(s[3] + s[3], 16);
      return "rgba(" + r + "," + g + "," + b + "," + alpha + ")";
    }
    return s || ("rgba(184, 54, 48, " + alpha + ")");
  }

  function getChartTheme() {
    var cs = window.getComputedStyle ? window.getComputedStyle(document.body || document.documentElement) : null;
    var val = function (name, fb) { return (cs && cs.getPropertyValue(name).trim()) || fb; };
    return {
      ink: val("--ink", "#1c1917"),
      muted: val("--muted", "#57534e"),
      rule: val("--rule", "#e5dfd5"),
      accent: val("--accent", "#b83630"),
      sage: val("--sage", "#246a52"),
      danger: val("--danger", "#b42318"),
      card: val("--card", "#ffffff"),
      slate: "#4b6b88",
      amber: "#c27803"
    };
  }

  function createChart(canvasId, cfg) {
    if (typeof window.Chart !== "function") return null;
    var el = document.getElementById(canvasId);
    if (!el || !el.getContext) return null;
    var baseOpts = cfg && cfg.options ? cfg.options : {};
    var nextOpts = Object.assign({ animation: false, transitions: { resize: { animation: { duration: 0 } } } }, baseOpts);
    var nextCfg = Object.assign({}, cfg, { options: nextOpts });
    var instance = new window.Chart(el, nextCfg);
    activeCharts.push(instance);
    return instance;
  }

  function renderHelpCard(title, intro, glossaryItems, docLinks, openByDefault) {
    var itemsHtml = (glossaryItems || []).map(function (it) {
      return "<li><strong>" + esc(it.term) + ":</strong> " + esc(it.desc) + "</li>";
    }).join("");
    var linksHtml = (docLinks || []).map(function (lnk) {
      return "<a href=\\"" + esc(lnk.url) + "\\" target=\\"_blank\\" rel=\\"noopener noreferrer\\">" + esc(lnk.label) + " &#8599;</a>";
    }).join("");
    return "<details class=\\"dash-help-card\\"" + (openByDefault ? " open" : "") + ">" +
      "<summary><span>" + esc(title) + "</span></summary>" +
      "<div class=\\"dash-help-body\\">" +
      (intro ? "<p style=\\"margin:0;\\">" + esc(intro) + "</p>" : "") +
      (itemsHtml ? "<ul class=\\"dash-glossary\\">" + itemsHtml + "</ul>" : "") +
      (linksHtml ? "<div class=\\"dash-help-links\\">" + linksHtml + "</div>" : "") +
      "</div></details>";
  }

  function renderInlineTip(topic, tipText) {
    return "<details class=\\"dash-tip\\"><summary title=\\"What is " + esc(topic) + "?\\" aria-label=\\"Help for " + esc(topic) + "\\">?</summary>" +
      "<div class=\\"dash-tip-body\\"><strong>" + esc(topic) + ":</strong> " + esc(tipText) + "</div></details>";
  }

  function renderMdToolbar(targetId, includeUnsubscribe, spoilerOutId) {
    return "<div class=\\"dash-md-bar\\">" +
      "<div class=\\"dash-md-top\\">" +
      "<div class=\\"dash-md-actions\\">" +
      "<button type=\\"button\\" class=\\"dash-md-chip\\" data-md-insert=\\"bold\\" data-md-target=\\"" + esc(targetId) + "\\">Bold</button>" +
      "<button type=\\"button\\" class=\\"dash-md-chip\\" data-md-insert=\\"italic\\" data-md-target=\\"" + esc(targetId) + "\\">Italic</button>" +
      "<button type=\\"button\\" class=\\"dash-md-chip\\" data-md-insert=\\"link\\" data-md-target=\\"" + esc(targetId) + "\\">Insert Link</button>" +
      (includeUnsubscribe ? "<button type=\\"button\\" class=\\"dash-md-chip\\" data-md-insert=\\"unsub\\" data-md-target=\\"" + esc(targetId) + "\\">+ Unsubscribe Link</button>" : "") +
      "<button type=\\"button\\" class=\\"dash-md-chip\\" data-check-spoiler-target=\\"" + esc(targetId) + "\\" data-check-spoiler-out=\\"" + esc(spoilerOutId || "") + "\\">Check Spoiler Guard</button>" +
      "</div>" +
      "<div class=\\"dash-md-links\\">" +
      "<a href=\\"https://plotlint.com/docs/markdown\\" target=\\"_blank\\" rel=\\"noopener\\">Markdown Guide &#8599;</a>" +
      "</div></div>" +
      "<details class=\\"dash-md-sheet\\"><summary>Syntax Cheat Sheet &#9662;</summary>" +
      "<div class=\\"dash-md-sheet-grid\\">" +
      "<div><code>**bold**</code> &rarr; <strong>bold</strong></div>" +
      "<div><code>*italic*</code> &rarr; <em>italic</em></div>" +
      "<div><code>[Label](https://...)</code> &rarr; Link</div>" +
      "<div><code>## Heading</code> &rarr; Section heading</div>" +
      "<div><code>&gt; Quote</code> &rarr; Pull quote</div>" +
      (includeUnsubscribe ? "<div><code>{{unsubscribe_url}}</code> &rarr; Unsubscribe link</div>" : "<div><code>---</code> &rarr; Scene break line</div>") +
      "</div></details>" +
      "</div>";
  }

  var AUTOMATION_PRESETS = {
    welcome: {
      name: "Welcome Reader Series",
      id: "welcome-series",
      trigger_tag: "*",
      status: "active",
      step_order: "1",
      delay_days: "0",
      subject: "Welcome! Your bonus story from " + SITE_TITLE,
      preheader: "Download your copy and reply anytime — zero spoilers.",
      body_md: "Hi there,\\n\\nThank you for joining my reader list! Here is your free bonus story:\\n\\n[Download Your Bonus Read](" + (SITE_URL || "https://example.com") + "/newsletter)\\n\\nHave a question? Just hit reply.\\n\\n[Unsubscribe anytime]({{unsubscribe_url}})"
    },
    behindScenes: {
      name: "Welcome Reader Series",
      id: "welcome-series",
      trigger_tag: "*",
      status: "active",
      step_order: "2",
      delay_days: "3",
      subject: "Where the setting came from (no spoilers)",
      preheader: "A quick look at the notebooks behind Book 1.",
      body_md: "I wanted to share a brief behind-the-scenes look at the harbor maps and notebooks that inspired this series.\\n\\n[Read Chapter 1 Free](" + (SITE_URL || "https://example.com") + "/books)\\n\\n[Manage preferences]({{unsubscribe_url}})"
    },
    readingOrder: {
      name: "Welcome Reader Series",
      id: "welcome-series",
      trigger_tag: "*",
      status: "active",
      step_order: "3",
      delay_days: "7",
      subject: "Best order to read the series",
      preheader: "Where to start, plus upcoming release dates.",
      body_md: "Wondering where to begin? Start with Book 1 for the main mystery arc, then read the prequel novella anytime.\\n\\n[Browse Complete Series](" + (SITE_URL || "https://example.com") + "/books)\\n\\n[Manage preferences]({{unsubscribe_url}})"
    }
  };

  function syncTriggerSelect(tagVal) {
    var sel = document.getElementById("auto-trigger-preset");
    var customWrap = document.getElementById("auto-trigger-custom-wrap");
    var inp = document.getElementById("auto-trigger");
    if (!sel || !inp) return;
    var val = String(tagVal || "*").trim() || "*";
    inp.value = val;
    if (val === "*" || val === "reader-magnet" || val === "arc-team") {
      sel.value = val;
      if (customWrap) customWrap.hidden = true;
    } else {
      sel.value = "custom";
      if (customWrap) customWrap.hidden = false;
    }
  }

  function updateSocialCounter() {
    var platEl = document.getElementById("social-platform");
    var bodyEl = document.getElementById("social-body");
    var counterEl = document.getElementById("social-counter");
    if (!platEl || !bodyEl || !counterEl) return;
    var limit = PLATFORM_LIMITS[platEl.value] || 300;
    var len = bodyEl.value.length;
    counterEl.textContent = len + " / " + limit + " characters";
    counterEl.style.color = len > limit ? "var(--danger)" : "var(--muted)";
  }

  var dashTabsEl = document.getElementById("dash-tabs");
  if (dashTabsEl) {
    dashTabsEl.addEventListener("keydown", function (e) {
      var tabs = Array.prototype.slice.call(dashTabsEl.querySelectorAll('[role="tab"]'));
      var idx = tabs.indexOf(document.activeElement);
      if (idx === -1 || !tabs.length) return;
      var nextIdx = -1;
      if (e.key === "ArrowRight") nextIdx = (idx + 1) % tabs.length;
      else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + tabs.length) % tabs.length;
      else if (e.key === "Home") nextIdx = 0;
      else if (e.key === "End") nextIdx = tabs.length - 1;
      if (nextIdx >= 0) {
        e.preventDefault();
        tabs[nextIdx].focus();
        tabs[nextIdx].click();
      }
    });
  }

  function renderSettingsView(rawSettings) {
    var st = applyDemoOverlay(rawSettings || { keys: [] });
    cachedSettings = st;
    var keyMap = {};
    (st.keys || []).forEach(function (k) { keyMap[k.key] = k; });
    var emailDef = st.emailDefaults || {};
    var subTabs = [
      { id: "email", label: "Email Delivery" },
      { id: "social", label: "Social Channels" },
      { id: "security", label: "Security & Encryption" }
    ];
    var navHtml = "<nav class=\\"settings-nav\\" aria-label=\\"Settings sections\\">" +
      subTabs.map(function (s) {
        var active = activeSettingsSub === s.id;
        return "<button type=\\"button\\" class=\\"settings-nav-btn" + (active ? " is-active" : "") + "\\" data-settings-sub=\\"" + s.id + "\\"" + (active ? " aria-current=\\"page\\"" : "") + ">" + esc(s.label) + "</button>";
      }).join("") +
      "</nav>";

    var panelHtml = "";
    if (activeSettingsSub === "email") {
      var defaultTestTo = emailDef.reply_to || emailDef.from_email || (IS_DEMO ? "reader@example.com" : "");
      var testEmailBanner = st.managedEmail
        ? "<div class=\\"card\\" style=\\"border-left:4px solid var(--sage);\\">" +
          "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.35rem;\\">" +
          "<strong>Managed Email Active &mdash; Zero API keys required</strong>" +
          "<span class=\\"pl-status-pill is-connected\\">Connected</span></div>" +
          "<p class=\\"muted\\" style=\\"margin:0;\\">Transactional double opt-in emails, reader magnets, and scheduled newsletters are handled automatically on this workspace.</p></div>"
        : "";
      var identityHtml = "<section class=\\"card\\">" +
        "<h3 style=\\"margin:0 0 0.25rem;\\">Sender Identity &amp; Defaults</h3>" +
        "<p class=\\"muted\\" style=\\"margin:0 0 0.9rem;\\">These appear in subscribers&apos; inboxes as the sender name, From address, and Reply-To address.</p>" +
        "<form id=\\"settings-email-identity-form\\" style=\\"display:grid;gap:0.65rem;\\">" +
        "<div class=\\"dash-grid-2\\">" +
        renderSettingField(keyMap, "email_provider", "Preferred Email Provider", "") +
        renderSettingField(keyMap, "from_name", "Sender Display Name", "Clara Vance") +
        "</div><div class=\\"dash-grid-2\\">" +
        renderSettingField(keyMap, "from_email", "From Email", "dispatches@yourdomain.com") +
        renderSettingField(keyMap, "reply_to", "Reply-To Email", "hello@yourdomain.com") +
        "</div><div><button type=\\"submit\\" class=\\"ss-btn\\">Save Sender Defaults</button></div>" +
        "</form></section>";
      var testEmailCard = "<section class=\\"card\\">" +
        "<h3 style=\\"margin:0 0 0.25rem;\\">Send a Test Email</h3>" +
        "<p class=\\"muted\\" style=\\"margin:0 0 0.85rem;\\">Verify real inbox delivery before scheduling a newsletter broadcast.</p>" +
        "<div style=\\"display:flex;flex-wrap:wrap;gap:0.65rem;align-items:end;\\">" +
        "<label style=\\"flex:1 1 240px;display:grid;gap:0.25rem;font-size:0.85rem;font-weight:600;\\">Recipient Email" +
        "<input type=\\"email\\" id=\\"settings-test-email-to\\" value=\\"" + esc(defaultTestTo) + "\\" placeholder=\\"you@example.com\\" autocomplete=\\"email\\"></label>" +
        "<label style=\\"flex:0 1 200px;display:grid;gap:0.25rem;font-size:0.85rem;font-weight:600;\\">Provider" +
        "<select id=\\"settings-test-email-provider\\"><option value=\\"\\">Configured Default</option><option value=\\"resend\\">Resend</option><option value=\\"ses\\">Amazon SES</option></select></label>" +
        "<button type=\\"button\\" id=\\"settings-send-test-email-btn\\" class=\\"ss-btn ss-btn-sage\\">Send Test Email</button>" +
        "</div>" +
        (settingsEmailTestOut
          ? "<div class=\\"ss-guard-box" + (settingsEmailTestOut.ok ? "" : " is-blocked") + "\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin:0.85rem 0 0;\\">" + esc(settingsEmailTestOut.message) + "</div>"
          : "") +
        "</section>";
      var resendCard = window.PlotLintSocialStudio.renderChannelCardHtml("resend", {
        keys: st.keys,
        encryptionActive: st.encryptionActive,
        testResult: settingsChannelTests.resend,
        testLabel: "Send Test Email",
        isDemo: IS_DEMO,
        headingTag: "h3",
        prefix: "settings-email-resend"
      });
      var sesCard = window.PlotLintSocialStudio.renderChannelCardHtml("ses", {
        keys: st.keys,
        encryptionActive: st.encryptionActive,
        testResult: settingsChannelTests.ses,
        testLabel: "Send Test Email",
        isDemo: IS_DEMO,
        headingTag: "h3",
        prefix: "settings-email-ses"
      });
      panelHtml = "<div class=\\"settings-stack\\">" +
        "<div class=\\"settings-sec-head\\"><h2>Email Delivery</h2><p>Configure your sending provider, reply address, and verify delivery to your inbox.</p></div>" +
        testEmailBanner + identityHtml + testEmailCard + resendCard + sesCard +
        "</div>";
    } else if (activeSettingsSub === "social") {
      var socialCards = ["bluesky", "x", "instagram", "facebook", "threads"].map(function (pid) {
        return window.PlotLintSocialStudio.renderChannelCardHtml(pid, {
          keys: st.keys,
          encryptionActive: st.encryptionActive,
          testResult: settingsChannelTests[pid],
          isDemo: IS_DEMO,
          headingTag: "h3",
          prefix: "settings-social-" + pid
        });
      }).join("");
      panelHtml = "<div class=\\"settings-stack\\">" +
        "<div class=\\"settings-sec-head\\"><h2>Social Channels</h2><p>Connect your author social accounts once. Every card links directly to official credential setup steps and explains how PlotLint uses your keys.</p></div>" +
        socialCards +
        "</div>";
    } else {
      var configuredRows = (st.keys || []).filter(function (k) { return k.configured; });
      panelHtml = "<div class=\\"settings-stack\\">" +
        "<div class=\\"settings-sec-head\\"><h2>Security &amp; Encryption</h2><p>Transparent status for key encryption at rest, server-managed secrets, and Spoiler Guard protection.</p></div>" +
        "<section class=\\"card\\" style=\\"border-left:4px solid " + (st.encryptionActive ? "var(--sage)" : "var(--danger)") + ";\\">" +
        "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.4rem;\\">" +
        "<h3 style=\\"margin:0;\\">Credential Encryption at Rest</h3>" +
        "<span class=\\"pl-status-pill " + (st.encryptionActive ? "is-connected" : "is-error") + "\\">" + (st.encryptionActive ? "AES-256-GCM Active" : "Not Configured") + "</span></div>" +
        "<p class=\\"muted\\" style=\\"margin:0;\\">" + (st.encryptionActive
          ? "SETTINGS_ENCRYPTION_KEY is bound on this Worker. API keys, OAuth tokens, and App Passwords are encrypted with AES-256-GCM before being stored in D1."
          : "SETTINGS_ENCRYPTION_KEY is missing in Worker secrets. Set it before storing production API keys.") +
        "</p></section>" +
        "<section class=\\"card\\">" +
        "<h3 style=\\"margin:0 0 0.4rem;\\">Spoiler Guard Coverage</h3>" +
        "<p class=\\"muted\\" style=\\"margin:0 0 0.75rem;\\">" + esc(st.spoilerRulesCount || 0) + " unpublished book rule set(s) currently guard Social Studio posts, reader replies, newsletters, and automations.</p>" +
        "<button type=\\"button\\" id=\\"settings-open-overview-guard\\" class=\\"ss-btn ss-btn-outline ss-btn-sm\\">Test Copy in Spoiler Guard Sandbox</button>" +
        "</section>" +
        "<section class=\\"card\\">" +
        "<h3 style=\\"margin:0 0 0.5rem;\\">Configured Credentials Inventory</h3>" +
        (configuredRows.length
          ? "<div style=\\"overflow-x:auto;\\"><table style=\\"width:100%;border-collapse:collapse;font-size:0.88rem;\\"><thead><tr style=\\"text-align:left;border-bottom:1px solid var(--rule);\\"><th style=\\"padding:0.45rem 0.5rem;\\">Key</th><th style=\\"padding:0.45rem 0.5rem;\\">Storage</th><th style=\\"padding:0.45rem 0.5rem;\\">Saved Value / Hint</th><th style=\\"padding:0.45rem 0.5rem;\\">Updated</th></tr></thead><tbody>" +
            configuredRows.map(function (r) {
              return "<tr style=\\"border-bottom:1px solid var(--rule);\\"><td style=\\"padding:0.45rem 0.5rem;font-family:var(--mono,monospace);font-size:0.82rem;\\">" + esc(r.key) + "</td>" +
                "<td style=\\"padding:0.45rem 0.5rem;\\">" + (r.source === "env" ? "Server Env Secret" : "Encrypted DB") + "</td>" +
                "<td style=\\"padding:0.45rem 0.5rem;color:var(--muted);\\">" + esc(r.hint || "configured") + "</td>" +
                "<td style=\\"padding:0.45rem 0.5rem;color:var(--muted);\\">" + esc(r.updated_at || "Env") + "</td></tr>";
            }).join("") +
            "</tbody></table></div>"
          : "<p class=\\"muted\\" style=\\"margin:0;\\">No provider credentials configured yet.</p>") +
        "</section></div>";
    }

    dashView.innerHTML = "<div class=\\"settings-shell\\">" + navHtml + "<div id=\\"settings-panel\\" class=\\"ss-root\\">" + panelHtml + "</div></div>";
  }

  async function loadTab(tab, opts) {
    activeTab = tab;
    if (tab === "settings" && opts && opts.sub && ["email", "social", "security"].indexOf(opts.sub) !== -1) {
      activeSettingsSub = opts.sub;
    }
    syncUrlHash(tab, activeSettingsSub);
    setStatus("");
    var meta = TAB_META[tab] || { title: tab, subtitle: "" };
    if (pageTitleEl) pageTitleEl.textContent = meta.title;
    if (pageSubEl) pageSubEl.textContent = meta.subtitle + (IS_DEMO ? " (interactive demo)" : "");
    if (mobileLabelEl) mobileLabelEl.textContent = meta.title;
    document.querySelectorAll("#press-sidebar button[data-tab]").forEach(function (b) {
      var active = b.getAttribute("data-tab") === tab;
      b.classList.toggle("is-active", active);
      if (active) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    destroyDashboardCharts();
    dashView.innerHTML = "<p class=\\"muted\\">Loading " + esc(meta.title) + "...</p>";
    try {
      if (tab === "overview") {
        var o = await api("/api/dashboard/overview");
        cachedSpoilerRules = Array.isArray(o.spoilerRules) ? o.spoilerRules : [];
        var ruleSummary = cachedSpoilerRules.length
          ? "Active spoiler-protected books: " + cachedSpoilerRules.map(function (r) { return esc(r.title) + " (" + esc(r.terms_count) + " protected terms)"; }).join(", ")
          : "No unpublished or drafting books are adding spoiler rules right now.";
        var leakDisabled = cachedSpoilerRules.length === 0 ? " disabled" : "";
        var totalSubs = (o.subscribers.active || 0) + (o.subscribers.pending || 0);
        var confirmRate = totalSubs > 0 ? Math.round(((o.subscribers.active || 0) / totalSubs) * 100) : 0;
        var eng = o.engagement || {};
        var totalSocialPosts = (o.social.posted || 0) + (o.social.queued || 0) + (o.social.draft || 0) + (o.social.failed || 0);
        var anData = o.analytics || {};

        dashView.innerHTML = renderHelpCard(
          "What these numbers mean & how Spoiler Guard works",
          "Your Overview summarizes reader growth, outgoing emails, social queue status, and active spoiler protection.",
          [
            { term: "Spoiler Guard", desc: "Blocks draft newsletters, drip emails, and social posts from accidentally revealing plot twists or villain names from upcoming books." },
            { term: "Scheduler Dry-Run", desc: "Previews which queued newsletters and social posts are due right now without sending anything." },
            { term: "Pending Subscribers", desc: "Readers who entered their email and have not clicked their confirmation link yet (double opt-in)." }
          ],
          [
            { label: "Read Overview & Spoiler Guard Docs", url: "https://plotlint.com/docs/press-dashboard#overview" }
          ],
          false
        ) +
          "<h2 class=\\"sr-only\\">Publishing Overview Metrics</h2>" +
          "<div class=\\"dash-kpi-grid\\">" +
          "<div class=\\"dash-kpi-card is-sage\\"><span class=\\"dash-kpi-label\\">Active Subscribers</span><span class=\\"dash-kpi-num\\">" + esc(o.subscribers.active || 0) + "</span><span class=\\"dash-kpi-sub\\">" + esc(confirmRate) + "% confirmed &middot; " + esc(o.subscribers.pending || 0) + " pending</span></div>" +
          "<div class=\\"dash-kpi-card\\"><span class=\\"dash-kpi-label\\">Email &amp; Link Engagement</span><span class=\\"dash-kpi-num\\">" + esc((eng.opens || 0) + (eng.linkClicks || eng.clicks || 0)) + "</span><span class=\\"dash-kpi-sub\\">" + esc(eng.opens || 0) + " opens &middot; " + esc(eng.linkClicks || eng.clicks || 0) + " tracked clicks</span></div>" +
          "<div class=\\"dash-kpi-card\\"><span class=\\"dash-kpi-label\\">Social Autopilot</span><span class=\\"dash-kpi-num\\">" + esc(totalSocialPosts) + "</span><span class=\\"dash-kpi-sub\\">" + esc(o.social.posted || 0) + " posted &middot; " + esc(o.social.queued || 0) + " scheduled &middot; " + esc(o.replies.open || 0) + " replies</span></div>" +
          "<div class=\\"dash-kpi-card is-ink\\"><span class=\\"dash-kpi-label\\">Catalog &amp; Dispatches</span><span class=\\"dash-kpi-num\\">" + esc(o.booksCount || 0) + " books</span><span class=\\"dash-kpi-sub\\">" + esc(o.newsletters.sent || 0) + " newsletters sent &middot; " + esc(o.newsletters.queued || 0) + " queued</span></div>" +
          "</div>" +
          "<div class=\\"dash-charts-grid\\">" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>Audience Growth</h3><p class=\\"dash-chart-sub\\">Cumulative confirmed &amp; pending reader signups over time</p></div></div><div class=\\"dash-chart-wrap\\"><canvas id=\\"chart-ov-growth\\" aria-label=\\"Audience growth line chart\\"></canvas></div></section>" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>Newsletter Performance</h3><p class=\\"dash-chart-sub\\">Opens vs. reader link clicks across dispatches</p></div></div><div class=\\"dash-chart-wrap\\"><canvas id=\\"chart-ov-newsletters\\" aria-label=\\"Newsletter opens and clicks bar chart\\"></canvas></div></section>" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>Social Channels Breakdown</h3><p class=\\"dash-chart-sub\\">Published, scheduled, draft, and blocked posts per network</p></div></div><div class=\\"dash-chart-wrap\\"><canvas id=\\"chart-ov-social\\" aria-label=\\"Social posts by platform stacked bar chart\\"></canvas></div></section>" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>" + ((anData.topLinks && anData.topLinks.length) ? "Tracked Retailer &amp; Bonus Link Clicks" : "Subscriber Status Mix") + "</h3><p class=\\"dash-chart-sub\\">" + ((anData.topLinks && anData.topLinks.length) ? "Clicks recorded through /c/ tracked links" : "Confirmed vs. pending & unsubscribed breakdown") + "</p></div></div><div class=\\"dash-chart-wrap\\"><canvas id=\\"chart-ov-links\\" aria-label=\\"Link clicks and audience breakdown chart\\"></canvas></div></section>" +
          "</div>" +
          "<div style=\\"margin-top:1.25rem;display:flex;flex-wrap:wrap;gap:0.65rem;align-items:center;\\">" +
          "<button id=\\"dry-run-btn\\" class=\\"btn\\" type=\\"button\\">Run Scheduler Dry-Run</button>" +
          "<span class=\\"muted\\" style=\\"font-size:0.86rem;\\">Safe preview &mdash; sends zero emails or social posts.</span>" +
          "<div id=\\"dry-run-out\\" style=\\"flex-basis:100%;margin-top:0.5rem;\\"></div>" +
          "</div>" +
          "<div class=\\"card\\" style=\\"margin-top:1.25rem;\\">" +
          "<h2>Live Spoiler Guard Sandbox</h2>" +
          "<p class=\\"muted\\">Paste any blurb, email, or teaser below to check it against unpublished book embargoes before publishing. " + ruleSummary + "</p>" +
          "<label class=\\"dash-field-label\\" for=\\"spoiler-test-input\\">Draft social or newsletter text</label>" +
          "<textarea id=\\"spoiler-test-input\\" rows=\\"3\\" style=\\"padding:0.55rem;margin:0.4rem 0 0.75rem;\\">New updates from " + esc(SITE_TITLE) + " are coming soon — join our reader dispatches for spoiler-free release alerts!</textarea>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;\\">" +
          "<button id=\\"spoiler-check-btn\\" class=\\"btn btn-sm\\" type=\\"button\\">Check Text Against Spoiler Guard</button>" +
          "<button id=\\"spoiler-preset-clean\\" class=\\"btn btn-sm btn-outline\\" type=\\"button\\">Load Clean Promo</button>" +
          "<button id=\\"spoiler-preset-leak\\" class=\\"btn btn-sm btn-outline\\" type=\\"button\\"" + leakDisabled + ">Load Embargo Leak Test</button>" +
          "</div>" +
          "<div id=\\"spoiler-check-out\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.75rem;\\"></div>" +
          "</div>";

        var ct = getChartTheme();
        var growthPts = Array.isArray(anData.subscriberGrowth) && anData.subscriberGrowth.length
          ? anData.subscriberGrowth
          : [{ day: "Today", added: totalSubs, cumulative: totalSubs }];
        createChart("chart-ov-growth", {
          type: "line",
          data: {
            labels: growthPts.map(function (g) { return g.day; }),
            datasets: [{
              label: "Total Subscribers",
              data: growthPts.map(function (g) { return g.cumulative; }),
              borderColor: ct.sage,
              backgroundColor: hexToRgba(ct.sage, 0.16),
              fill: true,
              tension: 0.32,
              pointRadius: 4,
              pointBackgroundColor: ct.sage
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { ticks: { color: ct.muted, maxTicksLimit: 6 }, grid: { color: hexToRgba(ct.rule, 0.5) } },
              y: { beginAtZero: true, ticks: { color: ct.muted, precision: 0 }, grid: { color: hexToRgba(ct.rule, 0.7) } }
            }
          }
        });

        var nlPts = Array.isArray(anData.newsletterPerformance) && anData.newsletterPerformance.length
          ? anData.newsletterPerformance
          : [{ label: "No dispatches yet", opens: 0, clicks: 0 }];
        createChart("chart-ov-newsletters", {
          type: "bar",
          data: {
            labels: nlPts.map(function (n) { return n.label; }),
            datasets: [
              { label: "Opens", data: nlPts.map(function (n) { return n.opens; }), backgroundColor: ct.accent, borderRadius: 6 },
              { label: "Clicks", data: nlPts.map(function (n) { return n.clicks; }), backgroundColor: ct.sage, borderRadius: 6 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: "bottom", labels: { color: ct.ink, boxWidth: 12 } } },
            scales: {
              x: { ticks: { color: ct.muted }, grid: { display: false } },
              y: { beginAtZero: true, ticks: { color: ct.muted, precision: 0 }, grid: { color: hexToRgba(ct.rule, 0.7) } }
            }
          }
        });

        var socPts = Array.isArray(anData.socialByPlatform) ? anData.socialByPlatform : [];
        createChart("chart-ov-social", {
          type: "bar",
          data: {
            labels: socPts.map(function (s) { return s.platform.charAt(0).toUpperCase() + s.platform.slice(1); }),
            datasets: [
              { label: "Posted", data: socPts.map(function (s) { return s.posted; }), backgroundColor: ct.sage, borderRadius: 4 },
              { label: "Scheduled", data: socPts.map(function (s) { return s.queued; }), backgroundColor: ct.amber, borderRadius: 4 },
              { label: "Draft", data: socPts.map(function (s) { return s.draft; }), backgroundColor: ct.slate, borderRadius: 4 },
              { label: "Blocked/Failed", data: socPts.map(function (s) { return s.failed; }), backgroundColor: ct.danger, borderRadius: 4 }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: "bottom", labels: { color: ct.ink, boxWidth: 12 } } },
            scales: {
              x: { stacked: true, ticks: { color: ct.muted }, grid: { display: false } },
              y: { stacked: true, beginAtZero: true, ticks: { color: ct.muted, precision: 0 }, grid: { color: hexToRgba(ct.rule, 0.7) } }
            }
          }
        });

        var topLinks = Array.isArray(anData.topLinks) ? anData.topLinks : [];
        if (topLinks.length) {
          createChart("chart-ov-links", {
            type: "bar",
            data: {
              labels: topLinks.map(function (lk) { return lk.label.length > 26 ? lk.label.slice(0, 24) + "..." : lk.label; }),
              datasets: [{ label: "Clicks", data: topLinks.map(function (lk) { return lk.clicks; }), backgroundColor: ct.accent, borderRadius: 6 }]
            },
            options: {
              indexAxis: "y",
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, ticks: { color: ct.muted, precision: 0 }, grid: { color: hexToRgba(ct.rule, 0.7) } },
                y: { ticks: { color: ct.ink }, grid: { display: false } }
              }
            }
          });
        } else {
          createChart("chart-ov-links", {
            type: "doughnut",
            data: {
              labels: ["Active", "Pending Confirm", "Unsubscribed"],
              datasets: [{
                data: [o.subscribers.active || 0, o.subscribers.pending || 0, o.subscribers.unsubscribed || 0],
                backgroundColor: [ct.sage, ct.amber, ct.slate],
                borderColor: ct.card,
                borderWidth: 2
              }]
            },
            options: {
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom", labels: { color: ct.ink, boxWidth: 12 } } }
            }
          });
        }
      } else if (tab === "books") {
        var bRes = await api("/api/dashboard/books");
        var bItems = bRes.items || [];
        var booksChartHtml = bItems.length
          ? "<section class=\\"dash-chart-card\\" style=\\"margin-bottom:1rem;\\"><div class=\\"dash-chart-head\\"><div><h2>Series Word Count Comparison</h2><p class=\\"dash-chart-sub\\">Word counts across published and upcoming titles</p></div></div><div class=\\"dash-chart-wrap is-compact\\"><canvas id=\\"chart-books-words\\" aria-label=\\"Book word count comparison chart\\"></canvas></div></section>"
          : "";
        dashView.innerHTML = renderHelpCard(
          "How your Books Catalog & Spoiler Protection work",
          "Edit book blurbs, prices, status, and store links here anytime without re-syncing from your computer.",
          [
            { term: "Status = Published", desc: "Visible on your public /books page with reader excerpt & retailer buy buttons." },
            { term: "Status = Drafting / Planned", desc: "Plot terms stay protected inside Spoiler Guard so upcoming reveals never leak in emails or social posts." },
            { term: "Retailer Links", desc: "PlotLint turns buy URLs into privacy-safe /c/ tracked links so you can see click counts in Overview." }
          ],
          [
            { label: "Books Catalog Guide", url: "https://plotlint.com/docs/press-dashboard#books" }
          ],
          false
        ) +
          booksChartHtml +
          "<h2 class=\\"sr-only\\">Book Metadata &amp; Store Links</h2>" +
          (bItems.map(function (b) {
            var sl = {};
            var sg = {};
            var art = {};
            try { sl = typeof b.store_links === "string" ? JSON.parse(b.store_links || "{}") : (b.store_links || {}); } catch (e) {}
            try { sg = typeof b.spoiler_guard === "string" ? JSON.parse(b.spoiler_guard || "{}") : (b.spoiler_guard || {}); } catch (e) {}
            try { art = typeof b.artifacts === "string" ? JSON.parse(b.artifacts || "{}") : (b.artifacts || {}); } catch (e) {}
            var terms = [];
            if (sg.antagonist_name) terms.push(sg.antagonist_name);
            if (Array.isArray(sg.forbidden_terms)) terms = terms.concat(sg.forbidden_terms);
            var uniqTerms = terms.filter(function (t, idx) { return t && terms.indexOf(t) === idx; });
            var artParts = [];
            if (art.epub_path) artParts.push("EPUB ready");
            if (art.txt_path) artParts.push("TXT ready");
            if (Array.isArray(art.sample_excerpt) && art.sample_excerpt.length) artParts.push("Chapter 1 excerpt (" + art.sample_excerpt.length + " paragraphs)");
            var extraSl = extractExtraStoreLinks(sl);
            var retailerInputsHtml = STANDARD_RETAILERS.map(function (r) {
              var curVal = pickStoreLink(sl, r.aliases);
              return "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">" + esc(r.label) + "</span>" +
                "<input type=\\"url\\" name=\\"" + esc(r.field) + "\\" value=\\"" + esc(curVal) + "\\" placeholder=\\"" + esc(r.placeholder) + "\\" style=\\"padding:0.45rem;\\"></label>";
            }).join("");
            var metaPriceVal = sl.price || b.price || "";
            var metaFormatsVal = sl.formats || b.formats || "";
            return "<form class=\\"card book-edit-form\\" data-book-id=\\"" + esc(b.book_id) + "\\" style=\\"margin-bottom:0.85rem;\\">" +
              "<div style=\\"display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;align-items:center;\\">" +
              "<h2 style=\\"margin:0;font-size:1.18rem;\\">" + esc(b.series_title || b.series_slug) + " #" + esc(b.number) + ": " + esc(b.title) + "</h2>" +
              "<span class=\\"badge\\">" + esc(b.status) + "</span>" +
              "</div>" +
              "<div class=\\"muted\\" style=\\"margin:0.3rem 0 0.6rem;\\">" + esc(b.word_count || 0) + " words &middot; " + esc(b.chapter_count || 0) + " chapters &middot; " + esc(b.scene_count || 0) + " scenes" + (artParts.length ? " &middot; " + esc(artParts.join(" | ")) : "") + "</div>" +
              (uniqTerms.length ? "<p class=\\"muted\\" style=\\"color:var(--danger);margin:0 0 0.6rem;\\">Protected Spoiler Terms: " + esc(uniqTerms.join(", ")) + "</p>" : "") +
              "<div style=\\"display:grid;gap:0.75rem;\\">" +
              "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Back-Cover Blurb</span><textarea name=\\"blurb\\" rows=\\"2\\" style=\\"padding:0.45rem;\\">" + esc(b.blurb || "") + "</textarea></label>" +
              "<div class=\\"dash-grid-3\\">" +
              "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Release Status</span><select name=\\"status\\">" +
              [
                { v: "published", l: "Published — live on site" },
                { v: "ready", l: "Ready — pre-launch" },
                { v: "drafting", l: "Drafting — Spoiler Guard active" },
                { v: "planned", l: "Planned — outline only" }
              ].map(function (st) { return "<option value=\\"" + st.v + "\\"" + (b.status === st.v ? " selected" : "") + ">" + esc(st.l) + "</option>"; }).join("") +
              "</select></label>" +
              "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Price (optional)</span><input type=\\"text\\" name=\\"meta_price\\" value=\\"" + esc(metaPriceVal) + "\\" placeholder=\\"e.g. $4.99\\" style=\\"padding:0.45rem;\\"></label>" +
              "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Formats (optional)</span><input type=\\"text\\" name=\\"meta_formats\\" value=\\"" + esc(metaFormatsVal) + "\\" placeholder=\\"e.g. eBook, Paperback\\" style=\\"padding:0.45rem;\\"></label>" +
              "</div>" +
              "<div class=\\"dash-grid-2\\">" + retailerInputsHtml + "</div>" +
              "<input type=\\"hidden\\" name=\\"extra_store_links\\" value=\\"" + esc(JSON.stringify(extraSl)) + "\\">" +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;\\"><button class=\\"btn btn-sm\\" type=\\"submit\\">Save Book Metadata</button> <a class=\\"btn btn-sm btn-outline\\" href=\\"/books/" + esc(b.book_id) + "\\">View Public Page</a></div>" +
              "</div></form>";
          }).join("") || "<p class=\\"muted\\">No books cataloged yet.</p>");
        if (bItems.length) {
          var ctBooks = getChartTheme();
          createChart("chart-books-words", {
            type: "bar",
            data: {
              labels: bItems.map(function (b) { return b.title; }),
              datasets: [{
                label: "Word Count",
                data: bItems.map(function (b) { return Number(b.word_count || 0); }),
                backgroundColor: bItems.map(function (b) { return b.status === "published" ? ctBooks.sage : ctBooks.accent; }),
                borderRadius: 6
              }]
            },
            options: {
              indexAxis: "y",
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { display: false } },
              scales: {
                x: { beginAtZero: true, ticks: { color: ctBooks.muted }, grid: { color: hexToRgba(ctBooks.rule, 0.7) } },
                y: { ticks: { color: ctBooks.ink }, grid: { display: false } }
              }
            }
          });
        }
      } else if (tab === "posts") {
        var pRes = await api("/api/dashboard/posts");
        cachedPosts = pRes.items || [];
        dashView.innerHTML = renderHelpCard(
          "How Blog Posts work (Scheduling, Dek & Slugs)",
          "Publish author notes, research stories, and release announcements directly to your /blog archive.",
          [
            { term: "Dek / Subtitle", desc: "Short 1-sentence teaser shown below your headline on the blog index page and top of the article." },
            { term: "Publish Date & Time", desc: "Setting a future date lets you queue articles in advance — readers cannot view them until that time passes." },
            { term: "Markdown Formatting", desc: "Use **bold**, *italic*, and [link label](https://...) in your post body." }
          ],
          [
            { label: "Blog Posts Guide", url: "https://plotlint.com/docs/press-dashboard#posts" },
            { label: "Markdown & Merge Tags Guide", url: "https://plotlint.com/docs/markdown" }
          ],
          false
        ) +
          "<form id=\\"post-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h2 style=\\"margin:0 0 0.75rem;\\">Compose / Edit Post</h2>" +
          "<div style=\\"display:grid;gap:0.75rem;\\">" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"post-title\\">Post Headline</label>" +
          "<input name=\\"title\\" id=\\"post-title\\" placeholder=\\"e.g. Harbor Lanterns & Research Notes\\" required style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-grid-2\\">" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"post-dek\\">Subtitle / Summary (Dek)</label>" + renderInlineTip("Dek", "Optional one-sentence hook shown beneath the title on your blog listing.") + "</div>" +
          "<input name=\\"dek\\" id=\\"post-dek\\" placeholder=\\"A short teaser for readers...\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"post-category\\">Category (optional)</label>" +
          "<input name=\\"category\\" id=\\"post-category\\" placeholder=\\"e.g. Behind the Scenes\\" style=\\"padding:0.45rem;\\"></div>" +
          "</div>" +
          "<div><label class=\\"dash-field-label\\" for=\\"post-body-md\\" style=\\"display:block;margin-bottom:0.3rem;\\">Article Body (Markdown &amp; Spoiler-Checked)</label>" +
          renderMdToolbar("post-body-md", false, "post-spoiler-out") +
          "<textarea name=\\"body_md\\" id=\\"post-body-md\\" rows=\\"6\\" placeholder=\\"Write your post here in plain text or Markdown...\\" style=\\"padding:0.55rem;\\"></textarea>" +
          "<div id=\\"post-spoiler-out\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.45rem;\\"></div></div>" +
          "<div class=\\"dash-grid-3\\" style=\\"align-items:end;\\">" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"post-publish-at\\">Publish Date &amp; Time (Local)</label>" +
          "<input type=\\"datetime-local\\" name=\\"publish_at\\" id=\\"post-publish-at\\" value=\\"" + esc(isoToLocalDatetime()) + "\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"post-status\\">Visibility</label>" +
          "<select name=\\"status\\" id=\\"post-status\\"><option value=\\"published\\">Published (live once date arrives)</option><option value=\\"draft\\">Draft (hidden)</option></select></div>" +
          "<div style=\\"display:flex;gap:0.6rem;align-items:center;min-height:46px;\\">" +
          "<button type=\\"button\\" id=\\"post-now-btn\\" class=\\"btn btn-sm btn-outline\\">Set to Now</button>" +
          "<label style=\\"display:inline-flex;align-items:center;gap:0.35rem;font-size:0.88rem;font-weight:600;\\"><input type=\\"checkbox\\" name=\\"featured\\" id=\\"post-featured\\"> Featured</label>" +
          "</div></div>" +
          "<details class=\\"dash-advanced\\"><summary>Advanced: Custom URL Slug (optional)</summary><div class=\\"dash-advanced-inner\\">" +
          "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">URL Slug (/blog/your-slug)</span><input name=\\"id\\" id=\\"post-id\\" placeholder=\\"Auto-generated from headline if blank\\" style=\\"padding:0.45rem;\\">" +
          "<span class=\\"dash-field-hint\\">Leave blank on new posts to create a clean URL automatically from the headline.</span></label></div></details>" +
          "<div style=\\"display:flex;gap:0.5rem;flex-wrap:wrap;\\"><button class=\\"btn\\" type=\\"submit\\">Save Post</button> <button type=\\"button\\" id=\\"post-reset-btn\\" class=\\"btn btn-outline\\">Clear</button></div>" +
          "</div></form>" +
          "<h2 style=\\"margin:1.25rem 0 0.65rem;font-size:1.15rem;\\">Published &amp; Draft Posts (" + cachedPosts.length + ")</h2>" +
          (cachedPosts.map(function (it) {
            return "<div class=\\"card\\" style=\\"margin-bottom:0.75rem;\\">" +
              "<strong>" + esc(it.title) + "</strong> <span class=\\"badge\\">" + esc(it.status) + "</span>" +
              "<div class=\\"muted\\">/blog/" + esc(it.id) + " &middot; " + esc(it.publish_at) + (it.read_time ? " &middot; " + esc(it.read_time) : "") + "</div>" +
              "<div style=\\"margin-top:0.5rem;display:flex;gap:0.4rem;\\">" +
              "<button class=\\"btn btn-sm btn-outline\\" data-edit-post=\\"" + esc(it.id) + "\\" type=\\"button\\">Edit</button>" +
              "<button class=\\"btn btn-sm btn-outline\\" data-delete-post=\\"" + esc(it.id) + "\\" type=\\"button\\">Delete</button>" +
              "</div></div>";
          }).join("") || "<p class=\\"muted\\">No posts yet.</p>");
      } else if (tab === "newsletters") {
        var n = await api("/api/dashboard/newsletters");
        dashView.innerHTML = renderHelpCard(
          "How Newsletters work (Target Tags, Preheaders & Unsubscribe)",
          "Newsletters send a one-time email broadcast to your subscribers. Use Automations instead if you want every new subscriber to receive a timed welcome sequence.",
          [
            { term: "Preheader", desc: "Short preview line shown beside the subject line inside Gmail, Apple Mail, and Outlook before opening." },
            { term: "Target Tag", desc: "Leave blank to email all active subscribers, or enter one tag (e.g. reader-magnet) to message only that group." },
            { term: "{{unsubscribe_url}}", desc: "Automatically inserts each reader's one-click unsubscribe link. An unsubscribe footer is also appended if omitted." },
            { term: "Queued vs. Draft", desc: "Queued issues send automatically once their scheduled Send Time arrives. Draft issues never send." }
          ],
          [
            { label: "Newsletters Guide", url: "https://plotlint.com/docs/press-dashboard#newsletters" },
            { label: "Markdown & Merge Tags", url: "https://plotlint.com/docs/markdown" }
          ],
          false
        ) +
          "<form id=\\"newsletter-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h2 style=\\"margin:0 0 0.65rem;\\">Compose / Schedule Newsletter</h2>" +
          "<div class=\\"dash-preset-row\\" style=\\"margin-bottom:0.85rem;\\">" +
          "<strong style=\\"font-size:0.84rem;\\">Starter templates:</strong>" +
          "<button type=\\"button\\" class=\\"dash-md-chip\\" data-nl-preset=\\"launch\\">New Release Alert</button>" +
          "<button type=\\"button\\" class=\\"dash-md-chip\\" data-nl-preset=\\"monthly\\">Monthly Reader Letter</button>" +
          "</div>" +
          "<div style=\\"display:grid;gap:0.75rem;\\">" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"nl-subject\\">Email Subject Line</label>" +
          "<input id=\\"nl-subject\\" name=\\"subject\\" placeholder=\\"e.g. Chapter 1 is ready + launch news\\" required style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-grid-2\\">" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"nl-preheader\\">Inbox Preview Text (Preheader)</label>" + renderInlineTip("Preheader", "Optional short summary displayed next to your subject line in inbox lists.") + "</div>" +
          "<input id=\\"nl-preheader\\" name=\\"preheader\\" placeholder=\\"Shown beside subject line in inbox...\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"nl-target-tag\\">Audience Filter (Tag)</label>" + renderInlineTip("Target Tag", "Leave blank to email all active subscribers, or enter a tag like arc-team or reader-magnet.") + "</div>" +
          "<input id=\\"nl-target-tag\\" name=\\"target_tag\\" placeholder=\\"Blank = all active subscribers\\" style=\\"padding:0.45rem;\\"></div>" +
          "</div>" +
          "<div><label class=\\"dash-field-label\\" for=\\"nl-body-md\\" style=\\"display:block;margin-bottom:0.3rem;\\">Email Body (Markdown &amp; Spoiler-Checked)</label>" +
          renderMdToolbar("nl-body-md", true, "nl-spoiler-out") +
          "<textarea id=\\"nl-body-md\\" name=\\"body_md\\" rows=\\"6\\" placeholder=\\"Write your reader letter here... Use **bold**, [links](https://...), and {{unsubscribe_url}}.\\" style=\\"padding:0.55rem;\\"></textarea>" +
          "<div id=\\"nl-spoiler-out\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.45rem;\\"></div></div>" +
          "<div class=\\"dash-grid-2\\" style=\\"align-items:end;\\">" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"nl-send-at\\">Send Date &amp; Time (Local)</label>" +
          "<input id=\\"nl-send-at\\" type=\\"datetime-local\\" name=\\"send_at\\" value=\\"" + esc(isoToLocalDatetime()) + "\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"nl-status\\">Status</label>" +
          "<select id=\\"nl-status\\" name=\\"status\\"><option value=\\"queued\\">Queued (send at scheduled time)</option><option value=\\"draft\\">Draft (save without sending)</option></select></div>" +
          "</div>" +
          "<details class=\\"dash-advanced\\"><summary>Advanced: Custom Issue ID (optional)</summary><div class=\\"dash-advanced-inner\\">" +
          "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Issue ID</span><input id=\\"nl-id\\" name=\\"id\\" placeholder=\\"Auto-generated if left blank\\" style=\\"padding:0.45rem;\\">" +
          "<span class=\\"dash-field-hint\\">Only enter an existing Issue ID if you want to overwrite that saved issue.</span></label></div></details>" +
          "<div style=\\"display:flex;gap:0.5rem;flex-wrap:wrap;\\"><button class=\\"btn\\" type=\\"submit\\">Save Newsletter</button><button type=\\"button\\" id=\\"nl-now-btn\\" class=\\"btn btn-outline\\">Set Time to Now</button></div>" +
          "</div></form>" +
          "<h2 style=\\"margin:1.25rem 0 0.65rem;font-size:1.15rem;\\">Scheduled &amp; Sent Issues (" + (n.items || []).length + ")</h2>" +
          ((n.items || []).map(function (it) {
            return "<div class=\\"card\\" style=\\"margin-bottom:0.75rem;\\">" +
              "<strong>" + esc(it.subject) + "</strong> <span class=\\"badge\\">" + esc(it.status) + "</span>" +
              " <span class=\\"badge\\">" + (it.target_tag ? "Tag: " + esc(it.target_tag) : "All active") + "</span>" +
              "<div class=\\"muted\\">" + esc(it.id) + " &middot; " + esc(it.send_at) + "</div>" +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.5rem;align-items:center;\\">" +
              "<input type=\\"email\\" aria-label=\\"Test send email for " + esc(it.subject) + "\\" autocomplete=\\"email\\" data-test-email-for=\\"" + esc(it.id) + "\\" placeholder=\\"Send preview to: you@example.com\\" style=\\"flex:1 1 220px;padding:0.35rem 0.55rem;\\">" +
              "<button class=\\"btn btn-sm\\" data-test-send-id=\\"" + esc(it.id) + "\\" type=\\"button\\">Send Test Preview</button>" +
              "</div></div>";
          }).join("") || "<p class=\\"muted\\">No newsletters yet.</p>");
      } else if (tab === "automations") {
        var au = await api("/api/dashboard/automations");
        var baseAutos = au.items || [];
        cachedAutomations = IS_DEMO && demoAutomationsOverlay.length ? demoAutomationsOverlay : baseAutos;
        dashView.innerHTML = renderHelpCard(
          "How Drip Sequences work & what every field means",
          "A drip sequence is an automated series of welcome emails sent on a schedule (Day 0, Day 3, Day 7...) after a reader joins your list.",
          [
            { term: "Who Gets It (Trigger Tag)", desc: "Choose Everyone (*) or pick a tag like reader-magnet so only readers who claimed a specific free bonus enter this series." },
            { term: "Step Number", desc: "1 = first email sent, 2 = second email, and so on. Match an existing Sequence ID and Step Number to update an existing step." },
            { term: "Send After (Days)", desc: "Wait time after signup before sending that step. Use 0 to send right after the reader confirms their email." },
            { term: "Spoiler Guard", desc: "Every email body is automatically checked against unpublished book spoiler rules so twists never leak to new subscribers." }
          ],
          [
            { label: "Full Automations & Drip Guide", url: "https://plotlint.com/docs/press-dashboard#automations" },
            { label: "Markdown & Merge Tags Guide", url: "https://plotlint.com/docs/markdown" }
          ],
          true
        ) +
          "<form id=\\"automation-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h2 style=\\"margin:0 0 0.65rem;\\">Add or Edit an Automated Email Step</h2>" +
          "<div class=\\"dash-preset-row\\" style=\\"margin-bottom:0.9rem;\\">" +
          "<strong style=\\"font-size:0.84rem;\\">1-Click Examples:</strong>" +
          "<button type=\\"button\\" class=\\"dash-md-chip\\" data-auto-preset=\\"welcome\\">Welcome + Bonus Story (Day 0)</button>" +
          "<button type=\\"button\\" class=\\"dash-md-chip\\" data-auto-preset=\\"behindScenes\\">Behind the Story (Day 3)</button>" +
          "<button type=\\"button\\" class=\\"dash-md-chip\\" data-auto-preset=\\"readingOrder\\">Reading Order Guide (Day 7)</button>" +
          "</div>" +
          "<div style=\\"display:grid;gap:0.85rem;\\">" +
          "<div class=\\"dash-grid-3\\">" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-name\\">Sequence Name</label>" + renderInlineTip("Sequence Name", "Friendly title for this email series. PlotLint creates the internal ID from this automatically.") + "</div>" +
          "<input id=\\"auto-name\\" name=\\"name\\" placeholder=\\"e.g. Welcome Reader Series\\" required style=\\"padding:0.45rem;\\">" +
          "<p class=\\"dash-field-hint\\">Shown only to you inside the dashboard.</p></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-trigger-preset\\">Who Gets This? (Trigger)</label>" + renderInlineTip("Trigger Tag", "Use * for every subscriber, reader-magnet for free-book signups, or enter any custom subscriber tag.") + "</div>" +
          "<select id=\\"auto-trigger-preset\\">" +
          "<option value=\\"*\\">Every new subscriber (*)</option>" +
          "<option value=\\"reader-magnet\\">Bonus download signups (reader-magnet)</option>" +
          "<option value=\\"arc-team\\">Early review team (arc-team)</option>" +
          "<option value=\\"custom\\">Custom tag...</option>" +
          "</select>" +
          "<div id=\\"auto-trigger-custom-wrap\\" hidden style=\\"margin-top:0.35rem;\\"><label class=\\"sr-only\\" for=\\"auto-trigger\\">Custom Trigger Tag</label><input id=\\"auto-trigger\\" name=\\"trigger_tag\\" value=\\"*\\" placeholder=\\"Enter custom tag name\\" style=\\"padding:0.45rem;\\"></div>" +
          "<p class=\\"dash-field-hint\\">Readers matching this tag start Step 1 after confirming their email.</p></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-status\\">Status</label>" + renderInlineTip("Status", "Active sends emails automatically. Paused halts new sends cleanly. Draft saves work without activating.") + "</div>" +
          "<select id=\\"auto-status\\" name=\\"status\\"><option value=\\"active\\">Active — sends automatically</option><option value=\\"paused\\">Paused — stop sending</option><option value=\\"draft\\">Draft — save without sending</option></select>" +
          "<p class=\\"dash-field-hint\\">Pause anytime without losing existing subscriber progress.</p></div>" +
          "</div>" +
          "<div class=\\"dash-grid-2\\">" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-step-order\\">Step Order</label>" + renderInlineTip("Step Order", "The email number in this series (1 = first email, 2 = second email, 3 = third email).") + "</div>" +
          "<input id=\\"auto-step-order\\" name=\\"step_order\\" type=\\"number\\" min=\\"1\\" value=\\"1\\" style=\\"padding:0.45rem;\\">" +
          "<p class=\\"dash-field-hint\\">Emails go out in ascending step order (1, 2, 3...).</p></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-delay-days\\">Send Delay (Days After Signup)</label>" + renderInlineTip("Send Delay", "Number of days after a subscriber confirms before sending this email. Enter 0 to send immediately.") + "</div>" +
          "<input id=\\"auto-delay-days\\" name=\\"delay_days\\" type=\\"number\\" min=\\"0\\" value=\\"0\\" style=\\"padding:0.45rem;\\">" +
          "<p class=\\"dash-field-hint\\">0 = send immediately after signup &middot; 3 = 3 days later &middot; 7 = 1 week later.</p></div>" +
          "</div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"auto-subject\\">Email Subject Line</label>" +
          "<input id=\\"auto-subject\\" name=\\"subject\\" placeholder=\\"e.g. Welcome! Here is your free bonus story\\" required style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"auto-preheader\\">Inbox Preview Text (Optional Preheader)</label>" + renderInlineTip("Preheader", "A short teaser shown right next to the subject line in Gmail and Apple Mail before readers open it.") + "</div>" +
          "<input id=\\"auto-preheader\\" name=\\"preheader\\" placeholder=\\"e.g. Plus the reading order for the series\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div><label class=\\"dash-field-label\\" for=\\"auto-body-md\\" style=\\"display:block;margin-bottom:0.3rem;\\">Email Content (Markdown &amp; Checked by Spoiler Guard)</label>" +
          renderMdToolbar("auto-body-md", true, "auto-spoiler-out") +
          "<textarea id=\\"auto-body-md\\" name=\\"body_md\\" rows=\\"6\\" placeholder=\\"Write your email here... Include [links](https://...) and {{unsubscribe_url}} if desired.\\" style=\\"padding:0.55rem;\\"></textarea>" +
          "<div id=\\"auto-spoiler-out\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.45rem;\\"></div></div>" +
          "<details class=\\"dash-advanced\\"><summary>Advanced: Sequence ID (auto-generated from name)</summary><div class=\\"dash-advanced-inner\\">" +
          "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Sequence ID</span><input id=\\"auto-id\\" name=\\"automation\\" placeholder=\\"welcome-series\\" style=\\"padding:0.45rem;\\">" +
          "<span class=\\"dash-field-hint\\">Used internally to group steps together. Leave auto-filled unless matching an existing sequence.</span></label>" +
          "</div></details>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;\\">" +
          "<button class=\\"btn\\" type=\\"submit\\">Save Automation Step</button>" +
          "<button class=\\"btn btn-outline\\" type=\\"button\\" id=\\"auto-reset-btn\\">Clear Form</button>" +
          (IS_DEMO ? "<span class=\\"muted\\" style=\\"font-size:0.84rem;\\">Demo Sandbox: Saves preview directly in your browser.</span>" : "") +
          "</div>" +
          "<p id=\\"automation-form-error\\" class=\\"muted\\" role=\\"alert\\" style=\\"color:var(--danger);margin:0;\\"></p>" +
          "</div></form>" +
          "<h2 style=\\"margin:1.25rem 0 0.65rem;font-size:1.15rem;\\">Configured Sequences (" + cachedAutomations.length + ")</h2>" +
          (cachedAutomations.length
            ? "<section class=\\"dash-chart-card\\" style=\\"margin-bottom:0.9rem;\\"><div class=\\"dash-chart-head\\"><div><h3>Sequence Enrollment Funnel</h3><p class=\\"dash-chart-sub\\">Completed vs. in-progress subscribers per drip sequence</p></div></div><div class=\\"dash-chart-wrap is-compact\\"><canvas id=\\"chart-auto-funnel\\" aria-label=\\"Automation enrollment funnel chart\\"></canvas></div></section>"
            : "") +
          (cachedAutomations.map(function (seq) {
            var steps = (seq.steps || []).slice().sort(function (a, b) { return (a.step_order || 0) - (b.step_order || 0); });
            var stepsHtml = steps.map(function (st) {
              return "<div class=\\"card\\" style=\\"margin-top:0.65rem;padding:1rem;\\">" +
                "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.5rem;align-items:center;\\">" +
                "<div><span class=\\"badge badge-connected\\">Day " + esc(st.delay_days != null ? st.delay_days : 0) + "</span> " +
                "<span class=\\"badge\\">Step " + esc(st.step_order || 1) + "</span> " +
                "<strong>" + esc(st.subject) + "</strong></div>" +
                "</div>" +
                (st.preheader ? "<p class=\\"muted\\" style=\\"margin:0.35rem 0 0;\\">" + esc(st.preheader) + "</p>" : "") +
                (st.body_text || st.body_html ? "<details style=\\"margin-top:0.45rem;\\"><summary class=\\"muted\\" style=\\"cursor:pointer;min-height:44px;display:flex;align-items:center;\\">Preview email content</summary><div class=\\"muted\\" style=\\"white-space:pre-wrap;margin-top:0.4rem;\\">" + esc(st.body_text || st.body_html || "") + "</div></details>" : "") +
                "</div>";
            }).join("");
            return "<div class=\\"card\\" style=\\"margin-bottom:0.85rem;\\">" +
              "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.5rem;align-items:center;\\">" +
              "<div><h3 style=\\"margin:0;display:inline;font-size:1.08rem;\\">" + esc(seq.name || seq.id) + "</h3> <span class=\\"badge\\">" + esc(seq.status || "active") + "</span> <span class=\\"badge\\">Trigger: " + esc(seq.trigger_tag || "*") + "</span></div>" +
              "<div class=\\"tag-pills\\">" +
              "<span class=\\"safe-pill\\" style=\\"margin-top:0;\\">" + esc(seq.enrolled_count || 0) + " enrolled (" + esc(seq.active_count || 0) + " active &middot; " + esc(seq.completed_count || 0) + " completed)</span>" +
              "<button class=\\"btn btn-sm btn-outline\\" type=\\"button\\" data-add-step-auto=\\"" + esc(seq.id) + "\\">+ Add Next Step</button>" +
              "</div></div>" +
              (stepsHtml || "<p class=\\"muted\\" style=\\"margin-top:0.65rem;\\">No steps configured yet.</p>") +
              "</div>";
          }).join("") || "<p class=\\"muted\\">No automation sequences configured yet.</p>");
        if (cachedAutomations.length) {
          var ctAuto = getChartTheme();
          createChart("chart-auto-funnel", {
            type: "bar",
            data: {
              labels: cachedAutomations.map(function (s) { return s.name || s.id; }),
              datasets: [
                { label: "Completed", data: cachedAutomations.map(function (s) { return Number(s.completed_count || 0); }), backgroundColor: ctAuto.sage, borderRadius: 5, maxBarThickness: 42 },
                { label: "In Progress", data: cachedAutomations.map(function (s) { return Number(s.active_count || 0); }), backgroundColor: ctAuto.accent, borderRadius: 5, maxBarThickness: 42 }
              ]
            },
            options: {
              indexAxis: "y",
              responsive: true,
              maintainAspectRatio: false,
              plugins: { legend: { position: "bottom", labels: { color: ctAuto.ink, boxWidth: 12 } } },
              scales: {
                x: { stacked: true, beginAtZero: true, ticks: { color: ctAuto.muted, precision: 0 }, grid: { color: hexToRgba(ctAuto.rule, 0.7) } },
                y: { stacked: true, ticks: { color: ctAuto.ink }, grid: { display: false } }
              }
            }
          });
        }
      } else if (tab === "social" || tab === "replies") {
        dashView.innerHTML = "<h2 class=\\"sr-only\\">Social Studio</h2><div id=\\"social-studio-host\\"><p class=\\"muted\\">Loading Social Studio...</p></div>";
        var studioHost = document.getElementById("social-studio-host");
        if (!window.PlotLintSocialStudio) {
          throw new Error("Social Studio script is still loading. Please try again.");
        }
        await window.PlotLintSocialStudio.mount(studioHost, {
          isDemo: IS_DEMO,
          initialTab: tab === "replies" ? "inbox" : "compose",
          siteTitle: SITE_TITLE,
          authorName: AUTHOR_NAME,
          authorHandle: AUTHOR_HANDLE,
          avatarUrl: AUTHOR_PHOTO_URL,
          siteUrl: SITE_URL,
          platformLimits: PLATFORM_LIMITS,
          loadState: async function () {
            var res = await Promise.all([
              api("/api/dashboard/social"),
              api("/api/dashboard/replies"),
              api("/api/dashboard/books"),
              api("/api/dashboard/media").catch(function () { return { items: [] }; }),
              api("/api/dashboard/settings").catch(function () { return { keys: [] }; })
            ]);
            return {
              posts: res[0].items || [],
              replies: res[1].items || [],
              books: res[2].items || [],
              media: res[3].items || [],
              settings: res[4] || { keys: [] }
            };
          },
          createPosts: function (payload) {
            return api("/api/dashboard/social", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payload)
            });
          },
          updatePost: function (id, payload) {
            return api("/api/dashboard/social/" + encodeURIComponent(id), {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payload)
            });
          },
          deletePost: function (id) {
            return api("/api/dashboard/social/" + encodeURIComponent(id), {
              method: "DELETE"
            });
          },
          publishNow: function (id) {
            return api("/api/dashboard/social/" + encodeURIComponent(id) + "/publish-now", {
              method: "POST"
            });
          },
          checkSpoilers: function (text) {
            return api("/api/dashboard/spoiler-check", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ text: text })
            });
          },
          actionReply: function (id, payload) {
            return api("/api/dashboard/replies/" + encodeURIComponent(id), {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payload)
            });
          },
          uploadMedia: function (payload) {
            return api("/api/dashboard/media", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payload)
            });
          },
          saveChannels: function (values) {
            return api("/api/dashboard/settings", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ values: values })
            });
          },
          clearChannels: function (clearKeys) {
            return api("/api/dashboard/settings", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ clear: clearKeys })
            });
          },
          testConnection: function (platform) {
            return api("/api/dashboard/social/test-connection", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ platform: platform })
            });
          },
          onToast: function (msg, isErr) {
            setStatus(msg, isErr);
          }
        });
      } else if (tab === "subscribers") {
        var subUrl = subscriberTagFilter
          ? "/api/dashboard/subscribers?tag=" + encodeURIComponent(subscriberTagFilter)
          : "/api/dashboard/subscribers";
        var sb = await api(subUrl);
        var subItems = sb.items || [];
        var knownTags = [];
        subItems.forEach(function (it) {
          var tArr = Array.isArray(it.tags) ? it.tags : [];
          tArr.forEach(function (tg) { if (tg && knownTags.indexOf(tg) === -1) knownTags.push(tg); });
        });
        var subStatusCounts = { active: 0, pending: 0, unsubscribed: 0 };
        var tagFreq = {};
        subItems.forEach(function (it) {
          if (it.status === "active") subStatusCounts.active += 1;
          else if (it.status === "pending") subStatusCounts.pending += 1;
          else subStatusCounts.unsubscribed += 1;
          (Array.isArray(it.tags) ? it.tags : []).forEach(function (tg) {
            if (tg) tagFreq[tg] = (tagFreq[tg] || 0) + 1;
          });
        });
        var tagEntries = Object.keys(tagFreq).map(function (k) { return { tag: k, count: tagFreq[k] }; })
          .sort(function (a, b) { return b.count - a.count; }).slice(0, 8);

        dashView.innerHTML = renderHelpCard(
          "How Subscribers & Reader Tags work",
          "Filter readers by interest tag or click a tag pill to target specific book fans with dedicated newsletters or drip sequences.",
          [
            { term: "Active vs. Pending", desc: "Pending readers haven't clicked their confirmation link yet; Active readers receive broadcasts and automations." },
            { term: "Reader Tags", desc: "Comma-separated labels (like reader-magnet or arc-team) that control which automations and newsletters a reader receives." }
          ],
          [
            { label: "Subscribers & Tags Guide", url: "https://plotlint.com/docs/press-dashboard#subscribers" }
          ],
          false
        ) +
          "<h2 class=\\"sr-only\\">Subscriber Visual Overview &amp; Directory</h2>" +
          "<div class=\\"dash-charts-grid\\" style=\\"margin-bottom:1rem;\\">" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>Subscriber Status</h3><p class=\\"dash-chart-sub\\">Confirmed readers vs. pending opt-ins</p></div></div><div class=\\"dash-chart-wrap is-compact\\"><canvas id=\\"chart-sub-status\\" aria-label=\\"Subscriber status breakdown chart\\"></canvas></div></section>" +
          "<section class=\\"dash-chart-card\\"><div class=\\"dash-chart-head\\"><div><h3>Top Reader Tags</h3><p class=\\"dash-chart-sub\\">Audience interest segments in current list</p></div></div><div class=\\"dash-chart-wrap is-compact\\"><canvas id=\\"chart-sub-tags\\" aria-label=\\"Reader tags frequency chart\\"></canvas></div></section>" +
          "</div>" +
          "<form id=\\"subscriber-filter-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.55rem;align-items:center;\\">" +
          "<input id=\\"sub-tag-filter\\" name=\\"tag\\" aria-label=\\"Filter subscribers by tag\\" value=\\"" + esc(subscriberTagFilter) + "\\" placeholder=\\"Filter by tag (e.g. reader-magnet)\\" style=\\"flex:1 1 220px;padding:0.45rem;\\">" +
          "<button class=\\"btn btn-sm\\" type=\\"submit\\">Filter</button>" +
          (subscriberTagFilter ? "<button class=\\"btn btn-sm btn-outline\\" id=\\"sub-filter-clear\\" type=\\"button\\">Clear Filter</button>" : "") +
          "</div>" +
          (knownTags.length ? "<div class=\\"tag-pills\\" style=\\"margin-top:0.65rem;\\"><span class=\\"muted\\">Quick filter:</span>" + knownTags.map(function (tg) {
            var activeFilter = subscriberTagFilter === tg;
            return "<button class=\\"btn btn-sm" + (activeFilter ? "" : " btn-outline") + "\\" type=\\"button\\" data-filter-tag=\\"" + esc(tg) + "\\">" + esc(tg) + "</button>";
          }).join("") + "</div>" : "") +
          "</form>" +
          (subItems.map(function (it) {
            var tagsArr = Array.isArray(it.tags) ? it.tags : [];
            var pillsHtml = tagsArr.map(function (tg) {
              return "<span class=\\"badge badge-connected\\">" + esc(tg) + "</span>";
            }).join(" ");
            return "<div class=\\"card\\" style=\\"margin-bottom:0.65rem;\\">" +
              "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.5rem;align-items:center;\\">" +
              "<div><strong>" + esc(it.email) + "</strong> <span class=\\"badge\\">" + esc(it.status) + "</span> " + pillsHtml + "</div>" +
              "</div>" +
              "<form class=\\"sub-tags-form\\" data-sub-id=\\"" + esc(it.id) + "\\" style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.6rem;align-items:center;\\">" +
              "<input type=\\"text\\" name=\\"tags\\" aria-label=\\"Edit tags for " + esc(it.email) + "\\" value=\\"" + esc(tagsArr.join(", ")) + "\\" placeholder=\\"Comma-separated tags\\" style=\\"flex:1 1 220px;padding:0.4rem;\\">" +
              "<button class=\\"btn btn-sm btn-outline\\" type=\\"submit\\">Save Tags</button>" +
              "</form></div>";
          }).join("") || "<p class=\\"muted\\">No subscribers" + (subscriberTagFilter ? " matching tag &ldquo;" + esc(subscriberTagFilter) + "&rdquo;" : "") + ".</p>");

        var ctSub = getChartTheme();
        createChart("chart-sub-status", {
          type: "doughnut",
          data: {
            labels: ["Active", "Pending Confirm", "Unsubscribed"],
            datasets: [{
              data: [subStatusCounts.active, subStatusCounts.pending, subStatusCounts.unsubscribed],
              backgroundColor: [ctSub.sage, ctSub.amber, ctSub.slate],
              borderColor: ctSub.card,
              borderWidth: 2
            }]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: "bottom", labels: { color: ctSub.ink, boxWidth: 12 } } }
          }
        });
        createChart("chart-sub-tags", {
          type: "bar",
          data: {
            labels: tagEntries.length ? tagEntries.map(function (t) { return t.tag; }) : ["No tags yet"],
            datasets: [{
              label: "Subscribers",
              data: tagEntries.length ? tagEntries.map(function (t) { return t.count; }) : [0],
              backgroundColor: ctSub.accent,
              borderRadius: 6
            }]
          },
          options: {
            indexAxis: "y",
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { beginAtZero: true, ticks: { color: ctSub.muted, precision: 0 }, grid: { color: hexToRgba(ctSub.rule, 0.7) } },
              y: { ticks: { color: ctSub.ink }, grid: { display: false } }
            }
          }
        });
      } else if (tab === "announcements") {
        var an = await api("/api/dashboard/announcements");
        dashView.innerHTML = renderHelpCard(
          "How Announcement Banners work (Eyebrow, CTA & Display Priority)",
          "Displays a slim top banner across every public page of your author site for book launches, preorders, or free bonus chapters.",
          [
            { term: "Eyebrow", desc: "Short uppercase label shown before the headline (e.g. OUT NOW or NEW RELEASE)." },
            { term: "Display Order", desc: "Lower numbers show first when multiple announcements are active (1 beats 10)." }
          ],
          [
            { label: "Announcements Guide", url: "https://plotlint.com/docs/press-dashboard#announcements" }
          ],
          false
        ) +
          "<form id=\\"ann-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h2 style=\\"margin:0 0 0.75rem;\\">Create Site-Wide Announcement</h2>" +
          "<div class=\\"dash-ann-preview\\" id=\\"ann-live-preview\\" style=\\"margin-bottom:0.85rem;\\">" +
          "<div><span class=\\"badge\\" style=\\"margin-right:0.45rem;\\" id=\\"ann-prev-eyebrow\\">NEW RELEASE</span> <strong id=\\"ann-prev-title\\">Your announcement headline</strong> <span id=\\"ann-prev-body\\" style=\\"opacity:0.88;margin-left:0.35rem;\\">Short message shown to visitors.</span></div>" +
          "<span class=\\"btn btn-sm\\" id=\\"ann-prev-cta\\">Learn More</span>" +
          "</div>" +
          "<div style=\\"display:grid;gap:0.75rem;\\">" +
          "<div class=\\"dash-grid-ann-top\\">" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"ann-eyebrow\\">Short Label (Eyebrow)</label>" + renderInlineTip("Eyebrow", "Optional 1-3 word tag before the headline, e.g. OUT NOW or FREE PREQUEL.") + "</div>" +
          "<input id=\\"ann-eyebrow\\" name=\\"eyebrow\\" placeholder=\\"e.g. NEW RELEASE\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"ann-title\\">Banner Headline</label>" +
          "<input id=\\"ann-title\\" name=\\"title\\" placeholder=\\"e.g. Book 3 launches Tuesday!\\" required style=\\"padding:0.45rem;\\"></div>" +
          "</div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"ann-body\\">Short Message (optional)</label>" +
          "<input id=\\"ann-body\\" name=\\"body\\" placeholder=\\"e.g. Read Chapter 1 free before launch day.\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-grid-ann-cta\\">" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"ann-cta-label\\">Button Text</label>" +
          "<input id=\\"ann-cta-label\\" name=\\"cta_label\\" placeholder=\\"e.g. Read Chapter 1\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"ann-cta-url\\">Button Destination URL</label>" +
          "<input id=\\"ann-cta-url\\" name=\\"cta_url\\" placeholder=\\"/books/book-1 or https://...\\" style=\\"padding:0.45rem;\\"></div>" +
          "<div class=\\"dash-field\\"><div class=\\"dash-field-top\\"><label class=\\"dash-field-label\\" for=\\"ann-priority\\">Order</label>" + renderInlineTip("Display Order", "Lower numbers appear first when more than one banner is active.") + "</div>" +
          "<input id=\\"ann-priority\\" name=\\"priority\\" type=\\"number\\" value=\\"10\\" style=\\"padding:0.45rem;\\"></div>" +
          "</div>" +
          "<label style=\\"display:inline-flex;align-items:center;gap:0.45rem;font-size:0.9rem;font-weight:600;\\"><input type=\\"checkbox\\" name=\\"is_active\\" checked> Show banner on public site immediately</label>" +
          "<div><button class=\\"btn\\" type=\\"submit\\">Save Announcement</button></div>" +
          "</div></form>" +
          "<h2 style=\\"margin:1.25rem 0 0.65rem;font-size:1.15rem;\\">Saved Announcements (" + (an.items || []).length + ")</h2>" +
          ((an.items || []).map(function (it) {
            return "<div class=\\"card\\" style=\\"margin-bottom:0.75rem;\\">" +
              "<strong>" + esc(it.title) + "</strong> <span class=\\"badge\\">" + (it.is_active ? "active" : "inactive") + "</span>" +
              "<div class=\\"muted\\">Display order: " + esc(it.priority) + " &middot; started " + esc(it.starts_at) + "</div>" +
              "<div style=\\"margin-top:0.5rem;display:flex;gap:0.4rem;\\">" +
              "<button class=\\"btn btn-sm btn-outline\\" data-toggle-ann=\\"" + esc(it.id) + "\\" data-next-active=\\"" + (it.is_active ? "0" : "1") + "\\" type=\\"button\\">" + (it.is_active ? "Deactivate" : "Activate") + "</button>" +
              "<button class=\\"btn btn-sm btn-outline\\" data-delete-ann=\\"" + esc(it.id) + "\\" type=\\"button\\">Delete</button>" +
              "</div></div>";
          }).join("") || "<p class=\\"muted\\">No announcements.</p>");
      } else if (tab === "media") {
        var mRes = await api("/api/dashboard/media").catch(function () { return { items: [] }; });
        var mItems = mRes.items || [];
        dashView.innerHTML = renderHelpCard(
          "Book Covers & Image Upload Guide",
          "Upload artwork once to Cloudflare R2 and reuse its URL across book pages, newsletters, blog posts, and Social Studio.",
          [
            { term: "Recommended Cover Size", desc: "2:3 portrait aspect ratio (for example 1200x1800 PNG or JPG) looks crispest on book cards." },
            { term: "Reusing Images", desc: "Click Copy URL on any uploaded image below to paste it into a newsletter, blog post, or promo." }
          ],
          [
            { label: "Media Library Guide", url: "https://plotlint.com/docs/press-dashboard#media" }
          ],
          false
        ) +
          "<h2 style=\\"margin:0 0 0.75rem;font-size:1.15rem;\\">Stored Images (" + mItems.length + ")</h2>" +
          (mItems.length
            ? "<div class=\\"ss-media-grid\\" style=\\"margin-bottom:1.25rem;\\">" + mItems.map(function (m) {
                return "<div class=\\"ss-media-tile\\" style=\\"cursor:default;\\">" +
                  "<img src=\\"" + esc(m.url) + "\\" alt=\\"" + esc(m.label || m.key) + "\\">" +
                  "<strong style=\\"font-size:0.78rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\\">" + esc(m.label || m.key) + "</strong>" +
                  "<div style=\\"display:flex;justify-content:space-between;align-items:center;gap:0.25rem;\\">" +
                  "<span class=\\"muted\\" style=\\"font-size:0.72rem;\\">" + esc(m.source || "r2") + "</span>" +
                  "<button type=\\"button\\" class=\\"dash-md-chip\\" data-copy-media=\\"" + esc(m.url) + "\\" style=\\"min-height:28px;font-size:0.72rem;\\">Copy URL</button>" +
                  "</div></div>";
              }).join("") + "</div>"
            : "<p class=\\"muted\\" style=\\"margin-bottom:1rem;\\">No stored images yet. Upload your first cover or photo below.</p>") +
          "<form id=\\"media-form\\" class=\\"card\\" style=\\"display:grid;gap:0.75rem;max-width:560px;\\">" +
          "<h2 style=\\"margin:0;font-size:1.15rem;\\">Upload New Image</h2>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"media-file\\">1. Choose Image File (PNG, JPG, WebP)</label>" +
          "<input type=\\"file\\" id=\\"media-file\\" accept=\\"image/*\\" required style=\\"padding:0.4rem;\\"></div>" +
          "<div class=\\"dash-field\\"><label class=\\"dash-field-label\\" for=\\"media-folder\\">2. Library Folder</label>" +
          "<select id=\\"media-folder\\"><option value=\\"covers\\">Book Covers (covers/)</option><option value=\\"uploads\\">Blog &amp; Social Art (uploads/)</option><option value=\\"author\\">Author Photos (author/)</option></select></div>" +
          "<details class=\\"dash-advanced\\"><summary>Advanced: Custom Storage Path &amp; Content-Type</summary><div class=\\"dash-advanced-inner\\">" +
          "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">Storage Key (R2 Path)</span><input name=\\"key\\" id=\\"media-key\\" placeholder=\\"e.g. covers/book-1.png\\" style=\\"padding:0.45rem;\\"></label>" +
          "<label class=\\"dash-field\\"><span class=\\"dash-field-label\\">MIME Content-Type</span><input name=\\"content_type\\" id=\\"media-ct\\" placeholder=\\"Auto-detected from file (e.g. image/png)\\" style=\\"padding:0.45rem;\\"></label>" +
          "</div></details>" +
          "<div><button class=\\"btn\\" type=\\"submit\\">Upload Image</button></div>" +
          "</form>" +
          "<p id=\\"media-result\\" class=\\"muted\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.75rem;\\"></p>";
      } else if (tab === "settings") {
        var st = await api("/api/dashboard/settings");
        renderSettingsView(st);
      }
    } catch (e) {
      if (e.message !== "Unauthorized") dashView.innerHTML = "<p class=\\"muted\\" role=\\"alert\\" style=\\"color:var(--danger);\\">Error: " + esc(e.message) + "</p>";
    }
  }

  document.getElementById("login-form").addEventListener("submit", async function (e) {
    e.preventDefault();
    var pw = document.getElementById("admin-password").value;
    var err = document.getElementById("login-error");
    err.textContent = "";
    var r = await fetch("/api/dashboard/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ password: pw })
    });
    var j = await r.json();
    if (!r.ok) {
      err.textContent = j.error || "Invalid credentials";
      return;
    }
    loginPanel.style.display = "none";
    appPanel.style.display = "";
    logoutBtn.style.display = "";
    loadTab("overview");
    refreshSidebarBadges();
  });

  logoutBtn.addEventListener("click", async function () {
    await fetch("/api/dashboard/logout", { method: "POST" });
    loginPanel.style.display = "";
    appPanel.style.display = "none";
    logoutBtn.style.display = "none";
  });

  if (sidebarEl) {
    sidebarEl.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-tab]");
      if (btn) {
        if (window.innerWidth < 960) setDrawerOpen(false, false);
        loadTab(btn.getAttribute("data-tab"));
      }
    });
  }

  var autoIdManuallyEdited = false;
  dashView.addEventListener("input", function (e) {
    if (!e.target) return;
    if (e.target.id === "social-body" || e.target.id === "social-platform") {
      updateSocialCounter();
    } else if (e.target.id === "auto-id") {
      autoIdManuallyEdited = true;
    } else if (e.target.id === "auto-name" && !autoIdManuallyEdited) {
      var idField = document.getElementById("auto-id");
      if (idField) idField.value = slugifyText(e.target.value);
    } else if (e.target.id && e.target.id.indexOf("ann-") === 0) {
      var pe = document.getElementById("ann-prev-eyebrow");
      var pt = document.getElementById("ann-prev-title");
      var pb = document.getElementById("ann-prev-body");
      var pc = document.getElementById("ann-prev-cta");
      if (pe) {
        var ev = (document.getElementById("ann-eyebrow") || {}).value || "";
        pe.textContent = ev.trim() || "NEW RELEASE";
      }
      if (pt) {
        var tv = (document.getElementById("ann-title") || {}).value || "";
        pt.textContent = tv.trim() || "Your announcement headline";
      }
      if (pb) {
        var bv = (document.getElementById("ann-body") || {}).value || "";
        pb.textContent = bv.trim();
      }
      if (pc) {
        var cv = (document.getElementById("ann-cta-label") || {}).value || "";
        pc.textContent = cv.trim() || "Learn More";
        pc.style.display = cv.trim() ? "" : "none";
      }
    }
  });
  dashView.addEventListener("change", function (e) {
    if (!e.target) return;
    if (e.target.id === "social-platform") {
      updateSocialCounter();
    } else if (e.target.id === "auto-trigger-preset") {
      var chosen = e.target.value;
      var cWrap = document.getElementById("auto-trigger-custom-wrap");
      var cInp = document.getElementById("auto-trigger");
      if (chosen === "custom") {
        if (cWrap) cWrap.hidden = false;
        if (cInp) { cInp.value = ""; cInp.focus(); }
      } else {
        if (cWrap) cWrap.hidden = true;
        if (cInp) cInp.value = chosen;
      }
    } else if ((e.target.id === "media-file" || e.target.id === "media-folder")) {
      var fileEl = document.getElementById("media-file");
      var folderEl = document.getElementById("media-folder");
      var f = fileEl && fileEl.files && fileEl.files[0];
      if (f) {
        var ctEl = document.getElementById("media-ct");
        var keyEl = document.getElementById("media-key");
        var folder = (folderEl && folderEl.value) || "uploads";
        if (ctEl && !ctEl.value && f.type) ctEl.value = f.type;
        if (keyEl && f.name) keyEl.value = folder + "/" + f.name;
      }
    }
  });

  dashView.addEventListener("click", async function (e) {
    try {
      if (e.target && e.target.id === "dry-run-btn") {
        var dr = await api("/api/dashboard/scheduler/dry-run", { method: "POST" });
        var out = document.getElementById("dry-run-out");
        if (out) {
          out.innerHTML = "<pre style=\\"overflow:auto;padding:0.75rem;border:1px solid var(--rule);border-radius:4px;font-size:0.82rem;\\">" + esc(JSON.stringify(dr, null, 2)) + "</pre>";
        }
        return;
      }
      if (e.target && (e.target.id === "spoiler-preset-clean" || e.target.id === "spoiler-preset-leak" || e.target.id === "spoiler-check-btn")) {
        var spIn = document.getElementById("spoiler-test-input");
        var spOut = document.getElementById("spoiler-check-out");
        if (e.target.id === "spoiler-preset-clean" && spIn) {
          spIn.value = "New chapters and notes from " + SITE_TITLE + " are waiting in the reading room — subscribe for spoiler-free updates!";
        } else if (e.target.id === "spoiler-preset-leak" && spIn) {
          var firstRule = cachedSpoilerRules[0];
          if (firstRule && firstRule.sample_term) {
            spIn.value = "Exciting teaser for " + (firstRule.title || firstRule.book_id) + ": wait until you see what " + firstRule.sample_term + " does next!";
          } else {
            spIn.value = "Drafting book teaser text — no active embargo terms configured in catalog.";
          }
        }
        if (spIn && spOut) {
          var sr = await api("/api/dashboard/spoiler-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: spIn.value })
          });
          if (sr.blocked) {
            spOut.innerHTML = "<div class=\\"card\\" role=\\"alert\\" style=\\"border-color:var(--danger);\\"><strong style=\\"color:var(--danger);\\">BLOCKED BY SPOILER GUARD</strong><p style=\\"margin:0.35rem 0 0;\\">Matched embargoed terms: " + esc((sr.hits || []).map(function (h) { return h.term + " (" + h.book_id + ")"; }).join(", ")) + "</p></div>";
          } else {
            spOut.innerHTML = "<div class=\\"card\\" style=\\"border-color:var(--sage);\\"><span class=\\"safe-pill\\" style=\\"margin-top:0;\\">PASS &mdash; Spoiler-Safe</span><p class=\\"muted\\" style=\\"margin:0.35rem 0 0;\\">Checked against " + esc((sr.rules || []).length) + " active embargoed book rule set(s).</p></div>";
          }
        }
        return;
      }
      if (e.target && e.target.id === "post-now-btn") {
        var pubInput = document.getElementById("post-publish-at");
        if (pubInput) pubInput.value = isoToLocalDatetime();
        return;
      }
      if (e.target && e.target.id === "nl-now-btn") {
        var nlSendInput = document.getElementById("nl-send-at");
        if (nlSendInput) nlSendInput.value = isoToLocalDatetime();
        return;
      }
      var autoPresetBtn = e.target.closest("button[data-auto-preset]");
      if (autoPresetBtn) {
        var pr = AUTOMATION_PRESETS[autoPresetBtn.getAttribute("data-auto-preset")];
        if (pr) {
          autoIdManuallyEdited = false;
          document.getElementById("auto-name").value = pr.name;
          document.getElementById("auto-id").value = pr.id;
          syncTriggerSelect(pr.trigger_tag);
          document.getElementById("auto-status").value = pr.status;
          document.getElementById("auto-step-order").value = pr.step_order;
          document.getElementById("auto-delay-days").value = pr.delay_days;
          document.getElementById("auto-subject").value = pr.subject;
          document.getElementById("auto-preheader").value = pr.preheader;
          document.getElementById("auto-body-md").value = pr.body_md;
          setStatus("Starter template loaded — review and customize anytime.");
        }
        return;
      }
      var nlPresetBtn = e.target.closest("button[data-nl-preset]");
      if (nlPresetBtn) {
        var nKey = nlPresetBtn.getAttribute("data-nl-preset");
        if (nKey === "launch") {
          document.getElementById("nl-subject").value = "Out Today: Chapter 1 & launch details";
          document.getElementById("nl-preheader").value = "Zero spoilers — read the opening chapter free.";
          document.getElementById("nl-body-md").value = "Hello readers,\\n\\nToday is release day! You can read Chapter 1 free (with zero spoilers) or pick up your copy right here:\\n\\n[Browse the Book](" + (SITE_URL || "https://example.com") + "/books)\\n\\nThank you for reading!\\n\\n[Unsubscribe anytime]({{unsubscribe_url}})";
        } else {
          document.getElementById("nl-subject").value = SITE_TITLE + " — Monthly Reader Dispatch";
          document.getElementById("nl-preheader").value = "Writing desk notes, book progress, and reading recs.";
          document.getElementById("nl-body-md").value = "Hello readers,\\n\\nHere is what I have been working on at the writing desk this month.\\n\\n[Read Blog Notes](" + (SITE_URL || "https://example.com") + "/blog)\\n\\n[Manage preferences]({{unsubscribe_url}})";
        }
        setStatus("Starter newsletter template loaded.");
        return;
      }
      var mdInsertBtn = e.target.closest("button[data-md-insert]");
      if (mdInsertBtn) {
        var mdKind = mdInsertBtn.getAttribute("data-md-insert");
        var mdTa = document.getElementById(mdInsertBtn.getAttribute("data-md-target"));
        if (mdTa) {
          var snippets = {
            bold: "**bold text**",
            italic: "*italic text*",
            link: "[Link Text](https://example.com)",
            unsub: "\\n\\n[Manage email preferences]({{unsubscribe_url}})"
          };
          var snip = snippets[mdKind] || "";
          var start = mdTa.selectionStart != null ? mdTa.selectionStart : mdTa.value.length;
          var end = mdTa.selectionEnd != null ? mdTa.selectionEnd : mdTa.value.length;
          mdTa.value = mdTa.value.slice(0, start) + snip + mdTa.value.slice(end);
          mdTa.focus();
          mdTa.setSelectionRange(start + snip.length, start + snip.length);
        }
        return;
      }
      var checkSpBtn = e.target.closest("button[data-check-spoiler-target]");
      if (checkSpBtn) {
        var spTa = document.getElementById(checkSpBtn.getAttribute("data-check-spoiler-target"));
        var spOutEl = document.getElementById(checkSpBtn.getAttribute("data-check-spoiler-out"));
        if (spTa && spOutEl) {
          var spCheck = await api("/api/dashboard/spoiler-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: spTa.value || " " })
          });
          if (spCheck.blocked) {
            spOutEl.innerHTML = "<div class=\\"card\\" style=\\"padding:0.6rem 0.8rem;border-color:var(--danger);\\" role=\\"alert\\"><strong style=\\"color:var(--danger);\\">Spoiler Warning:</strong> Avoid naming: " + esc((spCheck.hits || []).map(function (h) { return h.term; }).join(", ")) + "</div>";
          } else {
            spOutEl.innerHTML = "<div class=\\"card\\" style=\\"padding:0.6rem 0.8rem;border-color:var(--sage);\\"><span class=\\"safe-pill\\" style=\\"margin-top:0;\\">Spoiler Guard Clear &mdash; Safe to send</span></div>";
          }
        }
        return;
      }
      var copyMediaBtn = e.target.closest("button[data-copy-media]");
      if (copyMediaBtn) {
        var mUrl = copyMediaBtn.getAttribute("data-copy-media") || "";
        if (navigator.clipboard && navigator.clipboard.writeText) {
          await navigator.clipboard.writeText(mUrl);
        }
        setStatus("Copied image URL: " + mUrl);
        return;
      }
      if (e.target && e.target.id === "post-reset-btn") {
        var pf = document.getElementById("post-form");
        if (pf) pf.reset();
        var pid = document.getElementById("post-id");
        if (pid) pid.value = "";
        return;
      }
      var editPostBtn = e.target.closest("button[data-edit-post]");
      if (editPostBtn) {
        var pid = editPostBtn.getAttribute("data-edit-post");
        var post = cachedPosts.find(function (p) { return p.id === pid; });
        if (post) {
          document.getElementById("post-id").value = post.id || "";
          document.getElementById("post-title").value = post.title || "";
          document.getElementById("post-category").value = post.category || "";
          document.getElementById("post-dek").value = post.dek || "";
          document.getElementById("post-publish-at").value = isoToLocalDatetime(post.publish_at);
          document.getElementById("post-status").value = post.status || "published";
          document.getElementById("post-featured").checked = Boolean(post.featured);
        }
        return;
      }
      var delPostBtn = e.target.closest("button[data-delete-post]");
      if (delPostBtn) {
        await api("/api/dashboard/posts/" + encodeURIComponent(delPostBtn.getAttribute("data-delete-post")), { method: "DELETE" });
        await loadTab("posts");
        setStatus("Post deleted.");
        return;
      }
      var testBtn = e.target.closest("button[data-test-send-id]");
      if (testBtn) {
        var nid = testBtn.getAttribute("data-test-send-id");
        var emailIn = dashView.querySelector("input[data-test-email-for=\\"" + nid + "\\"]");
        var toEmail = emailIn ? emailIn.value.trim() : "";
        var res = await api("/api/dashboard/newsletters/" + encodeURIComponent(nid) + "/test-send", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ to: toEmail })
        });
        setStatus("Test email sent to " + (res.to || toEmail));
        return;
      }
      var sbtn = e.target.closest("button[data-social-id]");
      if (sbtn) {
        await api("/api/dashboard/social/" + encodeURIComponent(sbtn.getAttribute("data-social-id")), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ status: sbtn.getAttribute("data-status") })
        });
        await loadTab("social");
        return;
      }
      var rbtn = e.target.closest("button[data-reply-id]");
      if (rbtn) {
        await api("/api/dashboard/replies/" + encodeURIComponent(rbtn.getAttribute("data-reply-id")), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: rbtn.getAttribute("data-action") })
        });
        await loadTab("replies");
        return;
      }
      var togAnn = e.target.closest("button[data-toggle-ann]");
      if (togAnn) {
        await api("/api/dashboard/announcements", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            id: togAnn.getAttribute("data-toggle-ann"),
            is_active: togAnn.getAttribute("data-next-active") === "1"
          })
        });
        await loadTab("announcements");
        return;
      }
      var delAnn = e.target.closest("button[data-delete-ann]");
      if (delAnn) {
        await api("/api/dashboard/announcements/" + encodeURIComponent(delAnn.getAttribute("data-delete-ann")), { method: "DELETE" });
        await loadTab("announcements");
        return;
      }
      if (e.target && e.target.id === "auto-reset-btn") {
        autoIdManuallyEdited = false;
        var af = document.getElementById("automation-form");
        if (af) af.reset();
        syncTriggerSelect("*");
        var ae = document.getElementById("automation-form-error");
        if (ae) ae.textContent = "";
        return;
      }
      var addStepBtn = e.target.closest("button[data-add-step-auto]");
      if (addStepBtn) {
        autoIdManuallyEdited = true;
        var autoId = addStepBtn.getAttribute("data-add-step-auto");
        var seq = cachedAutomations.find(function (s) { return s.id === autoId; });
        if (seq) {
          var steps = seq.steps || [];
          var nextOrder = steps.reduce(function (m, st) { return Math.max(m, Number(st.step_order || 0)); }, 0) + 1;
          var lastDelay = steps.reduce(function (m, st) { return Math.max(m, Number(st.delay_days || 0)); }, 0);
          document.getElementById("auto-id").value = seq.id || "";
          document.getElementById("auto-name").value = seq.name || "";
          syncTriggerSelect(seq.trigger_tag || "*");
          document.getElementById("auto-status").value = seq.status || "active";
          document.getElementById("auto-step-order").value = String(nextOrder);
          document.getElementById("auto-delay-days").value = String(steps.length ? lastDelay + 3 : 0);
          var subjEl = document.getElementById("auto-subject");
          if (subjEl) subjEl.focus();
        }
        return;
      }
      var subSettingsBtn = e.target.closest("button[data-settings-sub]");
      if (subSettingsBtn) {
        activeSettingsSub = subSettingsBtn.getAttribute("data-settings-sub") || "email";
        syncUrlHash("settings", activeSettingsSub);
        renderSettingsView(cachedSettings);
        return;
      }
      if (e.target && e.target.id === "settings-open-overview-guard") {
        await loadTab("overview");
        var spInEl = document.getElementById("spoiler-test-input");
        if (spInEl) spInEl.focus();
        return;
      }
      if (e.target && e.target.id === "settings-send-test-email-btn") {
        var toInput = document.getElementById("settings-test-email-to");
        var provInput = document.getElementById("settings-test-email-provider");
        var toAddr = toInput ? toInput.value.trim() : "";
        var provChoice = provInput ? provInput.value.trim() : "";
        if (!toAddr || toAddr.indexOf("@") === -1) {
          settingsEmailTestOut = { ok: false, message: "Enter a valid recipient email address first." };
          renderSettingsView(cachedSettings);
          return;
        }
        if (IS_DEMO) {
          settingsEmailTestOut = { ok: true, message: "Demo Sandbox: Test email simulated for " + toAddr + (provChoice ? " via " + provChoice.toUpperCase() : "") + ". Real outbound email is disabled in demo mode." };
          renderSettingsView(cachedSettings);
          setStatus("Test email simulated in Demo Sandbox.");
        } else {
          var er = await api("/api/dashboard/email/test-connection", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ to: toAddr, provider: provChoice || undefined })
          });
          settingsEmailTestOut = {
            ok: Boolean(er.ok),
            message: er.ok ? ("Test email sent to " + (er.to || toAddr) + " via " + String(er.provider || "default").toUpperCase() + ".") : (er.error || "Email test failed.")
          };
          renderSettingsView(cachedSettings);
          setStatus(settingsEmailTestOut.message, !er.ok);
        }
        return;
      }
      var chanTestBtn = e.target.closest("[data-chan-test]");
      if (chanTestBtn && activeTab === "settings") {
        var testChan = chanTestBtn.getAttribute("data-chan-test");
        if (testChan === "resend" || testChan === "ses") {
          var testToEl = document.getElementById("settings-test-email-to");
          var testAddr = (testToEl && testToEl.value.trim()) || (cachedSettings && cachedSettings.emailDefaults && (cachedSettings.emailDefaults.reply_to || cachedSettings.emailDefaults.from_email)) || (IS_DEMO ? "reader@example.com" : "");
          if (!testAddr || testAddr.indexOf("@") === -1) {
            settingsChannelTests[testChan] = { ok: false, error: "Enter a recipient address in Send a Test Email above first." };
            renderSettingsView(cachedSettings);
            return;
          }
          if (IS_DEMO) {
            settingsChannelTests[testChan] = { ok: true, message: "Demo Sandbox: Test email simulated to " + testAddr + " via " + testChan.toUpperCase() + "." };
            renderSettingsView(cachedSettings);
          } else {
            var emRes = await api("/api/dashboard/email/test-connection", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ to: testAddr, provider: testChan })
            });
            settingsChannelTests[testChan] = {
              ok: Boolean(emRes.ok),
              message: emRes.ok ? ("Sent test email to " + emRes.to + " via " + testChan.toUpperCase() + ".") : undefined,
              error: emRes.error
            };
            renderSettingsView(cachedSettings);
          }
        } else {
          if (IS_DEMO) {
            settingsChannelTests[testChan] = { ok: true, platform: testChan, account: "Demo Sandbox Connected" };
            renderSettingsView(cachedSettings);
            setStatus("Verified " + testChan + " in Demo Sandbox.");
          } else {
            var chRes = await api("/api/dashboard/social/test-connection", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ platform: testChan })
            });
            settingsChannelTests[testChan] = chRes;
            renderSettingsView(cachedSettings);
            setStatus(chRes.ok ? ("Connected " + testChan + " as " + chRes.account) : (chRes.error || "Connection test failed"), !chRes.ok);
          }
        }
        return;
      }
      var chanDiscOpen = e.target.closest("[data-chan-disconnect-open]");
      if (chanDiscOpen && activeTab === "settings") {
        var cardEl = chanDiscOpen.closest("[data-pl-channel-card]");
        var cBox = cardEl && cardEl.querySelector("[data-chan-confirm]");
        if (cBox) cBox.hidden = false;
        return;
      }
      var chanDiscCancel = e.target.closest("[data-chan-disconnect-cancel]");
      if (chanDiscCancel && activeTab === "settings") {
        var cardCancel = chanDiscCancel.closest("[data-pl-channel-card]");
        var cBoxCancel = cardCancel && cardCancel.querySelector("[data-chan-confirm]");
        if (cBoxCancel) cBoxCancel.hidden = true;
        return;
      }
      var chanDiscConfirm = e.target.closest("[data-chan-disconnect-confirm]");
      if (chanDiscConfirm && activeTab === "settings") {
        var discChan = chanDiscConfirm.getAttribute("data-chan-disconnect-confirm");
        var clearKeys = window.PlotLintSocialStudio.getChannelClearKeys(discChan);
        if (IS_DEMO) {
          clearKeys.forEach(function (k) {
            demoSettingsOverlay.cleared[k] = true;
            delete demoSettingsOverlay.values[k];
          });
          delete settingsChannelTests[discChan];
          renderSettingsView(cachedSettings);
          setStatus("Disconnected " + discChan + " in Demo Sandbox.");
        } else {
          await api("/api/dashboard/settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ clear: clearKeys })
          });
          delete settingsChannelTests[discChan];
          var refreshed = await api("/api/dashboard/settings");
          renderSettingsView(refreshed);
          setStatus("Cleared saved credentials for " + discChan + ".");
        }
        return;
      }
      if (e.target && e.target.id === "sub-filter-clear") {
        subscriberTagFilter = "";
        await loadTab("subscribers");
        return;
      }
      var tagFilterBtn = e.target.closest("button[data-filter-tag]");
      if (tagFilterBtn) {
        var clickedTag = tagFilterBtn.getAttribute("data-filter-tag") || "";
        subscriberTagFilter = subscriberTagFilter === clickedTag ? "" : clickedTag;
        await loadTab("subscribers");
      }
    } catch (err) {
      if (err.message !== "Unauthorized") setStatus(err.message, true);
    }
  });

  dashView.addEventListener("submit", async function (e) {
    e.preventDefault();
    try {
      if (e.target && e.target.classList && e.target.classList.contains("book-edit-form")) {
        var bid = e.target.getAttribute("data-book-id");
        var fdB = new FormData(e.target);
        var slObj = {};
        try {
          var extraRaw = String(fdB.get("extra_store_links") || "{}");
          var extraObj = JSON.parse(extraRaw);
          if (extraObj && typeof extraObj === "object" && !Array.isArray(extraObj)) {
            Object.keys(extraObj).forEach(function (ek) {
              if (typeof extraObj[ek] === "string" && extraObj[ek].trim()) slObj[ek] = extraObj[ek].trim();
            });
          }
        } catch (je) {}
        STANDARD_RETAILERS.forEach(function (r) {
          var u = String(fdB.get(r.field) || "").trim();
          if (u) slObj[r.key] = u;
        });
        var priceVal = String(fdB.get("meta_price") || "").trim();
        var formatsVal = String(fdB.get("meta_formats") || "").trim();
        if (priceVal) slObj.price = priceVal;
        if (formatsVal) slObj.formats = formatsVal;
        var bookPayload = {
          status: String(fdB.get("status") || "published"),
          blurb: String(fdB.get("blurb") || "").trim(),
          store_links: slObj
        };
        if (priceVal) bookPayload.price = priceVal;
        if (formatsVal) bookPayload.formats = formatsVal;
        await api("/api/dashboard/books/" + encodeURIComponent(bid), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(bookPayload)
        });
        await loadTab("books");
        setStatus("Book metadata saved.");
      } else if (e.target && e.target.id === "post-form") {
        var fd = new FormData(e.target);
        var idVal = String(fd.get("id") || "").trim();
        var payload = {
          title: String(fd.get("title") || "").trim(),
          category: String(fd.get("category") || "").trim() || null,
          dek: String(fd.get("dek") || "").trim() || null,
          body_md: String(fd.get("body_md") || ""),
          publish_at: localDatetimeToIso(fd.get("publish_at")),
          status: String(fd.get("status") || "published"),
          featured: Boolean(fd.get("featured"))
        };
        if (idVal) payload.id = idVal;
        await api("/api/dashboard/posts", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload)
        });
        await loadTab("posts");
        setStatus("Post saved.");
      } else if (e.target && e.target.id === "newsletter-form") {
        var fdN = new FormData(e.target);
        var payloadN = {
          subject: String(fdN.get("subject") || "").trim(),
          preheader: String(fdN.get("preheader") || "").trim() || null,
          target_tag: String(fdN.get("target_tag") || "").trim() || null,
          body_md: String(fdN.get("body_md") || ""),
          send_at: localDatetimeToIso(fdN.get("send_at")),
          status: String(fdN.get("status") || "queued")
        };
        var nId = String(fdN.get("id") || "").trim();
        if (nId) payloadN.id = nId;
        await api("/api/dashboard/newsletters", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payloadN)
        });
        await loadTab("newsletters");
        setStatus("Newsletter saved.");
      } else if (e.target && e.target.id === "automation-form") {
        var aErrEl = document.getElementById("automation-form-error");
        if (aErrEl) aErrEl.textContent = "";
        var fdAu = new FormData(e.target);
        var autoNameVal = String(fdAu.get("name") || "").trim();
        var autoIdRaw = String(fdAu.get("automation") || "").trim() || slugifyText(autoNameVal) || "welcome-series";
        var presetSel = document.getElementById("auto-trigger-preset");
        var resolvedTag = (presetSel && presetSel.value !== "custom") ? presetSel.value : (String(fdAu.get("trigger_tag") || "").trim() || "*");
        var payloadAu = {
          automation: autoIdRaw,
          name: autoNameVal || autoIdRaw,
          trigger_tag: resolvedTag,
          status: String(fdAu.get("status") || "active"),
          step_order: Number(fdAu.get("step_order") || 1),
          delay_days: Number(fdAu.get("delay_days") || 0),
          subject: String(fdAu.get("subject") || "").trim(),
          preheader: String(fdAu.get("preheader") || "").trim() || null,
          body_md: String(fdAu.get("body_md") || "")
        };
        if (IS_DEMO) {
          var spResDemo = await api("/api/dashboard/spoiler-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ text: [payloadAu.subject, payloadAu.preheader, payloadAu.body_md].join("\\n") })
          });
          if (spResDemo.blocked) {
            var spErrMsg = "Blocked by Spoiler Guard: " + (spResDemo.hits || []).map(function (h) { return h.term; }).join(", ");
            if (aErrEl) aErrEl.textContent = spErrMsg;
            setStatus(spErrMsg, true);
            return;
          }
          var baseCopy = demoAutomationsOverlay.length ? demoAutomationsOverlay : JSON.parse(JSON.stringify(cachedAutomations || []));
          var existingSeq = baseCopy.find(function (s) { return s.id === payloadAu.automation; });
          if (!existingSeq) {
            existingSeq = { id: payloadAu.automation, name: payloadAu.name, trigger_tag: payloadAu.trigger_tag, status: payloadAu.status, enrolled_count: 0, active_count: 0, completed_count: 0, steps: [] };
            baseCopy.unshift(existingSeq);
          } else {
            existingSeq.name = payloadAu.name;
            existingSeq.trigger_tag = payloadAu.trigger_tag;
            existingSeq.status = payloadAu.status;
          }
          existingSeq.steps = existingSeq.steps || [];
          var existingStepIdx = existingSeq.steps.findIndex(function (st) { return Number(st.step_order) === payloadAu.step_order; });
          var demoStepObj = { step_order: payloadAu.step_order, delay_days: payloadAu.delay_days, subject: payloadAu.subject, preheader: payloadAu.preheader, body_text: payloadAu.body_md };
          if (existingStepIdx >= 0) existingSeq.steps[existingStepIdx] = demoStepObj;
          else existingSeq.steps.push(demoStepObj);
          demoAutomationsOverlay = baseCopy;
          await loadTab("automations");
          setStatus("Automation step saved in Demo Sandbox.");
        } else {
          try {
            await api("/api/dashboard/automations", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(payloadAu)
            });
            await loadTab("automations");
            setStatus("Automation step saved.");
          } catch (auErr) {
            if (aErrEl) aErrEl.textContent = auErr.message;
            else setStatus(auErr.message, true);
          }
        }
      } else if (e.target && e.target.id === "subscriber-filter-form") {
        var fdSf = new FormData(e.target);
        subscriberTagFilter = String(fdSf.get("tag") || "").trim();
        await loadTab("subscribers");
      } else if (e.target && e.target.classList && e.target.classList.contains("sub-tags-form")) {
        var subId = e.target.getAttribute("data-sub-id");
        var fdStg = new FormData(e.target);
        var tagsList = String(fdStg.get("tags") || "").split(",").map(function (t) { return t.trim(); }).filter(Boolean);
        await api("/api/dashboard/subscribers/" + encodeURIComponent(subId), {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ tags: tagsList })
        });
        await loadTab("subscribers");
        setStatus("Subscriber tags updated.");
      } else if (e.target && e.target.id === "social-form") {
        var errEl = document.getElementById("social-form-error");
        if (errEl) errEl.textContent = "";
        var fdS = new FormData(e.target);
        try {
          await api("/api/dashboard/social", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              platform: fdS.get("platform"),
              body: fdS.get("body"),
              link_url: String(fdS.get("link_url") || "").trim() || null,
              media_url: String(fdS.get("media_url") || "").trim() || null,
              post_at: String(fdS.get("post_at") || "").trim() || utcNowIso()
            })
          });
          await loadTab("social");
          setStatus("Social post queued.");
        } catch (sErr) {
          if (errEl) errEl.textContent = sErr.message;
          else setStatus(sErr.message, true);
        }
      } else if (e.target && e.target.id === "ann-form") {
        var fdA = new FormData(e.target);
        await api("/api/dashboard/announcements", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            eyebrow: String(fdA.get("eyebrow") || "").trim() || null,
            title: String(fdA.get("title") || "").trim(),
            body: String(fdA.get("body") || "").trim() || null,
            cta_label: String(fdA.get("cta_label") || "").trim() || null,
            cta_url: String(fdA.get("cta_url") || "").trim() || null,
            priority: Number(fdA.get("priority") || 10),
            is_active: Boolean(fdA.get("is_active"))
          })
        });
        await loadTab("announcements");
        setStatus("Announcement saved.");
      } else if (e.target && e.target.id === "media-form") {
        var fileInput = document.getElementById("media-file");
        var file = fileInput && fileInput.files && fileInput.files[0];
        if (!file) return;
        var buf = await file.arrayBuffer();
        var bytes = new Uint8Array(buf);
        var bin = "";
        for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
        var resM = await api("/api/dashboard/media", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            key: document.getElementById("media-key").value.trim(),
            content_type: document.getElementById("media-ct").value.trim() || file.type || "application/octet-stream",
            data_base64: btoa(bin)
          })
        });
        await loadTab("media");
        var mr = document.getElementById("media-result");
        if (mr) mr.textContent = "Uploaded: " + resM.url;
        setStatus("Media uploaded: " + resM.url);
      } else if (e.target && e.target.id === "settings-email-identity-form") {
        var fdId = new FormData(e.target);
        var valsId = {};
        fdId.forEach(function (v, k) { if (String(v).trim()) valsId[k] = String(v).trim(); });
        if (IS_DEMO) {
          Object.assign(demoSettingsOverlay.values, valsId);
          renderSettingsView(cachedSettings);
          setStatus("Sender defaults updated in Demo Sandbox.");
        } else {
          await api("/api/dashboard/settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ values: valsId })
          });
          var refreshedId = await api("/api/dashboard/settings");
          renderSettingsView(refreshedId);
          setStatus("Sender defaults saved.");
        }
      } else if (e.target && e.target.matches && e.target.matches("[data-channel-form]")) {
        var chIdForm = e.target.getAttribute("data-channel-form");
        var fdCh = new FormData(e.target);
        var valsCh = {};
        fdCh.forEach(function (v, k) { if (String(v).trim()) valsCh[k] = String(v).trim(); });
        if (!Object.keys(valsCh).length) {
          setStatus("Enter at least one credential value to save.", true);
          return;
        }
        if (IS_DEMO) {
          Object.keys(valsCh).forEach(function (k) {
            delete demoSettingsOverlay.cleared[k];
            demoSettingsOverlay.values[k] = valsCh[k];
          });
          settingsChannelTests[chIdForm] = { ok: true, platform: chIdForm, account: "Demo Sandbox Saved" };
          renderSettingsView(cachedSettings);
          setStatus("Credentials saved for " + chIdForm + " in Demo Sandbox.");
        } else {
          await api("/api/dashboard/settings", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ values: valsCh })
          });
          var refreshedCh = await api("/api/dashboard/settings");
          renderSettingsView(refreshedCh);
          setStatus("Encrypted and saved credentials for " + chIdForm + ".");
        }
      } else if (e.target && e.target.id === "settings-form") {
        var fdSt = new FormData(e.target);
        var values = {};
        fdSt.forEach(function (v, k) { if (String(v).trim()) values[k] = String(v).trim(); });
        await api("/api/dashboard/settings", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ values: values })
        });
        await loadTab("settings");
        setStatus("Settings saved.");
      }
    } catch (err) {
      if (err.message !== "Unauthorized") setStatus(err.message, true);
    }
  });

  window.addEventListener("hashchange", function () {
    if (root.getAttribute("data-authenticated") !== "true") return;
    var parsed = parseUrlHash();
    if (parsed && (parsed.tab !== activeTab || (parsed.tab === "settings" && parsed.sub !== activeSettingsSub))) {
      loadTab(parsed.tab, { sub: parsed.sub });
    }
  });

  if (root.getAttribute("data-authenticated") === "true") {
    var initHash = parseUrlHash();
    if (initHash) loadTab(initHash.tab, { sub: initHash.sub });
    else loadTab("overview");
    refreshSidebarBadges();
  }
})();
</script>`;

  return renderLayout({ config, title: "Dashboard", content, canonicalPath: "/dashboard", noindex: true, dashboardShell: true });
}
