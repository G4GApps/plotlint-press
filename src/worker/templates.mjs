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

function renderReaderMagnetCard(config, { idPrefix = "page", leadBook = null } = {}) {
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

  return `<section class="card magnet-card section" aria-labelledby="${escapeHtml(idPrefix)}-magnet-heading">
  <div class="kicker">Free Subscriber Bonus &middot; Email-Gated EPUB</div>
  <h2 id="${escapeHtml(idPrefix)}-magnet-heading">${escapeHtml(magnet.title)}</h2>
  <p>${escapeHtml(desc)}</p>
  <form id="${escapeHtml(idPrefix)}-magnet-form" class="subscribe-form magnet-subscribe-form" method="post" action="/api/subscribe">
    <label class="sr-only" for="${escapeHtml(idPrefix)}-magnet-email">Email address for ${escapeHtml(magnet.title)}</label>
    <input id="${escapeHtml(idPrefix)}-magnet-email" type="email" name="email" autocomplete="email" placeholder="you@example.com" required>
    <input type="hidden" name="tag" value="${escapeHtml(tagVal)}">
    <div class="hp-field" aria-hidden="true">
      <label>Company <input type="text" name="company" tabindex="-1" autocomplete="off"></label>
    </div>
    ${turnstileSiteKey ? `<div class="cf-turnstile" data-sitekey="${escapeHtml(turnstileSiteKey)}" style="flex-basis:100%;"></div>` : ""}
    <button class="btn" type="submit">${escapeHtml(ctaLabel)}</button>
  </form>
  <p id="${escapeHtml(idPrefix)}-magnet-msg" class="muted" data-subscribe-msg role="status" aria-live="polite" style="margin-bottom:0.4rem;"></p>
  <p class="muted" style="margin:0.35rem 0 0;">Prefer to preview in your browser first? <a href="${escapeHtml(excerptHref)}">${escapeHtml(excerptLabel)} &rarr;</a> (public excerpt, no email required).</p>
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
}) {
  const siteTitle = config?.site_title || config?.author?.name || "PlotLint Press";
  const authorName = config?.author?.name || siteTitle;
  const newsletterName = config?.newsletter_name || `${authorName} Dispatches`;
  const tagline = config?.tagline || config?.author?.tagline || "";
  const subscribeBlurb =
    config?.subscribe_blurb || "New release alerts and behind-the-scenes letters — zero spoilers, ever.";
  const theme = resolveTheme(config);
  const accent = resolveAccessibleAccent(config?.accent_color, theme);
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
    .map(
      (a) => `<div class="announcement-banner" role="region" aria-label="Announcement">
  <div class="container announcement-inner">
    <div class="announcement-copy">
      ${a.eyebrow ? `<span class="eyebrow">${escapeHtml(a.eyebrow)}</span>` : ""}
      <strong>${escapeHtml(a.title)}</strong>
      ${a.body ? `<span class="announcement-body">${escapeHtml(a.body)}</span>` : ""}
    </div>
    ${
      a.cta_label && a.cta_url
        ? `<a class="btn btn-sm" href="${escapeHtml(a.cta_url)}">${escapeHtml(a.cta_label)}</a>`
        : ""
    }
  </div>
</div>`,
    )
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
  <meta name="theme-color" content="#faf7f2">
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
      font-size: 0.9rem;
      padding: 0.65rem 0;
    }
    .announcement-banner .btn {
      background: var(--paper);
      color: var(--ink);
      border-color: var(--paper);
    }
    .announcement-inner {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
    }
    .announcement-copy { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; }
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
  </style>
</head>
<body class="theme-${escapeHtml(theme)}">
  <a class="skip-link" href="#main-content">Skip to main content</a>
  ${demoBarHtml}
  ${bannerHtml}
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
  </header>
  <main id="main-content" tabindex="-1" class="container">
    ${content}
  </main>
  <footer class="site-footer">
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
</body>
</html>`;
}

