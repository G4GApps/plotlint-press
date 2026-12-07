export const SOCIAL_STUDIO_CSS = `
  .ss-root {
    --ss-bg: var(--paper, var(--bg-paper, #faf7f2));
    --ss-surface: var(--card, var(--bg-card, #ffffff));
    --ss-surface-alt: var(--paper-alt, var(--bg-cork, #f2ece2));
    --ss-ink: var(--ink, #1c1917);
    --ss-muted: var(--muted, var(--ink-muted, #57534e));
    --ss-border: var(--rule, var(--border, #e5dfd5));
    --ss-border-strong: var(--field-border, var(--border-strong, #827b73));
    --ss-accent: var(--accent, #b83630);
    --ss-accent-ink: var(--accent-ink, #ffffff);
    --ss-sage: var(--sage, var(--teal, #246a52));
    --ss-sage-soft: var(--sage-soft, var(--teal-soft, #e7f4ee));
    --ss-danger: var(--danger, var(--err-fg, #b42318));
    --ss-danger-soft: var(--err-bg, #fee2e2);
    --ss-warn: #9a5b04;
    --ss-warn-soft: var(--warn-bg, #fef3c7);
    --ss-input-bg: var(--input-bg, #ffffff);
    --ss-sans: var(--sans, var(--font-sans, system-ui, -apple-system, sans-serif));
    --ss-serif: var(--serif, var(--font-serif, Georgia, serif));
    font-family: var(--ss-sans);
    color: var(--ss-ink);
  }
  [data-theme="midnight-ink"] .ss-root {
    --ss-danger-soft: #3a1818;
    --ss-warn: #fcd34d;
    --ss-warn-soft: #33270e;
  }
  .ss-root *, .ss-root *::before, .ss-root *::after { box-sizing: border-box; }
  .ss-sandbox-bar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.65rem;
    padding: 0.7rem 0.95rem;
    margin-bottom: 0.85rem;
    border-radius: 10px;
    background: var(--ss-surface-alt);
    border: 1px solid var(--ss-border);
    border-left: 4px solid var(--ss-sage);
    font-size: 0.88rem;
  }
  .ss-topbar {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
    padding-bottom: 0.85rem;
    margin-bottom: 1rem;
    border-bottom: 1px solid var(--ss-border);
  }
  .ss-subnav {
    display: inline-flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    background: var(--ss-surface-alt);
    padding: 0.3rem;
    border-radius: 10px;
    border: 1px solid var(--ss-border);
  }
  .ss-subnav-btn {
    appearance: none;
    border: 1px solid transparent;
    background: transparent;
    color: var(--ss-ink);
    font-family: var(--ss-sans);
    font-size: 0.88rem;
    font-weight: 600;
    padding: 0.45rem 0.85rem;
    min-height: 44px;
    border-radius: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    transition: background 0.14s ease, border-color 0.14s ease;
  }
  .ss-subnav-btn:hover { background: var(--ss-surface); }
  .ss-subnav-btn.is-active {
    background: var(--ss-surface);
    border-color: var(--ss-border-strong);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.08);
  }
  .ss-count-pill {
    font-size: 0.75rem;
    padding: 0.1rem 0.45rem;
    border-radius: 999px;
    background: var(--ss-accent);
    color: var(--ss-accent-ink);
    font-weight: 700;
  }
  .ss-channel-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.45rem;
  }
  .ss-chan-pill {
    appearance: none;
    border: 1px solid var(--ss-border-strong);
    background: var(--ss-surface);
    color: var(--ss-ink);
    font-family: var(--ss-sans);
    font-size: 0.8rem;
    font-weight: 600;
    padding: 0.35rem 0.7rem;
    min-height: 44px;
    border-radius: 999px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
  }
  .ss-chan-pill:hover { border-color: var(--ss-accent); }
  .ss-dot {
    width: 8px;
    height: 8px;
    border-radius: 999px;
    background: var(--ss-muted);
    display: inline-block;
    flex-shrink: 0;
  }
  .ss-dot.is-on { background: var(--ss-sage); }
  .ss-toast-bar {
    margin-bottom: 0.75rem;
    padding: 0.65rem 0.9rem;
    border-radius: 8px;
    border: 1px solid var(--ss-border);
    background: var(--ss-sage-soft);
    color: var(--ss-sage);
    font-size: 0.9rem;
    font-weight: 600;
  }
  .ss-toast-bar.is-err {
    background: var(--ss-danger-soft);
    color: var(--ss-danger);
    border-color: var(--ss-danger);
  }
  .ss-btn {
    appearance: none;
    border: 1px solid var(--ss-accent);
    background: var(--ss-accent);
    color: var(--ss-accent-ink);
    font-family: var(--ss-sans);
    font-size: 0.88rem;
    font-weight: 600;
    padding: 0.5rem 0.95rem;
    min-height: 44px;
    border-radius: 8px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 0.4rem;
    text-decoration: none;
  }
  .ss-btn:hover { opacity: 0.92; }
  .ss-btn:disabled { opacity: 0.5; cursor: not-allowed; }
  .ss-btn-outline {
    background: var(--ss-surface);
    color: var(--ss-ink);
    border-color: var(--ss-border-strong);
  }
  .ss-btn-outline:hover { background: var(--ss-surface-alt); }
  .ss-btn-sage {
    background: var(--ss-sage);
    border-color: var(--ss-sage);
    color: #ffffff;
  }
  .ss-btn-danger {
    background: var(--ss-surface);
    border-color: var(--ss-danger);
    color: var(--ss-danger);
  }
  .ss-split {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 0.95fr);
    gap: 1.15rem;
    align-items: start;
  }
  @media (max-width: 920px) {
    .ss-split { grid-template-columns: 1fr; }
  }
  .ss-panel {
    background: var(--ss-surface);
    border: 1px solid var(--ss-border);
    border-radius: 12px;
    padding: 1rem;
  }
  .ss-section-label {
    display: block;
    font-size: 0.78rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: var(--ss-muted);
    margin: 0 0 0.45rem;
  }
  .ss-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 0.45rem;
    margin-bottom: 0.85rem;
  }
  .ss-chip {
    appearance: none;
    border: 1px solid var(--ss-border-strong);
    background: var(--ss-surface);
    color: var(--ss-ink);
    font-family: var(--ss-sans);
    font-size: 0.84rem;
    font-weight: 600;
    padding: 0.4rem 0.75rem;
    min-height: 44px;
    border-radius: 999px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
  }
  .ss-chip[aria-pressed="true"],
  .ss-chip.is-selected {
    background: var(--ss-accent);
    border-color: var(--ss-accent);
    color: var(--ss-accent-ink);
  }
  .ss-tpl-strip {
    display: grid;
    gap: 0.55rem;
    padding: 0.75rem;
    margin-bottom: 0.85rem;
    background: var(--ss-surface-alt);
    border: 1px solid var(--ss-border);
    border-radius: 10px;
  }
  .ss-tpl-top {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    align-items: center;
  }
  .ss-tpl-top select,
  .ss-root input[type="text"],
  .ss-root input[type="url"],
  .ss-root input[type="password"],
  .ss-root input[type="datetime-local"],
  .ss-root input[type="search"],
  .ss-root select,
  .ss-root textarea {
    width: 100%;
    background: var(--ss-input-bg);
    color: var(--ss-ink);
    border: 1px solid var(--ss-border-strong);
    border-radius: 8px;
    padding: 0.55rem 0.7rem;
    font-family: var(--ss-sans);
    font-size: 0.94rem;
    min-height: 44px;
  }
  .ss-root textarea {
    min-height: 112px;
    line-height: 1.5;
    resize: vertical;
  }
  .ss-meters {
    display: flex;
    flex-wrap: wrap;
    gap: 0.55rem;
    margin: 0.5rem 0;
  }
  .ss-meter {
    flex: 1 1 130px;
    padding: 0.4rem 0.6rem;
    border-radius: 8px;
    border: 1px solid var(--ss-border);
    background: var(--ss-surface-alt);
    font-size: 0.8rem;
  }
  .ss-meter-bar {
    height: 4px;
    border-radius: 4px;
    background: var(--ss-border);
    margin-top: 0.3rem;
    overflow: hidden;
  }
  .ss-meter-fill {
    height: 100%;
    background: var(--ss-sage);
    transition: width 0.12s ease;
  }
  .ss-meter.is-warn .ss-meter-fill { background: var(--ss-warn); }
  .ss-meter.is-over .ss-meter-fill { background: var(--ss-danger); }
  .ss-meter.is-over { border-color: var(--ss-danger); color: var(--ss-danger); }
  .ss-guard-box {
    padding: 0.6rem 0.8rem;
    border-radius: 8px;
    border: 1px solid var(--ss-border);
    background: var(--ss-sage-soft);
    color: var(--ss-sage);
    font-size: 0.86rem;
    font-weight: 600;
    margin: 0.55rem 0 0.85rem;
  }
  .ss-guard-box.is-blocked {
    background: var(--ss-danger-soft);
    color: var(--ss-danger);
    border-color: var(--ss-danger);
  }
  .ss-guard-box.is-idle {
    background: var(--ss-surface-alt);
    color: var(--ss-muted);
  }
  .ss-media-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.65rem;
    padding: 0.7rem;
    border: 1px dashed var(--ss-border-strong);
    border-radius: 10px;
    margin-bottom: 0.85rem;
    background: var(--ss-surface-alt);
  }
  .ss-media-thumb {
    width: 64px;
    height: 64px;
    border-radius: 8px;
    object-fit: cover;
    border: 1px solid var(--ss-border);
    background: var(--ss-surface);
    flex-shrink: 0;
  }
  .ss-sched-box {
    border: 1px solid var(--ss-border);
    border-radius: 10px;
    padding: 0.75rem;
    margin-bottom: 0.9rem;
    background: var(--ss-surface-alt);
  }
  .ss-compose-actions {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.65rem;
  }
  .ss-preview-tabs {
    display: flex;
    flex-wrap: wrap;
    gap: 0.35rem;
    margin-bottom: 0.75rem;
  }
  .ss-mock-card {
    border: 1px solid var(--ss-border-strong);
    border-radius: 14px;
    padding: 1rem;
    background: var(--ss-surface);
    box-shadow: 0 6px 18px rgba(0, 0, 0, 0.05);
  }
  .ss-mock-head {
    display: flex;
    align-items: center;
    gap: 0.65rem;
    margin-bottom: 0.65rem;
  }
  .ss-mock-avatar {
    width: 40px;
    height: 40px;
    border-radius: 999px;
    object-fit: cover;
    background: var(--ss-accent);
    color: var(--ss-accent-ink);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 700;
    font-family: var(--ss-serif);
    flex-shrink: 0;
  }
  .ss-mock-body {
    white-space: pre-wrap;
    word-break: break-word;
    font-size: 0.96rem;
    line-height: 1.48;
    margin: 0 0 0.75rem;
  }
  .ss-mock-over {
    background: var(--ss-danger-soft);
    color: var(--ss-danger);
    text-decoration: underline;
  }
  .ss-mock-media {
    width: 100%;
    max-height: 280px;
    object-fit: cover;
    border-radius: 10px;
    border: 1px solid var(--ss-border);
    margin-bottom: 0.65rem;
    display: block;
  }
  .ss-mock-linkcard {
    border: 1px solid var(--ss-border);
    border-radius: 10px;
    padding: 0.6rem 0.75rem;
    background: var(--ss-surface-alt);
    font-size: 0.82rem;
    margin-bottom: 0.65rem;
    word-break: break-all;
  }
  .ss-mock-actions {
    display: flex;
    justify-content: space-between;
    padding-top: 0.6rem;
    border-top: 1px solid var(--ss-border);
    font-size: 0.8rem;
    color: var(--ss-muted);
  }
  .ss-cal-head {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.65rem;
    margin-bottom: 0.85rem;
  }
  .ss-cal-grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    border-top: 1px solid var(--ss-border);
    border-left: 1px solid var(--ss-border);
    border-radius: 10px;
    overflow: hidden;
  }
  @media (max-width: 780px) {
    .ss-cal-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .ss-cal-dow { display: none; }
  }
  .ss-cal-dow {
    padding: 0.45rem;
    background: var(--ss-surface-alt);
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--ss-muted);
    border-right: 1px solid var(--ss-border);
    border-bottom: 1px solid var(--ss-border);
    text-align: center;
  }
  .ss-cal-cell {
    min-height: 118px;
    padding: 0.4rem;
    background: var(--ss-surface);
    border-right: 1px solid var(--ss-border);
    border-bottom: 1px solid var(--ss-border);
    display: flex;
    flex-direction: column;
    gap: 0.3rem;
  }
  .ss-cal-cell.is-out { background: var(--ss-surface-alt); opacity: 0.72; }
  .ss-cal-cell.is-today { box-shadow: inset 0 0 0 2px var(--ss-accent); }
  .ss-cal-cell.is-drop { background: var(--ss-sage-soft); outline: 2px dashed var(--ss-sage); }
  .ss-cal-daytop {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 0.25rem;
  }
  .ss-cal-num { font-size: 0.82rem; font-weight: 700; }
  .ss-cal-add {
    appearance: none;
    border: 1px solid var(--ss-border-strong);
    background: var(--ss-surface);
    color: var(--ss-ink);
    border-radius: 6px;
    min-width: 32px;
    min-height: 32px;
    font-size: 0.9rem;
    font-weight: 700;
    cursor: pointer;
    line-height: 1;
  }
  .ss-cal-add:hover { background: var(--ss-accent); color: var(--ss-accent-ink); border-color: var(--ss-accent); }
  .ss-cal-chip {
    appearance: none;
    width: 100%;
    text-align: left;
    border: 1px solid var(--ss-border-strong);
    border-left: 4px solid var(--ss-accent);
    background: var(--ss-surface-alt);
    color: var(--ss-ink);
    border-radius: 6px;
    padding: 0.3rem 0.42rem;
    font-size: 0.75rem;
    line-height: 1.3;
    cursor: pointer;
    overflow: hidden;
  }
  .ss-cal-chip.is-posted { border-left-color: var(--ss-sage); }
  .ss-cal-chip.is-failed { border-left-color: var(--ss-danger); background: var(--ss-danger-soft); }
  .ss-cal-chip.is-draft { border-left-style: dashed; border-left-color: var(--ss-muted); }
  .ss-q-card {
    border: 1px solid var(--ss-border);
    border-radius: 12px;
    padding: 0.9rem;
    background: var(--ss-surface);
    margin-bottom: 0.75rem;
    display: grid;
    gap: 0.6rem;
  }
  .ss-q-main {
    display: flex;
    gap: 0.85rem;
    align-items: flex-start;
  }
  .ss-badge {
    display: inline-flex;
    align-items: center;
    padding: 0.18rem 0.55rem;
    border-radius: 999px;
    border: 1px solid var(--ss-border);
    background: var(--ss-surface-alt);
    color: var(--ss-ink);
    font-size: 0.76rem;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  .ss-badge.is-posted { background: var(--ss-sage-soft); color: var(--ss-sage); border-color: var(--ss-sage); }
  .ss-badge.is-failed { background: var(--ss-danger-soft); color: var(--ss-danger); border-color: var(--ss-danger); }
  .ss-inbox-grid {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.3fr);
    gap: 1rem;
    align-items: start;
  }
  @media (max-width: 820px) {
    .ss-inbox-grid { grid-template-columns: 1fr; }
  }
  .ss-inbox-item {
    width: 100%;
    text-align: left;
    border: 1px solid var(--ss-border);
    background: var(--ss-surface);
    color: var(--ss-ink);
    border-radius: 10px;
    padding: 0.75rem;
    margin-bottom: 0.55rem;
    cursor: pointer;
    display: grid;
    gap: 0.3rem;
  }
  .ss-inbox-item.is-selected {
    border-color: var(--ss-accent);
    box-shadow: inset 3px 0 0 var(--ss-accent);
  }
  .ss-card-studio {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 1.15rem;
    align-items: start;
  }
  @media (max-width: 860px) {
    .ss-card-studio { grid-template-columns: 1fr; }
  }
  .ss-canvas-wrap {
    border: 1px solid var(--ss-border);
    border-radius: 12px;
    padding: 0.75rem;
    background: var(--ss-surface-alt);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.75rem;
  }
  .ss-canvas-wrap canvas {
    max-width: 100%;
    height: auto;
    border-radius: 8px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
  }
  .ss-modal-backdrop {
    position: fixed;
    inset: 0;
    background: rgba(18, 21, 25, 0.62);
    z-index: 2500;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 1rem;
  }
  .ss-modal {
    background: var(--ss-surface);
    color: var(--ss-ink);
    border: 1px solid var(--ss-border-strong);
    border-radius: 14px;
    max-width: 620px;
    width: 100%;
    max-height: 90vh;
    overflow-y: auto;
    padding: 1.15rem;
    box-shadow: 0 24px 48px rgba(0, 0, 0, 0.25);
  }
  .ss-media-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
    gap: 0.65rem;
    margin: 0.75rem 0;
  }
  .ss-media-tile {
    border: 1px solid var(--ss-border-strong);
    border-radius: 10px;
    padding: 0.4rem;
    background: var(--ss-surface-alt);
    color: var(--ss-ink);
    cursor: pointer;
    text-align: left;
    display: grid;
    gap: 0.35rem;
  }
  .ss-media-tile img {
    width: 100%;
    aspect-ratio: 1 / 1;
    object-fit: cover;
    border-radius: 6px;
  }
`;

export const SOCIAL_STUDIO_JS = `(function (global) {
  "use strict";

  var PLATFORMS = [
    { id: "bluesky", label: "Bluesky", limit: 300, supportsLinkCard: true, supportsMedia: true, hint: "Open social web (App Password)" },
    { id: "x", label: "X", limit: 280, supportsLinkCard: true, supportsMedia: false, hint: "OAuth 1.0a API keys" },
    { id: "threads", label: "Threads", limit: 500, supportsLinkCard: false, supportsMedia: true, hint: "Threads User ID & token" },
    { id: "facebook", label: "Facebook", limit: 2000, supportsLinkCard: true, supportsMedia: true, hint: "Meta Page ID & Graph token" },
    { id: "instagram", label: "Instagram", limit: 2200, supportsLinkCard: false, supportsMedia: true, requiresImage: true, hint: "Requires an image attachment" }
  ];

  var SANDBOX_KEY = "plp_social_studio_sandbox_v1";

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function safeJson(raw, fallback) {
    if (raw && typeof raw === "object") return raw;
    try { return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }

  function clone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function toLocalInputVal(iso) {
    var d = iso ? new Date(iso) : new Date();
    if (Number.isNaN(d.getTime())) d = new Date();
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes());
  }

  function localInputToIso(val) {
    if (!val) return new Date().toISOString();
    var d = new Date(val);
    return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  }

  function formatFriendlyTime(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    try {
      return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    } catch (e) {
      return d.toISOString().slice(0, 16).replace("T", " ");
    }
  }

  function formatDayKey(d) {
    var pad = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function nextFreeSlotIso(existingPosts) {
    var taken = {};
    (existingPosts || []).forEach(function (p) {
      if (p.post_at && p.status !== "canceled" && p.status !== "dismissed") {
        taken[formatDayKey(new Date(p.post_at))] = true;
      }
    });
    var d = new Date();
    d.setHours(10, 0, 0, 0);
    for (var i = 1; i <= 30; i += 1) {
      var cand = new Date(d.getTime() + i * 86400000);
      var dow = cand.getDay();
      if ((dow === 2 || dow === 4 || dow === 6) && !taken[formatDayKey(cand)]) {
        return cand.toISOString();
      }
    }
    return new Date(d.getTime() + 86400000).toISOString();
  }

  function formatRichPreview(text, maxLen) {
    var src = String(text || "");
    if (!src) return "<span style=\\"color:var(--ss-muted);font-style:italic;\\">Write your post to see how it looks on this network...</span>";
    var safePart = src.slice(0, maxLen);
    var overPart = src.length > maxLen ? src.slice(maxLen) : "";
    var linkify = function (s) {
      return esc(s).replace(/(https?:\\/\\/[^\\s<]+)/g, "<span style=\\"color:var(--ss-accent);text-decoration:underline;\\">$1</span>")
        .replace(/(#[a-zA-Z0-9_]+)/g, "<span style=\\"color:var(--ss-sage);font-weight:600;\\">$1</span>");
    };
    return linkify(safePart) + (overPart ? "<span class=\\"ss-mock-over\\">" + esc(overPart) + "</span>" : "");
  }

  function computeChannelStatus(settingsKeys, channelTestResults) {
    var map = {};
    (settingsKeys || []).forEach(function (k) { map[k.key] = k; });
    var has = function (k) { return Boolean(map[k] && map[k].configured); };
    var metaToken = has("meta_access_token") || has("social_facebook") || has("social_instagram");
    return {
      bluesky: Boolean((has("bluesky_handle") && has("bluesky_app_password")) || has("social_bluesky") || (channelTestResults.bluesky && channelTestResults.bluesky.ok)),
      x: Boolean((has("x_api_key") && has("x_api_secret") && has("x_access_token") && has("x_access_secret")) || has("social_x") || (channelTestResults.x && channelTestResults.x.ok)),
      threads: Boolean((has("threads_user_id") && has("threads_access_token")) || has("social_threads") || (channelTestResults.threads && channelTestResults.threads.ok)),
      facebook: Boolean((has("meta_page_id") && metaToken) || (channelTestResults.facebook && channelTestResults.facebook.ok)),
      instagram: Boolean((has("ig_user_id") && metaToken) || (channelTestResults.instagram && channelTestResults.instagram.ok))
    };
  }

  function buildPromoTemplates(book, siteUrl) {
    var base = String(siteUrl || "").replace(/\\/+$/, "");
    var bookUrl = book && book.book_id ? (base ? base + "/books/" + encodeURIComponent(book.book_id) : "/books/" + encodeURIComponent(book.book_id)) : (base || "/books");
    var title = (book && book.title) || "my latest book";
    var blurbLine = (book && book.blurb) ? String(book.blurb).split(".")[0].trim() + "." : "A twisty mystery set along the harbor.";
    var sampleExcerpt = (book && book.sample_excerpt && book.sample_excerpt[0]) ? String(book.sample_excerpt[0]).slice(0, 130).trim() + "..." : blurbLine;
    return [
      {
        id: "cover-reveal",
        label: "Cover Reveal",
        body: "First look at " + title + ". " + blurbLine.slice(0, 120) + "\\n\\nRead Chapter 1 free: " + bookUrl,
        link_url: bookUrl,
        attachCover: true
      },
      {
        id: "ch1-hook",
        label: "Chapter 1 Hook",
        body: "\\u201c" + sampleExcerpt + "\\u201d\\n\\nRead the rest of Chapter 1 of " + title + " free (zero spoilers): " + bookUrl,
        link_url: bookUrl,
        attachCover: true
      },
      {
        id: "prequel-magnet",
        label: "Free Prequel EPUB",
        body: "Want a free prequel short story before starting " + title + "? Join my reader dispatches and get the spoiler-free EPUB right in your inbox: " + (base ? base + "/newsletter" : "/newsletter"),
        link_url: base ? base + "/newsletter" : "/newsletter",
        attachCover: true
      },
      {
        id: "countdown",
        label: "Release Countdown",
        body: "Countdown to " + title + "! Catch up on the reading order and read Chapter 1 early: " + bookUrl,
        link_url: bookUrl,
        attachCover: true
      },
      {
        id: "bts",
        label: "Behind the Scenes",
        body: "Writing " + title + " meant researching maritime logs, storm lanterns, and harbor lore. Explore the series notes & first chapter: " + (base ? base + "/blog" : "/blog"),
        link_url: base ? base + "/blog" : "/blog",
        attachCover: false
      }
    ];
  }

  function renderPromoCanvas(canvas, opts) {
    if (!canvas || !canvas.getContext) return;
    var isSquare = opts.format === "square";
    canvas.width = isSquare ? 1080 : 1200;
    canvas.height = isSquare ? 1080 : 675;
    var ctx = canvas.getContext("2d");
    var themes = {
      cream: { bg: "#faf7f2", card: "#ffffff", ink: "#1c1917", muted: "#57534e", accent: "#b83630", border: "#e5dfd5" },
      harbor: { bg: "#14222e", card: "#1c2f3f", ink: "#f5f1e8", muted: "#b7c6d4", accent: "#5eead4", border: "#2c4559" },
      linen: { bg: "#f2ece2", card: "#faf7f2", ink: "#1f1b16", muted: "#625a52", accent: "#246a52", border: "#d8cfc2" },
      dark: { bg: "#121519", card: "#1c2128", ink: "#f3efe6", muted: "#9da8b6", accent: "#e85d56", border: "#303844" }
    };
    var th = themes[opts.theme] || themes.cream;
    ctx.fillStyle = th.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Subtle decorative frame
    var pad = isSquare ? 64 : 46;
    ctx.strokeStyle = th.border;
    ctx.lineWidth = 3;
    ctx.strokeRect(pad / 2, pad / 2, canvas.width - pad, canvas.height - pad);

    // Draw cover block
    var coverW = isSquare ? 340 : 280;
    var coverH = Math.round(coverW * 1.5);
    var coverX = isSquare ? pad : pad + 18;
    var coverY = Math.round((canvas.height - coverH) / 2);

    ctx.save();
    ctx.shadowColor = "rgba(0,0,0,0.22)";
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = th.card;
    ctx.fillRect(coverX, coverY, coverW, coverH);
    ctx.restore();

    if (opts.coverImg && opts.coverImg.complete && opts.coverImg.naturalWidth > 0) {
      try {
        ctx.drawImage(opts.coverImg, coverX, coverY, coverW, coverH);
      } catch (e) {
        ctx.fillStyle = th.accent;
        ctx.fillRect(coverX, coverY, coverW, coverH);
      }
    } else {
      ctx.fillStyle = th.card;
      ctx.fillRect(coverX, coverY, coverW, coverH);
      ctx.strokeStyle = th.accent;
      ctx.lineWidth = 4;
      ctx.strokeRect(coverX + 12, coverY + 12, coverW - 24, coverH - 24);
      ctx.fillStyle = th.ink;
      ctx.font = "700 28px Georgia, serif";
      ctx.fillText(opts.bookTitle || "Book Cover", coverX + 26, coverY + 72, coverW - 52);
    }

    // Text column
    var textX = coverX + coverW + (isSquare ? 52 : 54);
    var textW = canvas.width - textX - pad - 10;
    var y = isSquare ? 220 : 120;

    ctx.fillStyle = th.accent;
    ctx.font = "700 " + (isSquare ? 22 : 20) + "px sans-serif";
    ctx.fillText(String(opts.eyebrow || "NOW AVAILABLE").toUpperCase(), textX, y, textW);
    y += isSquare ? 54 : 46;

    // Book title
    ctx.fillStyle = th.ink;
    ctx.font = "700 " + (isSquare ? 44 : 38) + "px Georgia, serif";
    var titleWords = String(opts.bookTitle || "").split(/\\s+/);
    var line = "";
    for (var i = 0; i < titleWords.length; i += 1) {
      var testLine = line ? line + " " + titleWords[i] : titleWords[i];
      if (ctx.measureText(testLine).width > textW && line) {
        ctx.fillText(line, textX, y);
        y += isSquare ? 52 : 46;
        line = titleWords[i];
      } else {
        line = testLine;
      }
    }
    if (line) {
      ctx.fillText(line, textX, y);
      y += isSquare ? 58 : 50;
    }

    // Quote / Hook text
    ctx.fillStyle = th.muted;
    ctx.font = "italic " + (isSquare ? 30 : 26) + "px Georgia, serif";
    var qWords = String(opts.quote || "").split(/\\s+/);
    var qLine = "";
    var maxY = canvas.height - (isSquare ? 190 : 140);
    for (var j = 0; j < qWords.length; j += 1) {
      var testQ = qLine ? qLine + " " + qWords[j] : qWords[j];
      if (ctx.measureText(testQ).width > textW && qLine) {
        if (y > maxY) break;
        ctx.fillText(qLine, textX, y);
        y += isSquare ? 40 : 35;
        qLine = qWords[j];
      } else {
        qLine = testQ;
      }
    }
    if (qLine && y <= maxY) {
      ctx.fillText(qLine, textX, y);
    }

    // Author + footer URL
    ctx.fillStyle = th.ink;
    ctx.font = "700 " + (isSquare ? 24 : 22) + "px sans-serif";
    ctx.fillText(opts.authorName || "", textX, canvas.height - pad - 44, textW);
    ctx.fillStyle = th.accent;
    ctx.font = "600 " + (isSquare ? 20 : 18) + "px sans-serif";
    ctx.fillText(opts.footerUrl || "", textX, canvas.height - pad - 12, textW);
  }

  global.PlotLintSocialStudio = {
    mount: async function mount(container, adapter) {
      if (!container) return;
      var limits = Object.assign({ bluesky: 300, x: 280, threads: 500, facebook: 2000, instagram: 2200 }, adapter.platformLimits || {});
      var isDemo = Boolean(adapter.isDemo);
      var state = {
        view: adapter.initialTab || "compose",
        posts: [],
        replies: [],
        books: [],
        media: [],
        settingsKeys: [],
        channelTestResults: {},
        selectedPlatforms: ["bluesky", "threads"],
        previewPlatform: "bluesky",
        overridePerChannel: false,
        overrides: {},
        body: "",
        linkUrl: "",
        mediaUrl: "",
        mediaType: "image",
        selectedBookId: "",
        scheduleMode: "slot", // now | slot | custom | draft
        customDateTime: "",
        spoilerResult: { checked: false, blocked: false, hits: [] },
        calMode: "month",
        calCursor: new Date(),
        queueStatusFilter: "all",
        queuePlatFilter: "all",
        queueSearch: "",
        replyStatusFilter: "all",
        selectedReplyId: null,
        replyDraftText: "",
        replySpoilerResult: { checked: false, blocked: false, hits: [] },
        cardBookId: "",
        cardFormat: "square",
        cardTheme: "cream",
        cardEyebrow: "NOW AVAILABLE",
        cardQuote: "Read Chapter 1 free — zero spoilers.",
        cardFooterUrl: String(adapter.siteUrl || "").replace(/^https?:\\/\\//, "").replace(/\\/+$/, ""),
        modalPostId: null,
        modalMediaOpen: false,
        modalChannel: null,
        toastMsg: "",
        toastErr: false
      };

      var spoilerTimer = null;
      var loadedCoverImgs = {};

      function notify(msg, isErr) {
        state.toastMsg = msg || "";
        state.toastErr = Boolean(isErr);
        if (typeof adapter.onToast === "function") adapter.onToast(msg, isErr);
        render();
      }

      function saveSandbox() {
        if (!isDemo) return;
        try {
          sessionStorage.setItem(SANDBOX_KEY, JSON.stringify({
            posts: state.posts,
            replies: state.replies,
            channelTestResults: state.channelTestResults,
            media: state.media
          }));
        } catch (e) {}
      }

      async function hydrate(resetSandbox) {
        if (isDemo && resetSandbox) {
          try { sessionStorage.removeItem(SANDBOX_KEY); } catch (e) {}
        }
        var data = await adapter.loadState();
        state.posts = Array.isArray(data.posts) ? data.posts : [];
        state.replies = Array.isArray(data.replies) ? data.replies : [];
        state.books = (Array.isArray(data.books) ? data.books : []).map(function (b) {
          var art = safeJson(b.artifacts, {});
          return Object.assign({}, b, {
            book_id: b.book_id || b.id,
            cover_path: b.cover_path || (b.cover_url ? b.cover_url : ""),
            sample_excerpt: Array.isArray(art.sample_excerpt) ? art.sample_excerpt : []
          });
        });
        state.media = Array.isArray(data.media) ? data.media : [];
        state.settingsKeys = (data.settings && Array.isArray(data.settings.keys)) ? data.settings.keys : [];
        if (isDemo && !resetSandbox) {
          try {
            var saved = safeJson(sessionStorage.getItem(SANDBOX_KEY), null);
            if (saved && Array.isArray(saved.posts)) {
              state.posts = saved.posts;
              if (Array.isArray(saved.replies)) state.replies = saved.replies;
              if (saved.channelTestResults) state.channelTestResults = saved.channelTestResults;
              if (Array.isArray(saved.media)) state.media = saved.media;
            }
          } catch (e) {}
        }
        if (!state.selectedBookId && state.books.length) {
          state.selectedBookId = state.books[0].book_id;
        }
        if (!state.cardBookId && state.books.length) {
          state.cardBookId = state.books[0].book_id;
          state.cardQuote = (state.books[0].blurb || "Read Chapter 1 free — zero spoilers.").split(".")[0].trim() + ".";
        }
        if (!state.customDateTime) {
          state.customDateTime = toLocalInputVal(nextFreeSlotIso(state.posts));
        }
        if (!state.selectedReplyId && state.replies.length) {
          state.selectedReplyId = state.replies[0].id;
          state.replyDraftText = state.replies[0].reply_text || "";
        }
      }

      async function runLiveSpoilerCheck(text, targetField) {
        var val = String(text || "").trim();
        if (!val) {
          if (targetField === "reply") state.replySpoilerResult = { checked: false, blocked: false, hits: [] };
          else state.spoilerResult = { checked: false, blocked: false, hits: [] };
          updateComposeDynamicRegions();
          return;
        }
        try {
          var res = await adapter.checkSpoilers(val);
          var out = { checked: true, blocked: Boolean(res.blocked), hits: Array.isArray(res.hits) ? res.hits : [] };
          if (targetField === "reply") state.replySpoilerResult = out;
          else state.spoilerResult = out;
        } catch (e) {
          // Ignore transient network errors while typing
        }
        updateComposeDynamicRegions();
      }

      function scheduleSpoilerCheck(text, targetField) {
        clearTimeout(spoilerTimer);
        spoilerTimer = setTimeout(function () { runLiveSpoilerCheck(text, targetField); }, 220);
      }

      function getEffectivePostText(platId) {
        if (state.overridePerChannel && state.overrides[platId] && typeof state.overrides[platId].body === "string" && state.overrides[platId].body.trim()) {
          return state.overrides[platId].body;
        }
        return state.body;
      }

      function resolveCoverSrc(coverPath) {
        if (!coverPath) return "";
        if (/^https?:|^data:|^\\//.test(coverPath)) return coverPath;
        return "/media/" + coverPath.replace(/^\\/+/, "");
      }

      function loadCoverForCanvas(src) {
        if (!src) return null;
        if (loadedCoverImgs[src]) return loadedCoverImgs[src];
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () { drawCardStudioCanvas(); };
        img.src = src;
        loadedCoverImgs[src] = img;
        return img;
      }

      function drawCardStudioCanvas() {
        var canvas = container.querySelector("#ss-promo-canvas");
        if (!canvas) return;
        var bk = state.books.find(function (b) { return b.book_id === state.cardBookId; }) || state.books[0] || {};
        var coverSrc = resolveCoverSrc(bk.cover_path || bk.cover_url || "");
        var img = loadCoverForCanvas(coverSrc);
        renderPromoCanvas(canvas, {
          format: state.cardFormat,
          theme: state.cardTheme,
          eyebrow: state.cardEyebrow,
          bookTitle: bk.title || adapter.siteTitle || "Book Title",
          quote: state.cardQuote,
          authorName: adapter.authorName || adapter.siteTitle || "Author",
          footerUrl: state.cardFooterUrl,
          coverImg: img
        });
      }

      function updateComposeDynamicRegions() {
        var metersEl = container.querySelector("#ss-compose-meters");
        if (metersEl) {
          metersEl.innerHTML = state.selectedPlatforms.map(function (pid) {
            var txt = getEffectivePostText(pid);
            var max = limits[pid] || 300;
            var pct = Math.min(100, Math.round((txt.length / max) * 100));
            var cls = txt.length > max ? "is-over" : (pct >= 85 ? "is-warn" : "");
            return "<div class=\\"ss-meter " + cls + "\\">" +
              "<div style=\\"display:flex;justify-content:space-between;font-weight:600;\\"><span>" + esc(pid) + "</span><span>" + txt.length + " / " + max + "</span></div>" +
              "<div class=\\"ss-meter-bar\\"><div class=\\"ss-meter-fill\\" style=\\"width:" + pct + "%\\"></div></div>" +
              "</div>";
          }).join("");
        }
        var guardEl = container.querySelector("#ss-compose-guard");
        if (guardEl) {
          var g = state.spoilerResult;
          if (!g.checked) {
            guardEl.className = "ss-guard-box is-idle";
            guardEl.textContent = "Spoiler Guard: checks copy automatically against unpublished book embargoes as you type.";
          } else if (g.blocked) {
            guardEl.className = "ss-guard-box is-blocked";
            guardEl.innerHTML = "<strong>Blocked by Spoiler Guard:</strong> " + esc((g.hits || []).map(function (h) { return (h.term || h) + (h.book_id ? " (" + h.book_id + ")" : ""); }).join(", "));
          } else {
            guardEl.className = "ss-guard-box";
            guardEl.textContent = "Spoiler Guard: Clear — safe to schedule across selected channels.";
          }
        }
        var previewEl = container.querySelector("#ss-live-preview-card");
        if (previewEl) {
          previewEl.innerHTML = renderMockPlatformCard(state.previewPlatform);
        }
        var repGuardEl = container.querySelector("#ss-reply-guard");
        if (repGuardEl) {
          var rg = state.replySpoilerResult;
          if (!rg.checked) {
            repGuardEl.className = "ss-guard-box is-idle";
            repGuardEl.textContent = "Spoiler Guard ready.";
          } else if (rg.blocked) {
            repGuardEl.className = "ss-guard-box is-blocked";
            repGuardEl.innerHTML = "<strong>Blocked by Spoiler Guard:</strong> " + esc((rg.hits || []).map(function (h) { return h.term || h; }).join(", "));
          } else {
            repGuardEl.className = "ss-guard-box";
            repGuardEl.textContent = "Spoiler Guard: Clear.";
          }
        }
      }

      function renderMockPlatformCard(platId) {
        var meta = PLATFORMS.find(function (p) { return p.id === platId; }) || PLATFORMS[0];
        var max = limits[platId] || meta.limit || 300;
        var text = getEffectivePostText(platId);
        var initials = (adapter.authorName || "AU").slice(0, 2).toUpperCase();
        var handle = adapter.authorHandle || (platId === "bluesky" ? "author.bsky.social" : "@author");
        var avatarHtml = adapter.avatarUrl
          ? "<img class=\\"ss-mock-avatar\\" src=\\"" + esc(adapter.avatarUrl) + "\\" alt=\\"\\">"
          : "<div class=\\"ss-mock-avatar\\" aria-hidden=\\"true\\">" + esc(initials) + "</div>";
        var actionsMap = {
          bluesky: "<span>Reply</span><span>Repost</span><span>Like</span><span>Share</span>",
          x: "<span>Reply</span><span>Repost</span><span>Like</span><span>Bookmark</span>",
          threads: "<span>Like</span><span>Reply</span><span>Repost</span><span>Share</span>",
          facebook: "<span>Like</span><span>Comment</span><span>Share</span>",
          instagram: "<span>Like</span><span>Comment</span><span>Save</span>"
        };
        var imgHtml = state.mediaUrl
          ? "<img class=\\"ss-mock-media\\" src=\\"" + esc(state.mediaUrl) + "\\" alt=\\"Attached promo visual\\">"
          : (platId === "instagram" ? "<div class=\\"ss-mock-linkcard\\" style=\\"text-align:center;padding:2rem 1rem;border-style:dashed;\\">Instagram posts require a square/landscape image or Promo Card.</div>" : "");
        var linkCardHtml = (state.linkUrl && meta.supportsLinkCard)
          ? "<div class=\\"ss-mock-linkcard\\"><div style=\\"font-weight:700;color:var(--ss-ink);\\">" + esc(adapter.siteTitle || "Author Site") + "</div><div style=\\"color:var(--ss-muted);\\">" + esc(state.linkUrl) + "</div></div>"
          : "";
        return "<div class=\\"ss-mock-card\\">" +
          "<div class=\\"ss-mock-head\\">" + avatarHtml +
          "<div><div style=\\"font-weight:700;line-height:1.2;\\">" + esc(adapter.authorName || adapter.siteTitle || "Author") + "</div>" +
          "<div style=\\"font-size:0.82rem;color:var(--ss-muted);\\">" + esc(handle) + " &middot; " + esc(meta.label) + " Preview</div></div></div>" +
          (platId === "instagram" ? imgHtml : "") +
          "<p class=\\"ss-mock-body\\">" + formatRichPreview(text, max) + "</p>" +
          (platId !== "instagram" ? imgHtml : "") +
          linkCardHtml +
          "<div class=\\"ss-mock-actions\\">" + (actionsMap[platId] || "") + "</div>" +
          "</div>";
      }

      function renderComposeView() {
        var templates = buildPromoTemplates(
          state.books.find(function (b) { return b.book_id === state.selectedBookId; }) || state.books[0],
          adapter.siteUrl
        );
        var chanStatus = computeChannelStatus(state.settingsKeys, state.channelTestResults);
        var igNoMedia = state.selectedPlatforms.indexOf("instagram") !== -1 && !state.mediaUrl;
        var overrideHtml = state.overridePerChannel
          ? "<div style=\\"display:grid;gap:0.55rem;margin-bottom:0.75rem;\\">" + state.selectedPlatforms.map(function (pid) {
              var val = (state.overrides[pid] && state.overrides[pid].body) || "";
              return "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">" +
                esc(pid.toUpperCase()) + " custom copy (optional override)" +
                "<textarea rows=\\"2\\" data-override-plat=\\"" + esc(pid) + "\\" placeholder=\\"Leave blank to use main copy...\\">" + esc(val) + "</textarea></label>";
            }).join("") + "</div>"
          : "";

        return "<div class=\\"ss-split\\">" +
          "<div class=\\"ss-panel\\">" +
          "<span class=\\"ss-section-label\\">1. Select Channels (" + state.selectedPlatforms.length + ")</span>" +
          "<div class=\\"ss-chip-row\\">" +
          PLATFORMS.map(function (p) {
            var active = state.selectedPlatforms.indexOf(p.id) !== -1;
            var connected = chanStatus[p.id];
            return "<button type=\\"button\\" class=\\"ss-chip\\" data-toggle-plat=\\"" + p.id + "\\" aria-pressed=\\"" + (active ? "true" : "false") + "\\">" +
              "<span class=\\"ss-dot" + (connected ? " is-on" : "") + "\\"></span>" +
              esc(p.label) + " (" + (limits[p.id] || p.limit) + ")</button>";
          }).join("") +
          "</div>" +
          (igNoMedia ? "<div class=\\"ss-guard-box is-blocked\\" style=\\"background:var(--ss-warn-soft);color:var(--ss-warn);border-color:var(--ss-warn);\\">Instagram requires an attached image. Pick a book cover or create a Promo Card below.</div>" : "") +

          "<div class=\\"ss-tpl-strip\\">" +
          "<div class=\\"ss-tpl-top\\">" +
          "<label for=\\"ss-book-select\\" class=\\"sr-only\\">Book Context</label>" +
          "<select id=\\"ss-book-select\\" style=\\"flex:1 1 200px;\\">" +
          (state.books.length ? state.books.map(function (b) {
            return "<option value=\\"" + esc(b.book_id) + "\\"" + (b.book_id === state.selectedBookId ? " selected" : "") + ">" + esc(b.title) + " (" + esc(b.status) + ")</option>";
          }).join("") : "<option value=\\"\\">No books synced yet</option>") +
          "</select>" +
          (typeof adapter.aiDraft === "function" ? "<button type=\\"button\\" id=\\"ss-ai-draft-btn\\" class=\\"ss-btn ss-btn-sage\\">Draft with AI</button>" : "") +
          "</div>" +
          "<div class=\\"ss-chip-row\\" style=\\"margin-bottom:0;\\">" +
          templates.map(function (t) {
            return "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" style=\\"min-height:38px;padding:0.3rem 0.65rem;font-size:0.8rem;\\" data-tpl-id=\\"" + esc(t.id) + "\\">" + esc(t.label) + "</button>";
          }).join("") +
          "</div></div>" +

          "<label for=\\"ss-compose-body\\" class=\\"ss-section-label\\">2. Write Your Post</label>" +
          "<textarea id=\\"ss-compose-body\\" placeholder=\\"Share a spoiler-free teaser, quote, or chapter link...\\">" + esc(state.body) + "</textarea>" +
          "<div style=\\"display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:0.5rem;margin-top:0.45rem;\\">" +
          "<label style=\\"display:inline-flex;align-items:center;gap:0.45rem;font-size:0.86rem;font-weight:600;cursor:pointer;min-height:44px;\\">" +
          "<input type=\\"checkbox\\" id=\\"ss-override-toggle\\"" + (state.overridePerChannel ? " checked" : "") + "> Customize copy per channel</label>" +
          "</div>" +
          overrideHtml +
          "<div id=\\"ss-compose-meters\\" class=\\"ss-meters\\"></div>" +
          "<div id=\\"ss-compose-guard\\" class=\\"ss-guard-box is-idle\\" role=\\"status\\" aria-live=\\"polite\\"></div>" +

          "<span class=\\"ss-section-label\\">3. Media &amp; Link</span>" +
          "<div class=\\"ss-media-bar\\">" +
          (state.mediaUrl
            ? "<img class=\\"ss-media-thumb\\" src=\\"" + esc(state.mediaUrl) + "\\" alt=\\"Selected media\\">" +
              "<div style=\\"flex:1 1 160px;min-width:0;\\"><div style=\\"font-weight:600;font-size:0.86rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\\">Image attached</div>" +
              "<button type=\\"button\\" id=\\"ss-clear-media-btn\\" class=\\"ss-btn ss-btn-outline\\" style=\\"margin-top:0.3rem;min-height:36px;padding:0.25rem 0.6rem;font-size:0.78rem;\\">Remove</button></div>"
            : "<div style=\\"flex:1 1 180px;font-size:0.86rem;color:var(--ss-muted);\\">Attach a book cover, upload an image, or design a Promo Card.</div>") +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.4rem;\\">" +
          "<button type=\\"button\\" id=\\"ss-open-media-btn\\" class=\\"ss-btn ss-btn-outline\\">Pick Cover / Media</button>" +
          "<button type=\\"button\\" id=\\"ss-goto-cards-btn\\" class=\\"ss-btn ss-btn-outline\\">Create Promo Card</button>" +
          "<label class=\\"ss-btn ss-btn-outline\\" style=\\"margin:0;\\">Upload Image<input type=\\"file\\" id=\\"ss-file-upload\\" accept=\\"image/*\\" style=\\"display:none;\\"></label>" +
          "</div></div>" +
          "<label style=\\"display:grid;gap:0.25rem;margin-bottom:0.85rem;font-size:0.84rem;font-weight:600;\\">Link URL (optional — becomes rich link card on Bluesky/Facebook)" +
          "<input type=\\"url\\" id=\\"ss-link-url\\" value=\\"" + esc(state.linkUrl) + "\\" placeholder=\\"https://...\\"></label>" +

          "<div class=\\"ss-sched-box\\">" +
          "<span class=\\"ss-section-label\\">4. Schedule</span>" +
          "<div class=\\"ss-chip-row\\" style=\\"margin-bottom:0.55rem;\\">" +
          [
            { id: "now", label: "Post Now" },
            { id: "slot", label: "Next Free Slot (" + formatFriendlyTime(nextFreeSlotIso(state.posts)) + ")" },
            { id: "custom", label: "Pick Date & Time" },
            { id: "draft", label: "Save as Draft" }
          ].map(function (m) {
            var active = state.scheduleMode === m.id;
            return "<button type=\\"button\\" class=\\"ss-chip\\" data-sched-mode=\\"" + m.id + "\\" aria-pressed=\\"" + (active ? "true" : "false") + "\\">" + esc(m.label) + "</button>";
          }).join("") +
          "</div>" +
          (state.scheduleMode === "custom"
            ? "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Local Publish Date &amp; Time<input type=\\"datetime-local\\" id=\\"ss-custom-dt\\" value=\\"" + esc(state.customDateTime) + "\\"></label>"
            : "") +
          "</div>" +

          "<div class=\\"ss-compose-actions\\">" +
          "<button type=\\"button\\" id=\\"ss-save-draft-btn\\" class=\\"ss-btn ss-btn-outline\\">Save Draft</button>" +
          "<button type=\\"button\\" id=\\"ss-submit-compose-btn\\" class=\\"ss-btn\\">" +
          (state.scheduleMode === "now" ? "Publish Now" : (state.scheduleMode === "draft" ? "Save Draft" : "Schedule to " + state.selectedPlatforms.length + " Channel" + (state.selectedPlatforms.length === 1 ? "" : "s"))) +
          "</button></div>" +
          "</div>" +

          "<div class=\\"ss-panel\\">" +
          "<span class=\\"ss-section-label\\">Live Channel Preview</span>" +
          "<div class=\\"ss-preview-tabs\\">" +
          PLATFORMS.map(function (p) {
            var active = state.previewPlatform === p.id;
            return "<button type=\\"button\\" class=\\"ss-chip\\" data-preview-plat=\\"" + p.id + "\\" aria-pressed=\\"" + (active ? "true" : "false") + "\\">" + esc(p.label) + "</button>";
          }).join("") +
          "</div>" +
          "<div id=\\"ss-live-preview-card\\">" + renderMockPlatformCard(state.previewPlatform) + "</div>" +
          "</div>" +
          "</div>";
      }

      function renderCalendarView() {
        var cur = new Date(state.calCursor.getTime());
        var cells = [];
        var heading = "";
        if (state.calMode === "week") {
          var start = new Date(cur.getTime());
          start.setDate(start.getDate() - start.getDay());
          heading = "Week of " + start.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
          for (var w = 0; w < 7; w += 1) {
            cells.push({ date: new Date(start.getFullYear(), start.getMonth(), start.getDate() + w), inMonth: true });
          }
        } else {
          var y = cur.getFullYear();
          var m = cur.getMonth();
          heading = cur.toLocaleDateString(undefined, { month: "long", year: "numeric" });
          var first = new Date(y, m, 1);
          var gridStart = new Date(y, m, 1 - first.getDay());
          for (var c = 0; c < 42; c += 1) {
            var d = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate() + c);
            cells.push({ date: d, inMonth: d.getMonth() === m });
          }
        }

        var postsByDay = {};
        state.posts.forEach(function (p) {
          var d = new Date(p.post_at || Date.now());
          var k = formatDayKey(d);
          if (!postsByDay[k]) postsByDay[k] = [];
          postsByDay[k].push(p);
        });
        var todayKey = formatDayKey(new Date());

        return "<div class=\\"ss-panel\\">" +
          "<div class=\\"ss-cal-head\\">" +
          "<div style=\\"display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;\\">" +
          "<button type=\\"button\\" id=\\"ss-cal-prev\\" class=\\"ss-btn ss-btn-outline\\" aria-label=\\"Previous\\">&larr;</button>" +
          "<button type=\\"button\\" id=\\"ss-cal-today\\" class=\\"ss-btn ss-btn-outline\\">Today</button>" +
          "<button type=\\"button\\" id=\\"ss-cal-next\\" class=\\"ss-btn ss-btn-outline\\" aria-label=\\"Next\\">&rarr;</button>" +
          "<h3 style=\\"margin:0 0 0 0.4rem;font-family:var(--ss-serif);\\">" + esc(heading) + "</h3>" +
          "</div>" +
          "<div class=\\"ss-subnav\\">" +
          "<button type=\\"button\\" class=\\"ss-subnav-btn" + (state.calMode === "month" ? " is-active" : "") + "\\" data-cal-mode=\\"month\\">Month</button>" +
          "<button type=\\"button\\" class=\\"ss-subnav-btn" + (state.calMode === "week" ? " is-active" : "") + "\\" data-cal-mode=\\"week\\">Week</button>" +
          "</div>" +
          "</div>" +
          "<p style=\\"margin:0 0 0.75rem;font-size:0.84rem;color:var(--ss-muted);\\">Drag scheduled or draft chips between days to reschedule, click a chip to edit or publish, or click <strong>+</strong> to compose for that day.</p>" +
          "<div class=\\"ss-cal-grid\\">" +
          ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(function (dow) {
            return "<div class=\\"ss-cal-dow\\">" + dow + "</div>";
          }).join("") +
          cells.map(function (cell) {
            var k = formatDayKey(cell.date);
            var list = (postsByDay[k] || []).slice().sort(function (a, b) {
              return String(a.post_at || "").localeCompare(String(b.post_at || ""));
            });
            var cls = "ss-cal-cell" + (cell.inMonth ? "" : " is-out") + (k === todayKey ? " is-today" : "");
            return "<div class=\\"" + cls + "\\" data-cal-day=\\"" + esc(k) + "\\">" +
              "<div class=\\"ss-cal-daytop\\"><span class=\\"ss-cal-num\\">" + cell.date.getDate() + "</span>" +
              "<button type=\\"button\\" class=\\"ss-cal-add\\" data-cal-add=\\"" + esc(k) + "\\" aria-label=\\"Schedule post on " + esc(k) + "\\">+</button></div>" +
              list.map(function (p) {
                var pCls = "ss-cal-chip" + (p.status === "posted" ? " is-posted" : p.status === "failed" ? " is-failed" : p.status === "draft" ? " is-draft" : "");
                var draggable = p.status !== "posted" ? " draggable=\\"true\\"" : "";
                var snippet = String(p.body || "").slice(0, 42);
                var tm = new Date(p.post_at || Date.now()).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
                return "<button type=\\"button\\" class=\\"" + pCls + "\\" data-open-post=\\"" + esc(p.id) + "\\"" + draggable + ">" +
                  "<strong style=\\"text-transform:uppercase;\\">" + esc(p.platform) + "</strong> &middot; " + esc(tm) +
                  "<div style=\\"white-space:nowrap;overflow:hidden;text-overflow:ellipsis;\\">" + esc(snippet) + "</div></button>";
              }).join("") +
              "</div>";
          }).join("") +
          "</div></div>";
      }

      function renderQueueView() {
        var filtered = state.posts.filter(function (p) {
          if (state.queueStatusFilter !== "all" && p.status !== state.queueStatusFilter) return false;
          if (state.queuePlatFilter !== "all" && p.platform !== state.queuePlatFilter) return false;
          if (state.queueSearch && String(p.body || "").toLowerCase().indexOf(state.queueSearch.toLowerCase()) === -1) return false;
          return true;
        });

        return "<div class=\\"ss-panel\\">" +
          "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.75rem;margin-bottom:0.85rem;align-items:center;\\">" +
          "<div class=\\"ss-chip-row\\" style=\\"margin:0;\\">" +
          ["all", "queued", "draft", "posted", "failed"].map(function (st) {
            var active = state.queueStatusFilter === st;
            var lbl = st === "all" ? "All" : (st === "queued" ? "Scheduled" : st.charAt(0).toUpperCase() + st.slice(1));
            return "<button type=\\"button\\" class=\\"ss-chip\\" data-q-status=\\"" + st + "\\" aria-pressed=\\"" + (active ? "true" : "false") + "\\">" + lbl + "</button>";
          }).join("") +
          "</div>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;align-items:center;flex:1 1 260px;justify-content:flex-end;\\">" +
          "<select id=\\"ss-q-plat\\" aria-label=\\"Filter by platform\\" style=\\"width:auto;min-width:140px;\\">" +
          "<option value=\\"all\\">All Platforms</option>" +
          PLATFORMS.map(function (p) { return "<option value=\\"" + p.id + "\\"" + (state.queuePlatFilter === p.id ? " selected" : "") + ">" + esc(p.label) + "</option>"; }).join("") +
          "</select>" +
          "<input type=\\"search\\" id=\\"ss-q-search\\" value=\\"" + esc(state.queueSearch) + "\\" placeholder=\\"Search copy...\\" aria-label=\\"Search posts\\" style=\\"max-width:220px;\\">" +
          "</div></div>" +
          (filtered.length ? filtered.map(function (p) {
            var badgeCls = "ss-badge" + (p.status === "posted" ? " is-posted" : p.status === "failed" ? " is-failed" : "");
            return "<div class=\\"ss-q-card\\">" +
              "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.5rem;align-items:center;\\">" +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.4rem;align-items:center;\\">" +
              "<span class=\\"ss-badge\\">" + esc(p.platform) + "</span>" +
              "<span class=\\"" + badgeCls + "\\">" + esc(p.status === "queued" ? "scheduled" : p.status) + "</span>" +
              "<span style=\\"font-size:0.84rem;color:var(--ss-muted);\\">" + esc(formatFriendlyTime(p.post_at)) + "</span>" +
              "</div>" +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.4rem;\\">" +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" style=\\"min-height:38px;padding:0.3rem 0.65rem;font-size:0.8rem;\\" data-open-post=\\"" + esc(p.id) + "\\">Edit</button>" +
              (p.status !== "posted" ? "<button type=\\"button\\" class=\\"ss-btn\\" style=\\"min-height:38px;padding:0.3rem 0.65rem;font-size:0.8rem;\\" data-publish-now=\\"" + esc(p.id) + "\\">Publish Now</button>" : "") +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" style=\\"min-height:38px;padding:0.3rem 0.65rem;font-size:0.8rem;\\" data-dup-post=\\"" + esc(p.id) + "\\">Duplicate</button>" +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-danger\\" style=\\"min-height:38px;padding:0.3rem 0.65rem;font-size:0.8rem;\\" data-del-post=\\"" + esc(p.id) + "\\">Delete</button>" +
              "</div></div>" +
              "<div class=\\"ss-q-main\\">" +
              (p.media_url ? "<img class=\\"ss-media-thumb\\" src=\\"" + esc(p.media_url) + "\\" alt=\\"\\">" : "") +
              "<div style=\\"flex:1 1 200px;min-width:0;\\"><p style=\\"margin:0;white-space:pre-wrap;\\">" + esc(p.body) + "</p>" +
              (p.link_url ? "<div style=\\"font-size:0.82rem;color:var(--ss-muted);margin-top:0.35rem;word-break:break-all;\\">Link: " + esc(p.link_url) + "</div>" : "") +
              (p.error ? "<div class=\\"ss-guard-box is-blocked\\" style=\\"margin:0.5rem 0 0;\\">" + esc(p.error) + "</div>" : "") +
              "</div></div></div>";
          }).join("") : "<p style=\\"color:var(--ss-muted);\\">No social posts match the current filter.</p>") +
          "</div>";
      }

      function renderInboxView() {
        var items = state.replies.filter(function (r) {
          if (state.replyStatusFilter === "all") return true;
          if (state.replyStatusFilter === "open") return r.status === "new" || r.status === "held";
          return r.status === state.replyStatusFilter;
        });
        var selected = state.replies.find(function (r) { return r.id === state.selectedReplyId; }) || items[0] || null;
        if (selected && state.selectedReplyId !== selected.id) {
          state.selectedReplyId = selected.id;
          state.replyDraftText = selected.reply_text || "";
        }

        return "<div class=\\"ss-panel\\">" +
          "<div class=\\"ss-chip-row\\" style=\\"margin-bottom:0.85rem;\\">" +
          [
            { id: "all", label: "All" },
            { id: "open", label: "Needs Review" },
            { id: "approved", label: "Approved" },
            { id: "posted", label: "Posted" },
            { id: "held", label: "Held" },
            { id: "skipped", label: "Skipped" }
          ].map(function (f) {
            return "<button type=\\"button\\" class=\\"ss-chip\\" data-rep-filter=\\"" + f.id + "\\" aria-pressed=\\"" + (state.replyStatusFilter === f.id ? "true" : "false") + "\\">" + f.label + "</button>";
          }).join("") +
          "</div>" +
          "<div class=\\"ss-inbox-grid\\">" +
          "<div>" + (items.length ? items.map(function (r) {
            var isSel = selected && selected.id === r.id;
            return "<button type=\\"button\\" class=\\"ss-inbox-item" + (isSel ? " is-selected" : "") + "\\" data-sel-reply=\\"" + esc(r.id) + "\\">" +
              "<div style=\\"display:flex;justify-content:space-between;align-items:center;gap:0.4rem;width:100%;\\">" +
              "<strong>" + esc(r.author_name || r.author_handle || "Reader") + "</strong>" +
              "<span class=\\"ss-badge\\">" + esc(r.platform || "bluesky") + " &middot; " + esc(r.status) + "</span></div>" +
              "<div style=\\"font-size:0.84rem;color:var(--ss-muted);\\">" + esc(r.author_handle || "") + " &middot; " + esc(formatFriendlyTime(r.received_at)) + "</div>" +
              "<div style=\\"font-size:0.88rem;line-height:1.35;\\">" + esc(String(r.text || "").slice(0, 120)) + "</div>" +
              "</button>";
          }).join("") : "<p style=\\"color:var(--ss-muted);\\">No reader replies in this view.</p>") + "</div>" +

          "<div class=\\"ss-panel\\" style=\\"background:var(--ss-surface-alt);\\">" +
          (selected
            ? "<div style=\\"display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.65rem;\\">" +
              "<div><strong style=\\"font-size:1.02rem;\\">" + esc(selected.author_name || selected.author_handle) + "</strong> " +
              "<span style=\\"color:var(--ss-muted);font-size:0.86rem;\\">" + esc(selected.author_handle || "") + "</span></div>" +
              "<span class=\\"ss-badge" + (selected.status === "posted" ? " is-posted" : selected.status === "failed" ? " is-failed" : "") + "\\">" + esc(selected.status) + "</span>" +
              "</div>" +
              "<div style=\\"background:var(--ss-surface);border:1px solid var(--ss-border);border-radius:10px;padding:0.85rem;margin-bottom:0.85rem;\\">" +
              "<p style=\\"margin:0;white-space:pre-wrap;\\">" + esc(selected.text || "") + "</p>" +
              "</div>" +
              "<label for=\\"ss-reply-text\\" class=\\"ss-section-label\\">Your Reply (checked against Spoiler Guard)</label>" +
              "<textarea id=\\"ss-reply-text\\" rows=\\"3\\" placeholder=\\"Write a warm, spoiler-free response...\\">" + esc(state.replyDraftText) + "</textarea>" +
              "<div style=\\"display:flex;justify-content:space-between;font-size:0.8rem;color:var(--ss-muted);margin:0.3rem 0;\\">" +
              "<span>" + esc(selected.platform || "bluesky") + " reply</span><span>" + (state.replyDraftText || "").length + " / 300</span></div>" +
              "<div id=\\"ss-reply-guard\\" class=\\"ss-guard-box is-idle\\">Spoiler Guard ready.</div>" +
              (selected.error ? "<div class=\\"ss-guard-box is-blocked\\">" + esc(selected.error) + "</div>" : "") +
              "<div style=\\"display:flex;flex-wrap:wrap;gap:0.45rem;\\">" +
              "<button type=\\"button\\" class=\\"ss-btn\\" data-rep-action=\\"send_now\\">Approve &amp; Send Now</button>" +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-sage\\" data-rep-action=\\"approve\\">Queue Reply</button>" +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" data-rep-action=\\"hold\\">Hold</button>" +
              "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" data-rep-action=\\"skip\\">Skip</button>" +
              "</div>"
            : "<p style=\\"color:var(--ss-muted);\\">Select a reader reply from the list to respond.</p>") +
          "</div></div></div>";
      }

      function renderCardsView() {
        return "<div class=\\"ss-card-studio\\">" +
          "<div class=\\"ss-panel\\">" +
          "<h3 style=\\"margin:0 0 0.75rem;\\">Book Promo &amp; Quote Card Studio</h3>" +
          "<div style=\\"display:grid;gap:0.7rem;\\">" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Book" +
          "<select id=\\"ss-card-book\\">" + state.books.map(function (b) {
            return "<option value=\\"" + esc(b.book_id) + "\\"" + (b.book_id === state.cardBookId ? " selected" : "") + ">" + esc(b.title) + "</option>";
          }).join("") + "</select></label>" +
          "<div style=\\"display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;\\">" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Format" +
          "<select id=\\"ss-card-format\\"><option value=\\"square\\"" + (state.cardFormat === "square" ? " selected" : "") + ">Square 1080x1080 (IG)</option>" +
          "<option value=\\"landscape\\"" + (state.cardFormat === "landscape" ? " selected" : "") + ">Landscape 1200x675</option></select></label>" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Theme" +
          "<select id=\\"ss-card-theme\\">" +
          [["cream", "Editorial Cream"], ["harbor", "Midnight Harbor"], ["linen", "Warm Linen"], ["dark", "Dramatic Dark"]].map(function (t) {
            return "<option value=\\"" + t[0] + "\\"" + (state.cardTheme === t[0] ? " selected" : "") + ">" + t[1] + "</option>";
          }).join("") +
          "</select></label></div>" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Eyebrow<input type=\\"text\\" id=\\"ss-card-eyebrow\\" value=\\"" + esc(state.cardEyebrow) + "\\"></label>" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Quote / Hook Text<textarea id=\\"ss-card-quote\\" rows=\\"3\\">" + esc(state.cardQuote) + "</textarea></label>" +
          "<label style=\\"display:grid;gap:0.25rem;font-size:0.84rem;font-weight:600;\\">Footer Site / URL<input type=\\"text\\" id=\\"ss-card-footer\\" value=\\"" + esc(state.cardFooterUrl) + "\\"></label>" +
          "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.25rem;\\">" +
          "<button type=\\"button\\" id=\\"ss-card-attach-btn\\" class=\\"ss-btn\\">Attach to New Post</button>" +
          "<button type=\\"button\\" id=\\"ss-card-download-btn\\" class=\\"ss-btn ss-btn-outline\\">Download PNG</button>" +
          "</div></div></div>" +
          "<div class=\\"ss-canvas-wrap\\">" +
          "<span class=\\"ss-section-label\\">Live Graphic Preview</span>" +
          "<canvas id=\\"ss-promo-canvas\\"></canvas>" +
          "</div></div>";
      }

      function renderModals() {
        if (state.modalMediaOpen) {
          return "<div class=\\"ss-modal-backdrop\\" role=\\"dialog\\" aria-modal=\\"true\\" aria-label=\\"Choose image or cover\\">" +
            "<div class=\\"ss-modal\\">" +
            "<div style=\\"display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;\\">" +
            "<h3 style=\\"margin:0;\\">Book Covers &amp; Uploaded Media</h3>" +
            "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" data-close-modal=\\"1\\">Close</button></div>" +
            "<div class=\\"ss-media-grid\\">" +
            (state.media.length ? state.media.map(function (m) {
              return "<button type=\\"button\\" class=\\"ss-media-tile\\" data-pick-media=\\"" + esc(m.url) + "\\">" +
                "<img src=\\"" + esc(m.url) + "\\" alt=\\"" + esc(m.label || m.key) + "\\">" +
                "<span style=\\"font-size:0.78rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;\\">" + esc(m.label || m.key) + "</span></button>";
            }).join("") : "<p style=\\"color:var(--ss-muted);\\">No images found yet. Upload an image or create a Promo Card.</p>") +
            "</div></div></div>";
        }
        if (state.modalChannel) {
          var plat = state.modalChannel;
          var meta = PLATFORMS.find(function (p) { return p.id === plat; }) || PLATFORMS[0];
          var testRes = state.channelTestResults[plat];
          var fieldsHtml = "";
          if (plat === "bluesky") {
            fieldsHtml = "<label style=\\"display:grid;gap:0.25rem;\\">Bluesky Handle<input type=\\"text\\" name=\\"bluesky_handle\\" placeholder=\\"yourname.bsky.social\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">App Password<input type=\\"password\\" name=\\"bluesky_app_password\\" placeholder=\\"xxxx-xxxx-xxxx-xxxx\\"></label>";
          } else if (plat === "x") {
            fieldsHtml = "<label style=\\"display:grid;gap:0.25rem;\\">API Key<input type=\\"password\\" name=\\"x_api_key\\" placeholder=\\"Consumer Key\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">API Secret<input type=\\"password\\" name=\\"x_api_secret\\" placeholder=\\"Consumer Secret\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">Access Token<input type=\\"password\\" name=\\"x_access_token\\" placeholder=\\"Access Token\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">Access Secret<input type=\\"password\\" name=\\"x_access_secret\\" placeholder=\\"Access Secret\\"></label>";
          } else if (plat === "threads") {
            fieldsHtml = "<label style=\\"display:grid;gap:0.25rem;\\">Threads User ID<input type=\\"text\\" name=\\"threads_user_id\\" placeholder=\\"Threads User ID\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">Threads Access Token<input type=\\"password\\" name=\\"threads_access_token\\" placeholder=\\"Access Token\\"></label>";
          } else if (plat === "facebook") {
            fieldsHtml = "<label style=\\"display:grid;gap:0.25rem;\\">Facebook Page ID<input type=\\"text\\" name=\\"meta_page_id\\" placeholder=\\"Page ID\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">Meta Access Token<input type=\\"password\\" name=\\"meta_access_token\\" placeholder=\\"Graph API Token\\"></label>";
          } else if (plat === "instagram") {
            fieldsHtml = "<label style=\\"display:grid;gap:0.25rem;\\">Instagram Business Account ID<input type=\\"text\\" name=\\"ig_user_id\\" placeholder=\\"1784...\\"></label>" +
              "<label style=\\"display:grid;gap:0.25rem;\\">Meta Access Token<input type=\\"password\\" name=\\"meta_access_token\\" placeholder=\\"Graph API Token\\"></label>";
          }
          return "<div class=\\"ss-modal-backdrop\\" role=\\"dialog\\" aria-modal=\\"true\\" aria-label=\\"Connect " + esc(meta.label) + "\\">" +
            "<div class=\\"ss-modal\\">" +
            "<div style=\\"display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;\\">" +
            "<h3 style=\\"margin:0;\\">" + esc(meta.label) + " Connection</h3>" +
            "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" data-close-modal=\\"1\\">Close</button></div>" +
            "<p style=\\"color:var(--ss-muted);font-size:0.88rem;margin-top:0;\\">" + esc(meta.hint) + "</p>" +
            (testRes ? "<div class=\\"ss-guard-box" + (testRes.ok ? "" : " is-blocked") + "\\">" + (testRes.ok ? "Connected as " + esc(testRes.account) : esc(testRes.error || "Connection failed")) + "</div>" : "") +
            "<form id=\\"ss-chan-form\\" style=\\"display:grid;gap:0.7rem;\\">" + fieldsHtml +
            "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;margin-top:0.25rem;\\">" +
            "<button type=\\"submit\\" class=\\"ss-btn\\">Save Credentials</button>" +
            "<button type=\\"button\\" id=\\"ss-test-chan-btn\\" class=\\"ss-btn ss-btn-sage\\">Test Connection</button>" +
            "</div></form></div></div>";
        }
        if (state.modalPostId) {
          var post = state.posts.find(function (p) { return p.id === state.modalPostId; });
          if (!post) return "";
          return "<div class=\\"ss-modal-backdrop\\" role=\\"dialog\\" aria-modal=\\"true\\" aria-label=\\"Edit social post\\">" +
            "<div class=\\"ss-modal\\">" +
            "<div style=\\"display:flex;justify-content:space-between;align-items:center;margin-bottom:0.65rem;\\">" +
            "<h3 style=\\"margin:0;\\">Edit Social Post</h3>" +
            "<button type=\\"button\\" class=\\"ss-btn ss-btn-outline\\" data-close-modal=\\"1\\">Close</button></div>" +
            "<form id=\\"ss-edit-post-form\\" style=\\"display:grid;gap:0.7rem;\\">" +
            "<div style=\\"display:grid;grid-template-columns:1fr 1fr;gap:0.6rem;\\">" +
            "<label style=\\"display:grid;gap:0.25rem;\\">Platform<select name=\\"platform\\">" +
            PLATFORMS.map(function (pl) { return "<option value=\\"" + pl.id + "\\"" + (post.platform === pl.id ? " selected" : "") + ">" + esc(pl.label) + "</option>"; }).join("") +
            "</select></label>" +
            "<label style=\\"display:grid;gap:0.25rem;\\">Status<select name=\\"status\\">" +
            ["queued", "draft", "dismissed", "canceled"].map(function (st) { return "<option value=\\"" + st + "\\"" + (post.status === st ? " selected" : "") + ">" + esc(st) + "</option>"; }).join("") +
            "</select></label></div>" +
            "<label style=\\"display:grid;gap:0.25rem;\\">Copy<textarea name=\\"body\\" rows=\\"4\\" required>" + esc(post.body) + "</textarea></label>" +
            "<label style=\\"display:grid;gap:0.25rem;\\">Local Publish Date &amp; Time<input type=\\"datetime-local\\" name=\\"post_at_local\\" value=\\"" + esc(toLocalInputVal(post.post_at)) + "\\"></label>" +
            "<label style=\\"display:grid;gap:0.25rem;\\">Link URL<input type=\\"url\\" name=\\"link_url\\" value=\\"" + esc(post.link_url || "") + "\\"></label>" +
            "<div style=\\"display:flex;flex-wrap:wrap;justify-content:space-between;gap:0.5rem;margin-top:0.35rem;\\">" +
            "<button type=\\"button\\" class=\\"ss-btn ss-btn-danger\\" data-del-post=\\"" + esc(post.id) + "\\">Delete</button>" +
            "<div style=\\"display:flex;flex-wrap:wrap;gap:0.5rem;\\">" +
            (post.status !== "posted" ? "<button type=\\"button\\" class=\\"ss-btn ss-btn-sage\\" data-publish-now=\\"" + esc(post.id) + "\\">Publish Now</button>" : "") +
            "<button type=\\"submit\\" class=\\"ss-btn\\">Save Changes</button>" +
            "</div></div></form></div></div>";
        }
        return "";
      }

      function render() {
        var chanStatus = computeChannelStatus(state.settingsKeys, state.channelTestResults);
        var openRepliesCount = state.replies.filter(function (r) { return r.status === "new" || r.status === "held"; }).length;
        var viewHtml = "";
        if (state.view === "compose") viewHtml = renderComposeView();
        else if (state.view === "calendar") viewHtml = renderCalendarView();
        else if (state.view === "queue") viewHtml = renderQueueView();
        else if (state.view === "inbox") viewHtml = renderInboxView();
        else if (state.view === "cards") viewHtml = renderCardsView();

        container.innerHTML = "<div class=\\"ss-root\\">" +
          (isDemo ? "<div class=\\"ss-sandbox-bar\\"><span><strong>Interactive Demo Sandbox:</strong> Compose, drag-reschedule on the calendar, create Promo Cards, and reply to readers right in your browser while live D1 stays protected.</span><button type=\\"button\\" id=\\"ss-reset-sandbox-btn\\" class=\\"ss-btn ss-btn-outline\\" style=\\"min-height:38px;padding:0.25rem 0.65rem;\\">Reset Sandbox</button></div>" : "") +
          (state.toastMsg ? "<div class=\\"ss-toast-bar" + (state.toastErr ? " is-err" : "") + "\\" role=\\"status\\">" + esc(state.toastMsg) + "</div>" : "") +
          "<div class=\\"ss-topbar\\">" +
          "<div class=\\"ss-subnav\\" role=\\"tablist\\" aria-label=\\"Social Studio Views\\">" +
          [
            { id: "compose", label: "Compose" },
            { id: "calendar", label: "Calendar" },
            { id: "queue", label: "Queue & Drafts" },
            { id: "inbox", label: "Inbox", count: openRepliesCount },
            { id: "cards", label: "Promo Cards" }
          ].map(function (v) {
            var active = state.view === v.id;
            return "<button type=\\"button\\" class=\\"ss-subnav-btn" + (active ? " is-active" : "") + "\\" role=\\"tab\\" aria-selected=\\"" + (active ? "true" : "false") + "\\" data-ss-view=\\"" + v.id + "\\">" +
              esc(v.label) + (v.count ? "<span class=\\"ss-count-pill\\">" + v.count + "</span>" : "") + "</button>";
          }).join("") +
          "</div>" +
          "<div class=\\"ss-channel-bar\\" aria-label=\\"Connected channels\\">" +
          PLATFORMS.map(function (p) {
            return "<button type=\\"button\\" class=\\"ss-chan-pill\\" data-open-chan=\\"" + p.id + "\\"><span class=\\"ss-dot" + (chanStatus[p.id] ? " is-on" : "") + "\\"></span>" + esc(p.label) + "</button>";
          }).join("") +
          "</div></div>" +
          viewHtml +
          renderModals() +
          "</div>";

        if (state.view === "compose") updateComposeDynamicRegions();
        if (state.view === "inbox") updateComposeDynamicRegions();
        if (state.view === "cards") drawCardStudioCanvas();
      }

      async function handleAction(fn) {
        try {
          await fn();
        } catch (err) {
          notify(err && err.message ? err.message : String(err), true);
        }
      }

      container.addEventListener("input", function (e) {
        var t = e.target;
        if (!t) return;
        if (t.id === "ss-compose-body") {
          state.body = t.value;
          updateComposeDynamicRegions();
          scheduleSpoilerCheck(state.body, "compose");
          return;
        }
        var overPlat = t.getAttribute("data-override-plat");
        if (overPlat) {
          if (!state.overrides[overPlat]) state.overrides[overPlat] = {};
          state.overrides[overPlat].body = t.value;
          updateComposeDynamicRegions();
          return;
        }
        if (t.id === "ss-link-url") {
          state.linkUrl = t.value;
          updateComposeDynamicRegions();
          return;
        }
        if (t.id === "ss-q-search") {
          state.queueSearch = t.value;
          render();
          var sIn = container.querySelector("#ss-q-search");
          if (sIn) { sIn.focus(); sIn.setSelectionRange(sIn.value.length, sIn.value.length); }
          return;
        }
        if (t.id === "ss-reply-text") {
          state.replyDraftText = t.value;
          scheduleSpoilerCheck(t.value, "reply");
          return;
        }
        if (t.id === "ss-card-eyebrow") { state.cardEyebrow = t.value; drawCardStudioCanvas(); return; }
        if (t.id === "ss-card-quote") { state.cardQuote = t.value; drawCardStudioCanvas(); return; }
        if (t.id === "ss-card-footer") { state.cardFooterUrl = t.value; drawCardStudioCanvas(); return; }
      });

      container.addEventListener("change", function (e) {
        var t = e.target;
        if (!t) return;
        if (t.id === "ss-book-select") { state.selectedBookId = t.value; render(); return; }
        if (t.id === "ss-override-toggle") { state.overridePerChannel = Boolean(t.checked); render(); return; }
        if (t.id === "ss-custom-dt") { state.customDateTime = t.value; return; }
        if (t.id === "ss-q-plat") { state.queuePlatFilter = t.value; render(); return; }
        if (t.id === "ss-card-book") {
          state.cardBookId = t.value;
          var bk = state.books.find(function (b) { return b.book_id === t.value; });
          if (bk && bk.blurb) state.cardQuote = String(bk.blurb).split(".")[0].trim() + ".";
          render();
          return;
        }
        if (t.id === "ss-card-format") { state.cardFormat = t.value; drawCardStudioCanvas(); return; }
        if (t.id === "ss-card-theme") { state.cardTheme = t.value; drawCardStudioCanvas(); return; }
        if (t.id === "ss-file-upload" && t.files && t.files[0]) {
          var f = t.files[0];
          handleAction(async function () {
            var buf = await f.arrayBuffer();
            var bytes = new Uint8Array(buf);
            var bin = "";
            for (var i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
            var b64 = btoa(bin);
            if (isDemo) {
              state.mediaUrl = "data:" + (f.type || "image/png") + ";base64," + b64;
              saveSandbox();
              notify("Image attached in Demo Sandbox.");
            } else {
              var up = await adapter.uploadMedia({
                key: "social/" + Date.now() + "-" + String(f.name || "image.png").replace(/[^a-zA-Z0-9._-]/g, "-"),
                content_type: f.type || "image/png",
                data_base64: b64
              });
              state.mediaUrl = up.url;
              await hydrate(false);
              notify("Image uploaded and attached.");
            }
          });
        }
      });

      container.addEventListener("dragstart", function (e) {
        var chip = e.target.closest("[data-open-post][draggable='true']");
        if (chip && e.dataTransfer) {
          e.dataTransfer.setData("text/plain", chip.getAttribute("data-open-post"));
        }
      });
      container.addEventListener("dragover", function (e) {
        var cell = e.target.closest("[data-cal-day]");
        if (cell) { e.preventDefault(); cell.classList.add("is-drop"); }
      });
      container.addEventListener("dragleave", function (e) {
        var cell = e.target.closest("[data-cal-day]");
        if (cell) cell.classList.remove("is-drop");
      });
      container.addEventListener("drop", function (e) {
        var cell = e.target.closest("[data-cal-day]");
        if (!cell) return;
        e.preventDefault();
        cell.classList.remove("is-drop");
        var postId = e.dataTransfer ? e.dataTransfer.getData("text/plain") : "";
        var dayStr = cell.getAttribute("data-cal-day");
        if (!postId || !dayStr) return;
        handleAction(async function () {
          var existing = state.posts.find(function (p) { return p.id === postId; });
          if (!existing) return;
          var oldDate = new Date(existing.post_at || Date.now());
          var parts = dayStr.split("-").map(Number);
          var nextDate = new Date(parts[0], parts[1] - 1, parts[2], oldDate.getHours(), oldDate.getMinutes(), 0, 0);
          var nextIso = nextDate.toISOString();
          if (isDemo) {
            existing.post_at = nextIso;
            saveSandbox();
            notify("Rescheduled in Sandbox to " + formatFriendlyTime(nextIso) + ".");
          } else {
            await adapter.updatePost(postId, { post_at: nextIso });
            await hydrate(false);
            notify("Post rescheduled to " + formatFriendlyTime(nextIso) + ".");
          }
        });
      });

      container.addEventListener("submit", function (e) {
        var form = e.target;
        if (!form) return;
        e.preventDefault();
        if (form.id === "ss-edit-post-form" && state.modalPostId) {
          handleAction(async function () {
            var fd = new FormData(form);
            var payload = {
              platform: fd.get("platform"),
              status: fd.get("status"),
              body: String(fd.get("body") || "").trim(),
              post_at: localInputToIso(fd.get("post_at_local")),
              link_url: String(fd.get("link_url") || "").trim() || null
            };
            if (isDemo) {
              if (payload.status === "queued") {
                var sp = await adapter.checkSpoilers(payload.body);
                if (sp.blocked) throw new Error("Spoiler guard blocked this post: " + (sp.hits || []).map(function (h) { return h.term; }).join(", "));
              }
              var p = state.posts.find(function (x) { return x.id === state.modalPostId; });
              if (p) Object.assign(p, payload);
              state.modalPostId = null;
              saveSandbox();
              notify("Post updated in Demo Sandbox.");
            } else {
              await adapter.updatePost(state.modalPostId, payload);
              state.modalPostId = null;
              await hydrate(false);
              notify("Post updated.");
            }
          });
        } else if (form.id === "ss-chan-form" && state.modalChannel) {
          handleAction(async function () {
            var fd = new FormData(form);
            var vals = {};
            fd.forEach(function (v, k) { if (String(v).trim()) vals[k] = String(v).trim(); });
            if (isDemo) {
              state.channelTestResults[state.modalChannel] = { ok: true, platform: state.modalChannel, account: "Demo Sandbox Connected" };
              saveSandbox();
              notify("Channel saved in Demo Sandbox.");
            } else {
              await adapter.saveChannels(vals);
              await hydrate(false);
              notify("Channel credentials encrypted and saved.");
            }
          });
        }
      });

      container.addEventListener("click", function (e) {
        var t = e.target;
        if (!t) return;

        var viewBtn = t.closest("[data-ss-view]");
        if (viewBtn) { state.view = viewBtn.getAttribute("data-ss-view"); state.toastMsg = ""; render(); return; }

        var togglePlat = t.closest("[data-toggle-plat]");
        if (togglePlat) {
          var pid = togglePlat.getAttribute("data-toggle-plat");
          var idx = state.selectedPlatforms.indexOf(pid);
          if (idx === -1) {
            state.selectedPlatforms.push(pid);
            state.previewPlatform = pid;
          } else if (state.selectedPlatforms.length > 1) {
            state.selectedPlatforms.splice(idx, 1);
            if (state.previewPlatform === pid) state.previewPlatform = state.selectedPlatforms[0];
          }
          render();
          return;
        }

        var prevPlat = t.closest("[data-preview-plat]");
        if (prevPlat) { state.previewPlatform = prevPlat.getAttribute("data-preview-plat"); render(); return; }

        var tplBtn = t.closest("[data-tpl-id]");
        if (tplBtn) {
          var bk = state.books.find(function (b) { return b.book_id === state.selectedBookId; }) || state.books[0];
          var tpl = buildPromoTemplates(bk, adapter.siteUrl).find(function (x) { return x.id === tplBtn.getAttribute("data-tpl-id"); });
          if (tpl) {
            state.body = tpl.body;
            state.linkUrl = tpl.link_url;
            if (tpl.attachCover && bk && bk.cover_path) state.mediaUrl = resolveCoverSrc(bk.cover_path);
            render();
            runLiveSpoilerCheck(state.body, "compose");
          }
          return;
        }

        if (t.id === "ss-ai-draft-btn" && typeof adapter.aiDraft === "function") {
          handleAction(async function () {
            var res = await adapter.aiDraft({
              bookId: state.selectedBookId,
              platform: state.previewPlatform || state.selectedPlatforms[0] || "bluesky",
              topic: state.body.trim() || "Spoiler-free launch & Chapter 1 teaser"
            });
            state.body = res.copy || res.text || "";
            render();
            runLiveSpoilerCheck(state.body, "compose");
            notify("AI promo draft generated and checked against Spoiler Guard.");
          });
          return;
        }

        if (t.id === "ss-clear-media-btn") { state.mediaUrl = ""; render(); return; }
        if (t.id === "ss-open-media-btn") { state.modalMediaOpen = true; render(); return; }
        if (t.id === "ss-goto-cards-btn") { state.view = "cards"; render(); return; }

        var pickMedia = t.closest("[data-pick-media]");
        if (pickMedia) {
          state.mediaUrl = pickMedia.getAttribute("data-pick-media");
          state.modalMediaOpen = false;
          render();
          return;
        }

        var schedBtn = t.closest("[data-sched-mode]");
        if (schedBtn) { state.scheduleMode = schedBtn.getAttribute("data-sched-mode"); render(); return; }

        if (t.id === "ss-save-draft-btn" || t.id === "ss-submit-compose-btn") {
          var isDraftClick = (t.id === "ss-save-draft-btn" || state.scheduleMode === "draft");
          var isNowClick = (t.id === "ss-submit-compose-btn" && state.scheduleMode === "now");
          handleAction(async function () {
            if (!state.body.trim()) throw new Error("Write some post copy before saving or scheduling.");
            var sp = await adapter.checkSpoilers(state.body);
            if (sp.blocked && !isDraftClick) {
              state.spoilerResult = { checked: true, blocked: true, hits: sp.hits || [] };
              updateComposeDynamicRegions();
              throw new Error("Spoiler guard blocked this post.");
            }
            var postAt = isNowClick
              ? new Date().toISOString()
              : (state.scheduleMode === "slot" ? nextFreeSlotIso(state.posts) : localInputToIso(state.customDateTime));

            if (isDemo) {
              var created = state.selectedPlatforms.map(function (pl, i) {
                return {
                  id: "sandbox-" + Date.now() + "-" + i,
                  platform: pl,
                  body: getEffectivePostText(pl),
                  link_url: state.linkUrl || null,
                  media_url: state.mediaUrl || null,
                  media_type: state.mediaUrl ? "image" : null,
                  post_at: postAt,
                  status: isDraftClick ? "draft" : (isNowClick ? "posted" : "queued"),
                  posted_at: isNowClick ? postAt : null
                };
              });
              state.posts = created.concat(state.posts);
              state.body = "";
              state.overrides = {};
              state.spoilerResult = { checked: false, blocked: false, hits: [] };
              saveSandbox();
              notify((isDraftClick ? "Saved draft" : isNowClick ? "Published in Sandbox" : "Scheduled") + " across " + created.length + " channel(s) in Demo Sandbox.");
            } else {
              var out = await adapter.createPosts({
                platforms: state.selectedPlatforms,
                body: state.body,
                overrides: state.overridePerChannel ? state.overrides : undefined,
                link_url: state.linkUrl || null,
                media_url: state.mediaUrl || null,
                media_type: state.mediaUrl ? "image" : null,
                post_at: postAt,
                status: isDraftClick ? "draft" : "queued"
              });
              if (isNowClick && Array.isArray(out.items)) {
                for (var idx = 0; idx < out.items.length; idx += 1) {
                  await adapter.publishNow(out.items[idx].id);
                }
              }
              state.body = "";
              state.overrides = {};
              state.spoilerResult = { checked: false, blocked: false, hits: [] };
              await hydrate(false);
              notify(isDraftClick ? "Draft saved." : isNowClick ? "Published live!" : "Scheduled across " + state.selectedPlatforms.length + " channel(s).");
            }
          });
          return;
        }

        if (t.id === "ss-cal-prev") {
          state.calCursor = state.calMode === "week"
            ? new Date(state.calCursor.getTime() - 7 * 86400000)
            : new Date(state.calCursor.getFullYear(), state.calCursor.getMonth() - 1, 1);
          render();
          return;
        }
        if (t.id === "ss-cal-next") {
          state.calCursor = state.calMode === "week"
            ? new Date(state.calCursor.getTime() + 7 * 86400000)
            : new Date(state.calCursor.getFullYear(), state.calCursor.getMonth() + 1, 1);
          render();
          return;
        }
        if (t.id === "ss-cal-today") { state.calCursor = new Date(); render(); return; }
        var calModeBtn = t.closest("[data-cal-mode]");
        if (calModeBtn) { state.calMode = calModeBtn.getAttribute("data-cal-mode"); render(); return; }

        var calAddBtn = t.closest("[data-cal-add]");
        if (calAddBtn) {
          var ds = calAddBtn.getAttribute("data-cal-add");
          state.customDateTime = ds + "T10:00";
          state.scheduleMode = "custom";
          state.view = "compose";
          render();
          return;
        }

        var openPostBtn = t.closest("[data-open-post]");
        if (openPostBtn) { state.modalPostId = openPostBtn.getAttribute("data-open-post"); render(); return; }

        var pubNowBtn = t.closest("[data-publish-now]");
        if (pubNowBtn) {
          var pId = pubNowBtn.getAttribute("data-publish-now");
          handleAction(async function () {
            if (isDemo) {
              var item = state.posts.find(function (x) { return x.id === pId; });
              if (item) {
                var sp = await adapter.checkSpoilers(item.body);
                if (sp.blocked) throw new Error("Spoiler Guard blocked immediate publish.");
                item.status = "posted";
                item.posted_at = new Date().toISOString();
                item.error = null;
              }
              state.modalPostId = null;
              saveSandbox();
              notify("Published in Demo Sandbox.");
            } else {
              await adapter.publishNow(pId);
              state.modalPostId = null;
              await hydrate(false);
              notify("Published to channel.");
            }
          });
          return;
        }

        var dupBtn = t.closest("[data-dup-post]");
        if (dupBtn) {
          var srcPost = state.posts.find(function (x) { return x.id === dupBtn.getAttribute("data-dup-post"); });
          if (srcPost) {
            state.selectedPlatforms = [srcPost.platform || "bluesky"];
            state.previewPlatform = srcPost.platform || "bluesky";
            state.body = srcPost.body || "";
            state.linkUrl = srcPost.link_url || "";
            state.mediaUrl = srcPost.media_url || "";
            state.view = "compose";
            render();
            runLiveSpoilerCheck(state.body, "compose");
          }
          return;
        }

        var delBtn = t.closest("[data-del-post]");
        if (delBtn) {
          var delId = delBtn.getAttribute("data-del-post");
          handleAction(async function () {
            if (isDemo) {
              state.posts = state.posts.filter(function (x) { return x.id !== delId; });
              state.modalPostId = null;
              saveSandbox();
              notify("Deleted from Demo Sandbox.");
            } else {
              await adapter.deletePost(delId);
              state.modalPostId = null;
              await hydrate(false);
              notify("Social post deleted.");
            }
          });
          return;
        }

        var qStat = t.closest("[data-q-status]");
        if (qStat) { state.queueStatusFilter = qStat.getAttribute("data-q-status"); render(); return; }

        var repFilter = t.closest("[data-rep-filter]");
        if (repFilter) { state.replyStatusFilter = repFilter.getAttribute("data-rep-filter"); render(); return; }

        var selRep = t.closest("[data-sel-reply]");
        if (selRep) {
          state.selectedReplyId = selRep.getAttribute("data-sel-reply");
          var chosen = state.replies.find(function (r) { return r.id === state.selectedReplyId; });
          state.replyDraftText = chosen ? (chosen.reply_text || "") : "";
          render();
          return;
        }

        var repAct = t.closest("[data-rep-action]");
        if (repAct && state.selectedReplyId) {
          var act = repAct.getAttribute("data-rep-action");
          handleAction(async function () {
            var rep = state.replies.find(function (r) { return r.id === state.selectedReplyId; });
            if (!rep) return;
            var sendNow = act === "send_now";
            var realAct = sendNow ? "approve" : act;
            if (realAct === "approve" && state.replyDraftText.trim()) {
              var sp = await adapter.checkSpoilers(state.replyDraftText);
              if (sp.blocked) throw new Error("Spoiler Guard blocked this reply.");
            }
            if (isDemo) {
              rep.reply_text = state.replyDraftText.trim() || rep.reply_text;
              rep.status = sendNow ? "posted" : (realAct === "approve" ? "approved" : realAct === "hold" ? "held" : "skipped");
              saveSandbox();
              notify("Reply updated in Demo Sandbox (" + rep.status + ").");
            } else {
              await adapter.actionReply(rep.id, { action: realAct, reply_text: state.replyDraftText.trim(), send_now: sendNow });
              await hydrate(false);
              notify(sendNow ? "Reply sent live!" : "Reply status updated.");
            }
          });
          return;
        }

        if (t.id === "ss-card-download-btn") {
          var c = container.querySelector("#ss-promo-canvas");
          if (c) {
            var a = document.createElement("a");
            a.href = c.toDataURL("image/png");
            a.download = "promo-card-" + (state.cardBookId || "book") + ".png";
            a.click();
          }
          return;
        }

        if (t.id === "ss-card-attach-btn") {
          var cv = container.querySelector("#ss-promo-canvas");
          if (!cv) return;
          handleAction(async function () {
            var dataUrl = cv.toDataURL("image/png");
            if (isDemo) {
              state.mediaUrl = dataUrl;
              state.view = "compose";
              saveSandbox();
              notify("Promo Card attached to Composer (Demo Sandbox).");
            } else {
              var b64 = dataUrl.split(",")[1];
              var up = await adapter.uploadMedia({
                key: "promo-cards/" + (state.cardBookId || "book") + "-" + Date.now() + ".png",
                content_type: "image/png",
                data_base64: b64
              });
              state.mediaUrl = up.url;
              state.view = "compose";
              await hydrate(false);
              notify("Promo Card saved to Media and attached to Composer!");
            }
          });
          return;
        }

        var openChan = t.closest("[data-open-chan]");
        if (openChan) { state.modalChannel = openChan.getAttribute("data-open-chan"); render(); return; }

        if (t.id === "ss-test-chan-btn" && state.modalChannel) {
          handleAction(async function () {
            if (isDemo) {
              state.channelTestResults[state.modalChannel] = { ok: true, platform: state.modalChannel, account: "Demo Sandbox Connected" };
              saveSandbox();
              render();
            } else {
              var res = await adapter.testConnection(state.modalChannel);
              state.channelTestResults[state.modalChannel] = res;
              render();
            }
          });
          return;
        }

        var closeModal = t.closest("[data-close-modal]");
        if (closeModal || (t.classList && t.classList.contains("ss-modal-backdrop"))) {
          state.modalPostId = null;
          state.modalMediaOpen = false;
          state.modalChannel = null;
          render();
          return;
        }

        if (t.id === "ss-reset-sandbox-btn") {
          handleAction(async function () {
            await hydrate(true);
            notify("Demo Sandbox reset to initial seeded state.");
          });
        }
      });

      await hydrate(false);
      render();
    }
  };
})(typeof window !== "undefined" ? window : globalThis);
`;