export function renderHomePage({ config, books = [], latestPosts = [], announcements = [] }) {
  const authorName = config?.author?.name || config?.site_title || "Author";
  const tagline = config?.tagline || config?.author?.tagline || "";
  const bio = config?.author?.bio || "";
  const authorPhoto = config?.author?.photo || config?.author_photo || "";
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");

  const booksHtml = books.length
    ? `<div class="grid">${books
        .slice(0, 6)
        .map((b) => {
          const stats = [];
          if (b.word_count > 0) stats.push(`${b.word_count.toLocaleString("en-US")} words`);
          if (b.chapter_count > 0) stats.push(`${b.chapter_count} ch`);
          return `<article class="card">
  ${b.cover_path ? `<img class="cover-img" src="${escapeHtml(mediaSrc(b.cover_path))}" alt="${escapeHtml(b.title)} cover">` : ""}
  <div class="muted">${escapeHtml(b.series_title || b.series_slug)} &middot; Book ${escapeHtml(b.number)} <span class="badge">${escapeHtml(formatBookStatus(b.status))}</span></div>
  <h3><a href="/books/${escapeHtml(b.book_id)}">${escapeHtml(b.title)}</a></h3>
  ${b.blurb ? `<p>${escapeHtml(b.blurb)}</p>` : ""}
  ${stats.length ? `<p class="muted" style="margin-bottom:0;">${escapeHtml(stats.join(" · "))}</p>` : ""}
</article>`;
        })
        .join("\n")}</div>`
    : `<p class="muted">No books cataloged yet.</p>`;

  const postsHtml = latestPosts.length
    ? `<div class="grid">${latestPosts
        .map(
          (p) => `<article class="card">
  <div class="muted">${escapeHtml(formatDate(p.publish_at))}${p.category ? ` &middot; ${escapeHtml(p.category)}` : ""}</div>
  <h3><a href="/blog/${escapeHtml(p.id)}">${escapeHtml(p.title)}</a></h3>
  ${p.dek ? `<p>${escapeHtml(p.dek)}</p>` : p.excerpt ? `<p>${escapeHtml(p.excerpt)}</p>` : ""}
</article>`,
        )
        .join("\n")}</div>`
    : `<p class="muted">No published dispatches yet.</p>`;

  const leadBook = books[0];
  const leadArtifacts = safeJsonParse(leadBook?.artifacts, {});
  const authorBannerHtml = `<section class="author-hero"${leadBook && leadBook.cover_path ? ' style="padding-bottom:1.5rem;margin-bottom:2rem;"' : ""}>
  ${authorPhoto ? `<img class="author-photo" src="${escapeHtml(mediaSrc(authorPhoto))}" alt="${escapeHtml(authorName)}">` : ""}
  <div>
    <h1>${escapeHtml(authorName)}</h1>
    ${tagline ? `<p class="lead">${escapeHtml(tagline)}</p>` : ""}
    ${bio ? `<p>${escapeHtml(bio)}</p>` : ""}
    <p style="margin-top:0.25rem;margin-bottom:0;"><a href="/about" style="display:inline-flex;align-items:center;min-height:44px;">About ${escapeHtml(authorName)} &amp; Series Guide &rarr;</a></p>
    ${
      leadBook && leadBook.cover_path
        ? ""
        : `<div class="hero-actions"><a class="btn" href="/books">Explore the Books</a> <a class="btn btn-outline" href="/blog">Read the Blog</a></div>`
    }
  </div>
</section>`;

  const featuredBookHtml = leadBook && leadBook.cover_path
    ? `<section class="hero-showcase">
  <a class="hero-cover-link" href="/books/${escapeHtml(leadBook.book_id)}" aria-label="View details for ${escapeHtml(leadBook.title)}">
    <img src="${escapeHtml(mediaSrc(leadBook.cover_path))}" alt="">
  </a>
  <div>
    <div class="kicker">${escapeHtml(leadBook.series_title || leadBook.series_slug)} &middot; Book ${escapeHtml(leadBook.number)}</div>
    <h2 style="font-size:clamp(1.75rem,3vw,2.45rem);margin-bottom:0.65rem;">${escapeHtml(leadBook.title)}</h2>
    ${leadBook.blurb ? `<p class="lead">${escapeHtml(leadBook.blurb)}</p>` : ""}
    <div class="hero-actions">
      <a class="btn" href="/books/${escapeHtml(leadBook.book_id)}#chapter-preview">Read Chapter 1 Excerpt</a>
      <a class="btn btn-outline" href="/books">Browse Series (${books.length})</a>
      ${
        leadArtifacts.epub_path
          ? `<a class="btn btn-outline" href="${escapeHtml(mediaSrc(leadArtifacts.epub_path))}" download>Free EPUB Sample</a>`
          : ""
      }
    </div>
    <div><span class="safe-pill">Spoiler-Safe Canon &middot; Zero future book leaks</span></div>
  </div>
</section>`
    : "";

  const magnetCardHtml = renderReaderMagnetCard(config, { idPrefix: "home", leadBook });

  const content = `${authorBannerHtml}
${featuredBookHtml}
${magnetCardHtml}
<section class="section">
  <h2>Books</h2>
  ${booksHtml}
</section>
<section class="section">
  <h2>Latest Field Notes</h2>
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
  <div class="grid">
    ${group.items
      .map((b) => {
        const stats = [];
        if (b.word_count > 0) stats.push(`${b.word_count.toLocaleString("en-US")} words`);
        if (b.chapter_count > 0) stats.push(`${b.chapter_count} chapters`);
        return `<article class="card">
      ${b.cover_path ? `<img class="cover-img" src="${escapeHtml(mediaSrc(b.cover_path))}" alt="${escapeHtml(b.title)} cover">` : ""}
      <div class="muted">Book ${escapeHtml(b.number)} <span class="badge">${escapeHtml(formatBookStatus(b.status))}</span></div>
      <h3><a href="/books/${escapeHtml(b.book_id)}">${escapeHtml(b.title)}</a></h3>
      ${b.subtitle ? `<p class="muted">${escapeHtml(b.subtitle)}</p>` : ""}
      ${b.blurb ? `<p>${escapeHtml(b.blurb)}</p>` : ""}
      ${stats.length ? `<p class="muted">${escapeHtml(stats.join(" · "))}</p>` : ""}
      <p style="margin-bottom:0;"><a href="/books/${escapeHtml(b.book_id)}">Read Details &amp; Excerpt &rarr;</a></p>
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
  const linkEntries = Object.entries(storeLinks || {}).filter(
    ([key, url]) =>
      key !== "price" &&
      key !== "formats" &&
      !key.startsWith("_") &&
      typeof url === "string" &&
      /^(https?:\/\/|\/)/i.test(url.trim()),
  );
  const baseUrl = String(config?.site_url || "").replace(/\/+$/, "");
  const authorName = config?.author?.name || config?.site_title || "Author";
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

  const retailerButtons = [];
  if (linkEntries.length > 0) {
    for (const [label, rawUrl] of linkEntries) {
      const url = rawUrl.trim();
      const displayLabel = formatRetailerLabel(label);
      const isExternal = /^https?:\/\//i.test(url) && !url.includes("demo.plotlint.com");
      retailerButtons.push(
        `<a class="btn" href="${escapeHtml(url)}"${isExternal ? ' rel="noopener noreferrer"' : ""}>${escapeHtml(displayLabel)}</a>`,
      );
    }
  } else if (config?.demo_mode && book.status === "published") {
    const encodedId = encodeURIComponent(book.book_id);
    const demoRetailers = [
      ["kindle", "Kindle (Preview)"],
      ["apple-books", "Apple Books (Preview)"],
      ["kobo", "Kobo (Preview)"],
      ["bookshop", "Bookshop.org (Preview)"],
      ["direct", "Direct Store (Preview)"],
    ];
    for (const [slug, label] of demoRetailers) {
      retailerButtons.push(
        `<a class="btn btn-outline" href="/demo-store/${encodedId}/${slug}">${escapeHtml(label)}</a>`,
      );
    }
  }

  const actionButtons = [...retailerButtons];
  if (sampleParagraphs.length && !linkEntries.some(([, u]) => String(u).includes("#chapter-preview"))) {
    actionButtons.push(
      `<a class="btn${retailerButtons.length ? " btn-outline" : ""}" href="#chapter-preview">Read Chapter 1 Excerpt</a>`,
    );
  }
  if (artifacts.epub_path) {
    actionButtons.push(
      `<a class="btn btn-outline" href="${escapeHtml(mediaSrc(artifacts.epub_path))}" download>Download Sample (.epub)</a>`,
    );
  }
  if (artifacts.txt_path) {
    actionButtons.push(
      `<a class="btn btn-outline" href="${escapeHtml(mediaSrc(artifacts.txt_path))}" download>Download Sample (.txt)</a>`,
    );
  }

  const coverHtml = book.cover_path
    ? `<div><img class="cover-img" src="${escapeHtml(mediaSrc(book.cover_path))}" alt="${escapeHtml(book.title)} cover"></div>`
    : "";

  const infoHtml = `<div>
  <div class="muted"><a href="/books"><span aria-hidden="true">&larr;</span> All Books</a> &middot; ${escapeHtml(book.series_title || book.series_slug)} #${escapeHtml(book.number)} <span class="badge">${escapeHtml(formatBookStatus(book.status))}</span></div>
  <h1 style="margin-top:0.5rem;">${escapeHtml(book.title)}</h1>
  ${book.subtitle ? `<p class="lead">${escapeHtml(book.subtitle)}</p>` : ""}
  ${book.blurb ? `<p>${escapeHtml(book.blurb)}</p>` : ""}
  ${statsParts.length ? `<p class="muted">${escapeHtml(statsParts.join(" · "))}</p>` : ""}
  ${
    actionButtons.length
      ? `<div class="retailer-actions">${actionButtons.join("\n")}</div>`
      : ""
  }
</div>`;

  const excerptSection = sampleParagraphs.length
    ? `<section id="chapter-preview" class="card section prose" style="max-width:none;">
  <div class="kicker">Free Preview &middot; Spoiler-Safe</div>
  <h2>${escapeHtml(artifacts.sample_title || "Chapter 1 Excerpt")}</h2>
  ${sampleParagraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n  ")}
  <p style="margin-top:1.25rem;"><a class="btn btn-outline" href="#footer-subscribe-form">Follow ${escapeHtml(authorName)} for New Chapters &amp; Releases</a></p>
</section>`
    : "";

  const readingOrderSection =
    seriesBooks.length > 1
      ? `<section class="section">
  <h2>${escapeHtml(book.series_title || book.series_slug)} Reading Order</h2>
  <div class="grid">
    ${seriesBooks
      .map((sb) => {
        const current = sb.book_id === book.book_id;
        return `<article class="card">
      <div class="muted">Book ${escapeHtml(sb.number)} <span class="badge">${escapeHtml(formatBookStatus(sb.status))}</span></div>
      <h3><a href="/books/${escapeHtml(sb.book_id)}"${current ? ' aria-current="page"' : ""}>${escapeHtml(sb.title)}</a></h3>
      <p class="muted" style="margin-bottom:0;">${current ? "Currently viewing" : `<a href="/books/${escapeHtml(sb.book_id)}">View Book &rarr;</a>`}</p>
    </article>`;
      })
      .join("\n")}
  </div>
</section>`
      : "";

  const content = `<article class="card">
  ${book.cover_path ? `<div class="book-detail-grid">${coverHtml}${infoHtml}</div>` : infoHtml}
</article>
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
  <div class="grid">
    ${books
      .map(
        (b) => `<article class="card">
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
    <a class="btn" href="#footer-subscribe-form">Subscribe Free Below</a>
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
  <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:1rem;">
    <div>
      <h1>Admin Dashboard</h1>
      <p class="muted">${escapeHtml(siteTitle)} operations console${isDemo ? " (read-only demo)" : ""}</p>
    </div>
    <button id="logout-btn" class="btn btn-outline" type="button" style="${authenticated && !isDemo ? "" : "display:none;"}">Log out</button>
  </div>

  ${
    isDemo
      ? `<div class="card" style="margin:1rem 0 0;border-left:4px solid var(--accent);">
    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.75rem;">
      <div>
        <strong>Interactive Read-Only Admin Tour</strong>
        <p class="muted" style="margin:0.25rem 0 0;">All 11 tabs below are unlocked with live data from ${escapeHtml(siteTitle)}. Try <strong>Run Scheduler Dry-Run</strong> or test the <strong>Spoiler Guard Sandbox</strong> against active embargoed book rules. Database writes and real sends remain disabled.</p>
      </div>
      <a class="btn btn-sm" href="https://plotlint.com/pricing">Launch Your Author Site &rarr;</a>
    </div>
  </div>`
      : ""
  }

  <section id="login-panel" class="card" style="max-width:440px;margin:1.5rem 0;${authenticated ? "display:none;" : ""}">
    <h2>Sign in</h2>
    <form id="login-form">
      <label for="admin-password" class="muted">Admin Password</label>
      <input id="admin-password" type="password" name="password" autocomplete="current-password" required style="width:100%;padding:0.55rem;margin:0.4rem 0 0.85rem;">
      <button class="btn" type="submit">Sign in</button>
      <p id="login-error" class="muted" role="alert" style="color:var(--danger);"></p>
    </form>
  </section>

  <section id="app-panel" style="${authenticated ? "" : "display:none;"}">
    <div id="dash-tabs" role="tablist" aria-label="Dashboard sections" style="display:flex;flex-wrap:wrap;gap:0.5rem;margin:1.25rem 0;">
      <button id="dash-tab-overview" class="btn btn-sm" data-tab="overview" role="tab" aria-selected="true" aria-controls="dash-view" type="button">Overview</button>
      <button id="dash-tab-books" class="btn btn-sm btn-outline" data-tab="books" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Books</button>
      <button id="dash-tab-posts" class="btn btn-sm btn-outline" data-tab="posts" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Posts</button>
      <button id="dash-tab-newsletters" class="btn btn-sm btn-outline" data-tab="newsletters" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Newsletters</button>
      <button id="dash-tab-automations" class="btn btn-sm btn-outline" data-tab="automations" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Automations</button>
      <button id="dash-tab-social" class="btn btn-sm btn-outline" data-tab="social" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Social Studio</button>
      <button id="dash-tab-replies" class="btn btn-sm btn-outline" data-tab="replies" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Replies</button>
      <button id="dash-tab-subscribers" class="btn btn-sm btn-outline" data-tab="subscribers" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Subscribers</button>
      <button id="dash-tab-announcements" class="btn btn-sm btn-outline" data-tab="announcements" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Announcements</button>
      <button id="dash-tab-media" class="btn btn-sm btn-outline" data-tab="media" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Media</button>
      <button id="dash-tab-settings" class="btn btn-sm btn-outline" data-tab="settings" role="tab" aria-selected="false" aria-controls="dash-view" type="button">Settings</button>
    </div>
    <div id="dash-status" class="muted" role="status" aria-live="polite" style="margin-bottom:0.75rem;"></div>
    <div id="dash-view" class="card" role="tabpanel" aria-labelledby="dash-tab-overview">Loading...</div>
  </section>
</div>
<script src="/api/dashboard/social-studio.js"></script>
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
  var activeTab = "overview";
  var cachedPosts = [];
  var cachedSpoilerRules = [];
  var cachedAutomations = [];
  var subscriberTagFilter = "";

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

  async function loadTab(tab) {
    activeTab = tab;
    setStatus("");
    document.querySelectorAll("#dash-tabs button").forEach(function (b) {
      var active = b.getAttribute("data-tab") === tab;
      b.classList.toggle("btn-outline", !active);
      b.setAttribute("aria-selected", active ? "true" : "false");
    });
    dashView.setAttribute("aria-labelledby", "dash-tab-" + tab);
    dashView.innerHTML = "<p class=\\"muted\\">Loading " + esc(tab) + "...</p>";
    try {
      if (tab === "overview") {
        var o = await api("/api/dashboard/overview");
        cachedSpoilerRules = Array.isArray(o.spoilerRules) ? o.spoilerRules : [];
        var ruleSummary = cachedSpoilerRules.length
          ? "Active embargoed rule sets: " + cachedSpoilerRules.map(function (r) { return esc(r.title) + " (" + esc(r.terms_count) + " terms)"; }).join(", ")
          : "No unpublished embargo rules currently active in D1 books_catalog.";
        var leakDisabled = cachedSpoilerRules.length === 0 ? " disabled" : "";
        dashView.innerHTML = "<h2>Overview</h2><div class=\\"grid\\">" +
          "<div class=\\"card\\"><strong>Catalog</strong><p>" + esc(o.booksCount || 0) + " book(s) synced</p></div>" +
          "<div class=\\"card\\"><strong>Subscribers</strong><p>" + esc(o.subscribers.active) + " active / " + esc(o.subscribers.pending) + " pending</p></div>" +
          "<div class=\\"card\\"><strong>Newsletters</strong><p>" + esc(o.newsletters.queued) + " queued / " + esc(o.newsletters.sent) + " sent</p></div>" +
          "<div class=\\"card\\"><strong>Social Studio</strong><p>" + esc(o.social.queued) + " queued / " + esc(o.social.draft || 0) + " draft / " + esc(o.social.posted) + " posted / " + esc(o.social.failed) + " failed</p></div>" +
          "<div class=\\"card\\"><strong>Email &amp; Link Engagement</strong><p>" + esc(o.engagement ? o.engagement.opens : 0) + " opens / " + esc(o.engagement ? (o.engagement.clicks || o.engagement.linkClicks || 0) : 0) + " tracked clicks</p></div>" +
          "<div class=\\"card\\"><strong>Open Replies</strong><p>" + esc(o.replies.open) + " awaiting review</p></div>" +
          "</div>" +
          "<div style=\\"margin-top:1.25rem;\\">" +
          "<button id=\\"dry-run-btn\\" class=\\"btn\\" type=\\"button\\">Run Scheduler Dry-Run</button>" +
          "<div id=\\"dry-run-out\\" style=\\"margin-top:0.75rem;\\"></div>" +
          "</div>" +
          "<div class=\\"card\\" style=\\"margin-top:1.25rem;\\">" +
          "<h3>Live Spoiler Guard Sandbox</h3>" +
          "<p class=\\"muted\\">Test any draft promo against active unpublished &amp; embargoed book rules (D1 <code>books_catalog.spoiler_guard</code>) before it leaves the queue. " + ruleSummary + "</p>" +
          "<label class=\\"muted\\" for=\\"spoiler-test-input\\">Draft social or newsletter text</label>" +
          "<textarea id=\\"spoiler-test-input\\" rows=\\"3\\" style=\\"padding:0.55rem;margin:0.4rem 0 0.75rem;\\">New updates from " + esc(SITE_TITLE) + " are coming soon — join our reader dispatches for spoiler-free release alerts!</textarea>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;\\">" +
          "<button id=\\"spoiler-check-btn\\" class=\\"btn btn-sm\\" type=\\"button\\">Check Text Against Spoiler Guard</button>" +
          "<button id=\\"spoiler-preset-clean\\" class=\\"btn btn-sm btn-outline\\" type=\\"button\\">Load Clean Promo</button>" +
          "<button id=\\"spoiler-preset-leak\\" class=\\"btn btn-sm btn-outline\\" type=\\"button\\"" + leakDisabled + ">Load Embargo Leak Test</button>" +
          "</div>" +
          "<div id=\\"spoiler-check-out\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.75rem;\\"></div>" +
          "</div>";
      } else if (tab === "books") {
        var bRes = await api("/api/dashboard/books");
        dashView.innerHTML = "<h2>Catalog &amp; Store Links</h2>" +
          ((bRes.items || []).map(function (b) {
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
            if (art.epub_path) artParts.push("EPUB: " + art.epub_path);
            if (art.txt_path) artParts.push("TXT: " + art.txt_path);
            if (Array.isArray(art.sample_excerpt) && art.sample_excerpt.length) artParts.push("Auto Excerpt: " + art.sample_excerpt.length + " paragraphs");
            var extraSl = extractExtraStoreLinks(sl);
            var retailerInputsHtml = STANDARD_RETAILERS.map(function (r) {
              var curVal = pickStoreLink(sl, r.aliases);
              return "<label class=\\"muted\\">" + esc(r.label) +
                " <input type=\\"url\\" name=\\"" + esc(r.field) + "\\" value=\\"" + esc(curVal) + "\\" placeholder=\\"" + esc(r.placeholder) + "\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>";
            }).join("");
            var metaPriceVal = sl.price || b.price || "";
            var metaFormatsVal = sl.formats || b.formats || "";
            return "<form class=\\"card book-edit-form\\" data-book-id=\\"" + esc(b.book_id) + "\\" style=\\"margin-bottom:0.85rem;\\">" +
              "<div style=\\"display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;align-items:center;\\">" +
              "<strong>" + esc(b.series_title || b.series_slug) + " #" + esc(b.number) + ": " + esc(b.title) + "</strong>" +
              "<span class=\\"badge\\">" + esc(b.status) + "</span>" +
              "</div>" +
              "<div class=\\"muted\\" style=\\"margin:0.3rem 0 0.6rem;\\">" + esc(b.word_count || 0) + " words &middot; " + esc(b.chapter_count || 0) + " chapters &middot; " + esc(b.scene_count || 0) + " scenes" + (artParts.length ? " &middot; " + esc(artParts.join(" | ")) : "") + "</div>" +
              (uniqTerms.length ? "<p class=\\"muted\\" style=\\"color:var(--danger);margin:0 0 0.6rem;\\">Spoiler Guard Terms: " + esc(uniqTerms.join(", ")) + "</p>" : "") +
              "<div style=\\"display:grid;gap:0.6rem;\\">" +
              "<label class=\\"muted\\">Blurb <textarea name=\\"blurb\\" rows=\\"2\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\">" + esc(b.blurb || "") + "</textarea></label>" +
              "<div class=\\"dash-grid-3\\">" +
              "<label class=\\"muted\\">Status <select name=\\"status\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\">" +
              ["published", "ready", "drafting", "planned"].map(function (st) { return "<option value=\\"" + st + "\\"" + (b.status === st ? " selected" : "") + ">" + st + "</option>"; }).join("") +
              "</select></label>" +
              "<label class=\\"muted\\">Price (optional) <input type=\\"text\\" name=\\"meta_price\\" value=\\"" + esc(metaPriceVal) + "\\" placeholder=\\"e.g. $4.99\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
              "<label class=\\"muted\\">Formats (optional) <input type=\\"text\\" name=\\"meta_formats\\" value=\\"" + esc(metaFormatsVal) + "\\" placeholder=\\"e.g. eBook, Paperback\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
              "</div>" +
              "<div class=\\"dash-grid-2\\">" + retailerInputsHtml + "</div>" +
              "<input type=\\"hidden\\" name=\\"extra_store_links\\" value=\\"" + esc(JSON.stringify(extraSl)) + "\\">" +
              "<div><button class=\\"btn btn-sm\\" type=\\"submit\\">Save Book Metadata</button> <a class=\\"btn btn-sm btn-outline\\" href=\\"/books/" + esc(b.book_id) + "\\">View Public Page</a></div>" +
              "</div></form>";
          }).join("") || "<p class=\\"muted\\">No books cataloged yet.</p>");
      } else if (tab === "posts") {
        var pRes = await api("/api/dashboard/posts");
        cachedPosts = pRes.items || [];
        dashView.innerHTML = "<h2>Blog Posts</h2>" +
          "<form id=\\"post-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h3>Compose / Edit Post</h3>" +
          "<div style=\\"display:grid;gap:0.6rem;\\">" +
          "<input name=\\"title\\" id=\\"post-title\\" aria-label=\\"Post title\\" placeholder=\\"Post title\\" required style=\\"padding:0.45rem;\\">" +
          "<div class=\\"dash-grid-2\\">" +
          "<input name=\\"id\\" id=\\"post-id\\" aria-label=\\"Post slug or ID\\" placeholder=\\"Slug / ID (auto if blank)\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"category\\" id=\\"post-category\\" aria-label=\\"Post category\\" placeholder=\\"Category (e.g. Craft)\\" style=\\"padding:0.45rem;\\">" +
          "</div>" +
          "<input name=\\"dek\\" id=\\"post-dek\\" aria-label=\\"Post dek or subtitle\\" placeholder=\\"Dek / subtitle\\" style=\\"padding:0.45rem;\\">" +
          "<textarea name=\\"body_md\\" id=\\"post-body-md\\" aria-label=\\"Post Markdown body\\" rows=\\"6\\" placeholder=\\"Markdown body...\\" style=\\"padding:0.45rem;\\"></textarea>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.6rem;align-items:center;\\">" +
          "<label class=\\"muted\\" for=\\"post-publish-at\\">publish_at (UTC) <input name=\\"publish_at\\" id=\\"post-publish-at\\" value=\\"" + esc(utcNowIso()) + "\\" style=\\"padding:0.4rem;\\"></label>" +
          "<button type=\\"button\\" id=\\"post-now-btn\\" class=\\"btn btn-sm btn-outline\\">Now (UTC)</button>" +
          "<select name=\\"status\\" id=\\"post-status\\" aria-label=\\"Post status\\" style=\\"padding:0.4rem;\\"><option value=\\"published\\">published</option><option value=\\"draft\\">draft</option></select>" +
          "<label class=\\"muted\\"><input type=\\"checkbox\\" name=\\"featured\\" id=\\"post-featured\\"> Featured</label>" +
          "</div>" +
          "<div><button class=\\"btn\\" type=\\"submit\\">Save Post</button> <button type=\\"button\\" id=\\"post-reset-btn\\" class=\\"btn btn-outline\\">Clear</button></div>" +
          "</div></form>" +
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
        dashView.innerHTML = "<h2>Newsletters</h2>" +
          "<form id=\\"newsletter-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h3>Compose / Schedule Newsletter</h3>" +
          "<div style=\\"display:grid;gap:0.6rem;\\">" +
          "<input name=\\"subject\\" aria-label=\\"Newsletter subject line\\" placeholder=\\"Subject line\\" required style=\\"padding:0.45rem;\\">" +
          "<div class=\\"dash-grid-3\\">" +
          "<input name=\\"id\\" aria-label=\\"Newsletter issue ID\\" placeholder=\\"Issue ID (optional)\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"preheader\\" aria-label=\\"Newsletter preheader\\" placeholder=\\"Preheader\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"target_tag\\" aria-label=\\"Target subscriber tag (optional)\\" placeholder=\\"Target Tag (blank = all active)\\" style=\\"padding:0.45rem;\\">" +
          "</div>" +
          "<textarea name=\\"body_md\\" aria-label=\\"Newsletter Markdown body\\" rows=\\"6\\" placeholder=\\"Markdown body ({{unsubscribe_url}} supported)...\\" style=\\"padding:0.45rem;\\"></textarea>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.6rem;align-items:center;\\">" +
          "<label class=\\"muted\\">send_at (UTC) <input name=\\"send_at\\" value=\\"" + esc(utcNowIso()) + "\\" style=\\"padding:0.4rem;\\"></label>" +
          "<select name=\\"status\\" aria-label=\\"Newsletter status\\" style=\\"padding:0.4rem;\\"><option value=\\"queued\\">queued</option><option value=\\"draft\\">draft</option></select>" +
          "<button class=\\"btn\\" type=\\"submit\\">Save Newsletter</button>" +
          "</div></div></form>" +
          ((n.items || []).map(function (it) {
            return "<div class=\\"card\\" style=\\"margin-bottom:0.75rem;\\">" +
              "<strong>" + esc(it.subject) + "</strong> <span class=\\"badge\\">" + esc(it.status) + "</span>" +
              " <span class=\\"badge\\">" + (it.target_tag ? "Tag: " + esc(it.target_tag) : "All active") + "</span>" +
              "<div class=\\"muted\\">" + esc(it.id) + " &middot; " + esc(it.send_at) + "</div>" +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.4rem;margin-top:0.5rem;align-items:center;\\">" +
              "<input type=\\"email\\" aria-label=\\"Test send email for " + esc(it.subject) + "\\" autocomplete=\\"email\\" data-test-email-for=\\"" + esc(it.id) + "\\" placeholder=\\"test@example.com\\" style=\\"padding:0.3rem 0.5rem;\\">" +
              "<button class=\\"btn btn-sm\\" data-test-send-id=\\"" + esc(it.id) + "\\" type=\\"button\\">Test Send</button>" +
              "</div></div>";
          }).join("") || "<p class=\\"muted\\">No newsletters.</p>");
      } else if (tab === "automations") {
        var au = await api("/api/dashboard/automations");
        cachedAutomations = au.items || [];
        dashView.innerHTML = "<h2>Automations &amp; Drip Sequences</h2>" +
          "<form id=\\"automation-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h3>Add / Update Drip Step</h3>" +
          "<div style=\\"display:grid;gap:0.6rem;\\">" +
          "<div class=\\"dash-grid-3\\">" +
          "<label class=\\"muted\\">Sequence ID <input id=\\"auto-id\\" name=\\"automation\\" placeholder=\\"e.g. welcome-series\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
          "<label class=\\"muted\\">Sequence Name <input id=\\"auto-name\\" name=\\"name\\" placeholder=\\"e.g. Welcome Reader Series\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
          "<label class=\\"muted\\">Trigger Tag <input id=\\"auto-trigger\\" name=\\"trigger_tag\\" placeholder=\\"reader-magnet or *\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
          "</div>" +
          "<div class=\\"dash-grid-3\\">" +
          "<label class=\\"muted\\">Status <select id=\\"auto-status\\" name=\\"status\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"><option value=\\"active\\">active</option><option value=\\"paused\\">paused</option><option value=\\"draft\\">draft</option></select></label>" +
          "<label class=\\"muted\\">Step Order <input id=\\"auto-step-order\\" name=\\"step_order\\" type=\\"number\\" min=\\"1\\" value=\\"1\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
          "<label class=\\"muted\\">Delay (Days) <input id=\\"auto-delay-days\\" name=\\"delay_days\\" type=\\"number\\" min=\\"0\\" value=\\"0\\" style=\\"padding:0.45rem;margin-top:0.2rem;\\"></label>" +
          "</div>" +
          "<input id=\\"auto-subject\\" name=\\"subject\\" aria-label=\\"Step email subject\\" placeholder=\\"Step email subject line\\" required style=\\"padding:0.45rem;\\">" +
          "<input id=\\"auto-preheader\\" name=\\"preheader\\" aria-label=\\"Step email preheader\\" placeholder=\\"Preheader (optional)\\" style=\\"padding:0.45rem;\\">" +
          "<textarea id=\\"auto-body-md\\" name=\\"body_md\\" aria-label=\\"Step email Markdown body\\" rows=\\"5\\" placeholder=\\"Step email Markdown body (checked against Spoiler Guard)...\\" style=\\"padding:0.45rem;\\"></textarea>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;\\">" +
          "<button class=\\"btn\\" type=\\"submit\\">Save Automation Step</button>" +
          "<button class=\\"btn btn-outline\\" type=\\"button\\" id=\\"auto-reset-btn\\">Clear</button>" +
          "</div>" +
          "<p id=\\"automation-form-error\\" class=\\"muted\\" role=\\"alert\\" style=\\"color:var(--danger);margin:0;\\"></p>" +
          "</div></form>" +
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
              "<div><strong>" + esc(seq.name || seq.id) + "</strong> <span class=\\"badge\\">" + esc(seq.status || "active") + "</span> <span class=\\"badge\\">Trigger: " + esc(seq.trigger_tag || "*") + "</span></div>" +
              "<div class=\\"tag-pills\\">" +
              "<span class=\\"safe-pill\\" style=\\"margin-top:0;\\">" + esc(seq.enrolled_count || 0) + " enrolled (" + esc(seq.active_count || 0) + " active &middot; " + esc(seq.completed_count || 0) + " completed)</span>" +
              "<button class=\\"btn btn-sm btn-outline\\" type=\\"button\\" data-add-step-auto=\\"" + esc(seq.id) + "\\">+ Add Step</button>" +
              "</div></div>" +
              (stepsHtml || "<p class=\\"muted\\" style=\\"margin-top:0.65rem;\\">No steps configured yet.</p>") +
              "</div>";
          }).join("") || "<p class=\\"muted\\">No automation sequences configured yet.</p>");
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
        dashView.innerHTML = "<h2>Subscribers</h2>" +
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
      } else if (tab === "announcements") {
        var an = await api("/api/dashboard/announcements");
        dashView.innerHTML = "<h2>Announcements</h2>" +
          "<form id=\\"ann-form\\" class=\\"card\\" style=\\"margin-bottom:1rem;\\">" +
          "<h3>New Announcement</h3>" +
          "<div style=\\"display:grid;gap:0.6rem;\\">" +
          "<div class=\\"dash-grid-ann-top\\">" +
          "<input name=\\"eyebrow\\" aria-label=\\"Announcement eyebrow\\" placeholder=\\"Eyebrow (e.g. New Release)\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"title\\" aria-label=\\"Announcement title\\" placeholder=\\"Title\\" required style=\\"padding:0.45rem;\\">" +
          "</div>" +
          "<input name=\\"body\\" aria-label=\\"Announcement message body\\" placeholder=\\"Short message body\\" style=\\"padding:0.45rem;\\">" +
          "<div class=\\"dash-grid-ann-cta\\">" +
          "<input name=\\"cta_label\\" aria-label=\\"Call to action label\\" placeholder=\\"CTA label\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"cta_url\\" aria-label=\\"Call to action URL\\" placeholder=\\"CTA URL\\" style=\\"padding:0.45rem;\\">" +
          "<input name=\\"priority\\" aria-label=\\"Announcement priority\\" type=\\"number\\" value=\\"10\\" style=\\"padding:0.45rem;\\">" +
          "</div>" +
          "<label class=\\"muted\\"><input type=\\"checkbox\\" name=\\"is_active\\" checked> Active</label>" +
          "<div><button class=\\"btn\\" type=\\"submit\\">Save Announcement</button></div>" +
          "</div></form>" +
          ((an.items || []).map(function (it) {
            return "<div class=\\"card\\" style=\\"margin-bottom:0.75rem;\\">" +
              "<strong>" + esc(it.title) + "</strong> <span class=\\"badge\\">" + (it.is_active ? "active" : "inactive") + "</span>" +
              "<div class=\\"muted\\">priority " + esc(it.priority) + " &middot; starts " + esc(it.starts_at) + "</div>" +
              "<div style=\\"margin-top:0.5rem;display:flex;gap:0.4rem;\\">" +
              "<button class=\\"btn btn-sm btn-outline\\" data-toggle-ann=\\"" + esc(it.id) + "\\" data-next-active=\\"" + (it.is_active ? "0" : "1") + "\\" type=\\"button\\">" + (it.is_active ? "Deactivate" : "Activate") + "</button>" +
              "<button class=\\"btn btn-sm btn-outline\\" data-delete-ann=\\"" + esc(it.id) + "\\" type=\\"button\\">Delete</button>" +
              "</div></div>";
          }).join("") || "<p class=\\"muted\\">No announcements.</p>");
      } else if (tab === "media") {
        var mRes = await api("/api/dashboard/media").catch(function () { return { items: [] }; });
        var mItems = mRes.items || [];
        dashView.innerHTML = "<h2>Media Library &amp; Upload (R2)</h2>" +
          (mItems.length
            ? "<div class=\\"ss-media-grid\\" style=\\"margin-bottom:1.25rem;\\">" + mItems.map(function (m) {
                return "<div class=\\"ss-media-tile\\" style=\\"cursor:default;\\">" +
                  "<img src=\\"" + esc(m.url) + "\\" alt=\\"" + esc(m.label || m.key) + "\\">" +
                  "<strong style=\\"font-size:0.78rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\\">" + esc(m.label || m.key) + "</strong>" +
                  "<span class=\\"muted\\" style=\\"font-size:0.72rem;\\">" + esc(m.source || "r2") + "</span>" +
                  "</div>";
              }).join("") + "</div>"
            : "<p class=\\"muted\\" style=\\"margin-bottom:1rem;\\">No stored images yet. Upload one below.</p>") +
          "<form id=\\"media-form\\" style=\\"display:grid;gap:0.65rem;max-width:480px;\\">" +
          "<input name=\\"key\\" id=\\"media-key\\" aria-label=\\"R2 object key\\" placeholder=\\"R2 key (e.g. covers/book-1.png)\\" required style=\\"padding:0.45rem;\\">" +
          "<input name=\\"content_type\\" id=\\"media-ct\\" aria-label=\\"MIME content type\\" placeholder=\\"Content-Type (e.g. image/png)\\" style=\\"padding:0.45rem;\\">" +
          "<input type=\\"file\\" id=\\"media-file\\" aria-label=\\"Choose media file to upload\\" required style=\\"padding:0.35rem;\\">" +
          "<button class=\\"btn\\" type=\\"submit\\">Upload to R2</button>" +
          "</form>" +
          "<p id=\\"media-result\\" class=\\"muted\\" role=\\"status\\" aria-live=\\"polite\\" style=\\"margin-top:0.75rem;\\"></p>";
      } else if (tab === "settings") {
        var st = await api("/api/dashboard/settings");
        var keyMap = {};
        (st.keys || []).forEach(function (k) { keyMap[k.key] = k; });
        var hasKey = function (name) { return Boolean(keyMap[name] && keyMap[name].configured); };
        var emailSectionHtml = "";
        if (st.managedEmail) {
          emailSectionHtml = "<div class=\\"card\\" style=\\"margin-bottom:0.85rem;border-left:4px solid var(--sage);\\">" +
            "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.5rem;\\">" +
            "<strong>Managed Email Active &mdash; Zero API keys required</strong>" +
            "<span class=\\"safe-pill\\" style=\\"margin-top:0;\\">Connected</span>" +
            "</div>" +
            "<p class=\\"muted\\" style=\\"margin:0 0 0.85rem;\\">Transactional confirmations, reader magnet bonuses, and scheduled newsletters are handled automatically.</p>" +
            "<div class=\\"dash-grid-3\\">" +
            renderSettingField(keyMap, "from_name", "Sender Display Name", "Author Name") +
            renderSettingField(keyMap, "from_email", "From Email (optional override)", "newsletter@yourdomain.com") +
            renderSettingField(keyMap, "reply_to", "Reply-To Email", "hello@yourdomain.com") +
            "</div>" +
            renderConnectionAccordion(
              "Advanced: Custom Email Provider Override (Optional)",
              hasKey("resend_api_key") || (hasKey("ses_access_key_id") && hasKey("ses_secret_access_key")),
              renderSettingField(keyMap, "email_provider", "Preferred Email Provider", "") +
                renderSettingField(keyMap, "resend_api_key", "Resend API Key", "re_...") +
                "<div class=\\"dash-grid-3\\">" +
                renderSettingField(keyMap, "ses_access_key_id", "AWS SES Access Key ID", "AKIA...") +
                renderSettingField(keyMap, "ses_secret_access_key", "AWS SES Secret Access Key", "Leave blank to keep") +
                renderSettingField(keyMap, "ses_region", "AWS SES Region", "us-east-1") +
                "</div>",
              "Optional"
            ) +
            "</div>";
        } else {
          var resendConnected = hasKey("resend_api_key");
          var sesConnected = hasKey("ses_access_key_id") && hasKey("ses_secret_access_key");
          emailSectionHtml = "<div class=\\"card\\" style=\\"margin-bottom:0.85rem;\\">" +
            "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.75rem;\\">" +
            "<strong>Resend (Recommended &mdash; 1 API Key)</strong>" +
            "<span class=\\"" + (resendConnected ? "badge badge-connected" : "badge") + "\\">" + (resendConnected ? "Connected" : "Not configured") + "</span>" +
            "</div>" +
            "<div class=\\"dash-grid-2\\">" +
            renderSettingField(keyMap, "resend_api_key", "Resend API Key", "re_... (leave blank to keep)") +
            renderSettingField(keyMap, "email_provider", "Active Email Provider", "") +
            "</div>" +
            "<div class=\\"dash-grid-3\\">" +
            renderSettingField(keyMap, "from_email", "From Email", "author@yourdomain.com") +
            renderSettingField(keyMap, "from_name", "From Name", "Author Name") +
            renderSettingField(keyMap, "reply_to", "Reply-To Email", "hello@yourdomain.com") +
            "</div>" +
            renderConnectionAccordion(
              "Advanced: Amazon SES (High Volume)",
              sesConnected,
              "<div class=\\"dash-grid-3\\">" +
                renderSettingField(keyMap, "ses_access_key_id", "AWS Access Key ID", "AKIA...") +
                renderSettingField(keyMap, "ses_secret_access_key", "AWS Secret Access Key", "Leave blank to keep") +
                renderSettingField(keyMap, "ses_region", "AWS Region", "us-east-1") +
                "</div>"
            ) +
            "</div>";
        }

        var blueskyHtml = "<div class=\\"dash-grid-2\\">" +
          renderSettingField(keyMap, "bluesky_handle", "Bluesky Handle", "yourname.bsky.social") +
          renderSettingField(keyMap, "bluesky_app_password", "Bluesky App Password", "xxxx-xxxx-xxxx-xxxx") +
          "</div>";
        var xHtml = "<div class=\\"dash-grid-2\\">" +
          renderSettingField(keyMap, "x_api_key", "API Key (Consumer Key)", "Leave blank to keep") +
          renderSettingField(keyMap, "x_api_secret", "API Secret (Consumer Secret)", "Leave blank to keep") +
          renderSettingField(keyMap, "x_access_token", "Access Token", "Leave blank to keep") +
          renderSettingField(keyMap, "x_access_secret", "Access Token Secret", "Leave blank to keep") +
          "</div>";
        var igHtml = renderSettingField(keyMap, "ig_user_id", "Instagram Business Account ID", "1784...") +
          "<p class=\\"muted\\" style=\\"margin:0;\\">Uses the Meta Graph Access Token configured in the Facebook connection card below.</p>";
        var fbHtml = "<div class=\\"dash-grid-2\\">" +
          renderSettingField(keyMap, "meta_page_id", "Facebook Page ID", "Page ID") +
          renderSettingField(keyMap, "meta_access_token", "Meta Graph Access Token", "Leave blank to keep") +
          renderSettingField(keyMap, "meta_app_id", "Meta App ID (for token refresh)", "App ID") +
          renderSettingField(keyMap, "meta_app_secret", "Meta App Secret (for token refresh)", "Leave blank to keep") +
          "</div>";
        var threadsHtml = "<div class=\\"dash-grid-2\\">" +
          renderSettingField(keyMap, "threads_user_id", "Threads User ID", "Threads ID") +
          renderSettingField(keyMap, "threads_access_token", "Threads Access Token", "Leave blank to keep") +
          "</div>";

        dashView.innerHTML = "<h2>Connections &amp; Settings</h2>" +
          "<form id=\\"settings-form\\">" +
          "<h3>Email Delivery</h3>" +
          emailSectionHtml +
          "<h3>Social Channels</h3>" +
          renderConnectionAccordion("Bluesky", hasKey("bluesky_handle") && hasKey("bluesky_app_password"), blueskyHtml) +
          renderConnectionAccordion("X (Twitter)", hasKey("x_api_key") && hasKey("x_api_secret") && hasKey("x_access_token") && hasKey("x_access_secret"), xHtml) +
          renderConnectionAccordion("Instagram", hasKey("ig_user_id") && hasKey("meta_access_token"), igHtml) +
          renderConnectionAccordion("Facebook", hasKey("meta_page_id") && hasKey("meta_access_token"), fbHtml) +
          renderConnectionAccordion("Threads", hasKey("threads_user_id") && hasKey("threads_access_token"), threadsHtml) +
          "<button class=\\"btn\\" type=\\"submit\\">Save Settings</button></form>";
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
  });

  logoutBtn.addEventListener("click", async function () {
    await fetch("/api/dashboard/logout", { method: "POST" });
    loginPanel.style.display = "";
    appPanel.style.display = "none";
    logoutBtn.style.display = "none";
  });

  document.getElementById("dash-tabs").addEventListener("click", function (e) {
    var btn = e.target.closest("button[data-tab]");
    if (btn) loadTab(btn.getAttribute("data-tab"));
  });

  dashView.addEventListener("input", function (e) {
    if (e.target && (e.target.id === "social-body" || e.target.id === "social-platform")) {
      updateSocialCounter();
    }
  });
  dashView.addEventListener("change", function (e) {
    if (e.target && e.target.id === "social-platform") {
      updateSocialCounter();
    }
    if (e.target && e.target.id === "media-file" && e.target.files && e.target.files[0]) {
      var f = e.target.files[0];
      var ctEl = document.getElementById("media-ct");
      var keyEl = document.getElementById("media-key");
      if (ctEl && !ctEl.value && f.type) ctEl.value = f.type;
      if (keyEl && !keyEl.value && f.name) keyEl.value = "uploads/" + f.name;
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
        if (pubInput) pubInput.value = utcNowIso();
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
          document.getElementById("post-publish-at").value = post.publish_at || utcNowIso();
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
        var af = document.getElementById("automation-form");
        if (af) af.reset();
        var ae = document.getElementById("automation-form-error");
        if (ae) ae.textContent = "";
        return;
      }
      var addStepBtn = e.target.closest("button[data-add-step-auto]");
      if (addStepBtn) {
        var autoId = addStepBtn.getAttribute("data-add-step-auto");
        var seq = cachedAutomations.find(function (s) { return s.id === autoId; });
        if (seq) {
          var steps = seq.steps || [];
          var nextOrder = steps.reduce(function (m, st) { return Math.max(m, Number(st.step_order || 0)); }, 0) + 1;
          var lastDelay = steps.reduce(function (m, st) { return Math.max(m, Number(st.delay_days || 0)); }, 0);
          document.getElementById("auto-id").value = seq.id || "";
          document.getElementById("auto-name").value = seq.name || "";
          document.getElementById("auto-trigger").value = seq.trigger_tag || "";
          document.getElementById("auto-status").value = seq.status || "active";
          document.getElementById("auto-step-order").value = String(nextOrder);
          document.getElementById("auto-delay-days").value = String(steps.length ? lastDelay + 3 : 0);
          var subjEl = document.getElementById("auto-subject");
          if (subjEl) subjEl.focus();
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
          publish_at: String(fd.get("publish_at") || "").trim() || utcNowIso(),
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
          send_at: String(fdN.get("send_at") || "").trim() || utcNowIso(),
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
        var payloadAu = {
          automation: String(fdAu.get("automation") || "").trim() || undefined,
          name: String(fdAu.get("name") || "").trim() || undefined,
          trigger_tag: String(fdAu.get("trigger_tag") || "").trim() || "*",
          status: String(fdAu.get("status") || "active"),
          step_order: Number(fdAu.get("step_order") || 1),
          delay_days: Number(fdAu.get("delay_days") || 0),
          subject: String(fdAu.get("subject") || "").trim(),
          preheader: String(fdAu.get("preheader") || "").trim() || null,
          body_md: String(fdAu.get("body_md") || "")
        };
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

  if (root.getAttribute("data-authenticated") === "true") {
    loadTab("overview");
  }
})();
</script>`;

  return renderLayout({ config, title: "Dashboard", content, canonicalPath: "/dashboard", noindex: true });
}
