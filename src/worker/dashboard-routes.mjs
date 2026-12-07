import { encryptValue, hmacSign, hmacVerify } from "../lib/crypto.mjs";
import { renderMarkdown, estimateReadTime } from "../lib/markdown.mjs";
import { PLATFORM_LIMITS } from "../lib/tokens.mjs";
import { renderDashboardHtml } from "./templates.mjs";
import {
  loadConfig,
  isDemoMode,
  parseTagList,
  enrollSubscriberInAutomations,
  isMissingSchemaError,
} from "./public-routes.mjs";
import {
  loadSettings,
  loadActiveSpoilerRules,
  checkDispatchSpoilers,
  dispatchSocialPost,
  postBlueskyReply,
  testSocialConnection,
  isPermanentSocialError,
  sendConfiguredEmail,
  sendEmailResend,
  sendEmailSes,
} from "./platforms.mjs";
import { SOCIAL_STUDIO_JS } from "./social-studio.mjs";
import { CHART_JS_UMD } from "./chart-vendor.mjs";
import { BETA_FEEDBACK_JS } from "./beta-feedback.mjs";

const ENV_SETTING_NAMES = {
  ses_access_key_id: "SES_ACCESS_KEY_ID",
  ses_secret_access_key: "SES_SECRET_ACCESS_KEY",
  ses_region: "SES_REGION",
  resend_api_key: "RESEND_API_KEY",
  email_provider: "EMAIL_PROVIDER",
  from_email: "FROM_EMAIL",
  from_name: "FROM_NAME",
  reply_to: "REPLY_TO",
  bluesky_handle: "BLUESKY_HANDLE",
  bluesky_app_password: "BLUESKY_APP_PASSWORD",
  x_api_key: "X_API_KEY",
  x_api_secret: "X_API_SECRET",
  x_access_token: "X_ACCESS_TOKEN",
  x_access_secret: "X_ACCESS_SECRET",
  meta_page_id: "META_PAGE_ID",
  meta_access_token: "META_ACCESS_TOKEN",
  meta_app_id: "META_APP_ID",
  meta_app_secret: "META_APP_SECRET",
  ig_user_id: "IG_USER_ID",
  threads_user_id: "THREADS_USER_ID",
  threads_access_token: "THREADS_ACCESS_TOKEN",
};

const SECRET_KEYS = [
  "ses_access_key_id",
  "ses_secret_access_key",
  "resend_api_key",
  "bluesky_handle",
  "bluesky_app_password",
  "x_api_key",
  "x_api_secret",
  "x_access_token",
  "x_access_secret",
  "meta_page_id",
  "meta_access_token",
  "meta_app_secret",
  "ig_user_id",
  "threads_user_id",
  "threads_access_token",
];

const PLAIN_SETTING_KEYS = [
  "email_provider",
  "from_email",
  "from_name",
  "reply_to",
  "ses_region",
  "meta_app_id",
];

const SUPPORTED_PLATFORMS = new Set(["bluesky", "x", "instagram", "facebook", "threads"]);

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function getSessionSecret(env) {
  return env?.SESSION_SECRET || env?.ADMIN_PASSWORD || "dev-secret";
}

function parseCookies(cookieHeader) {
  const out = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function maskEmail(email) {
  const s = String(email || "");
  const at = s.indexOf("@");
  if (at <= 1) return s ? `•@${s.slice(at + 1)}` : "";
  const local = s.slice(0, at);
  return `${local[0]}•••${local.slice(-1)}@${s.slice(at + 1)}`;
}

function maskHint(val) {
  const s = String(val || "");
  if (!s) return "";
  if (s.length <= 4) return "••••";
  return `••••${s.slice(-4)}`;
}

function timingSafeEqualStr(a, b) {
  const sa = String(a || "");
  const sb = String(b || "");
  if (sa.length !== sb.length) return false;
  let diff = 0;
  for (let i = 0; i < sa.length; i += 1) {
    diff |= sa.charCodeAt(i) ^ sb.charCodeAt(i);
  }
  return diff === 0;
}

function randomId(prefix = "id") {
  const arr = new Uint8Array(8);
  crypto.getRandomValues(arr);
  return `${prefix}_${Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function slugify(str) {
  return String(str || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function decodeBase64ToBytes(raw) {
  const cleaned = String(raw || "").replace(/^data:[^;]+;base64,/, "").trim();
  if (!cleaned) return null;
  try {
    const bin = atob(cleaned);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const auth = request.headers.get("authorization") || "";
  if (auth.startsWith("Bearer ") && env?.ADMIN_TOKEN) {
    const token = auth.slice(7).trim();
    if (timingSafeEqualStr(token, env.ADMIN_TOKEN)) {
      return { ok: true, via: "bearer", token: null };
    }
  }

  const cookies = parseCookies(request.headers.get("cookie") || "");
  const sessionToken = cookies.pp_session;
  if (!sessionToken) return { ok: false };

  const verified = await hmacVerify(getSessionSecret(env), sessionToken);
  if (!verified) return { ok: false };

  let payloadObj = null;
  if (typeof verified === "string") {
    try {
      payloadObj = JSON.parse(verified);
    } catch {
      payloadObj = null;
    }
  } else if (typeof verified === "object") {
    if (verified.valid === false) return { ok: false };
    if (typeof verified.payload === "string") {
      try {
        payloadObj = JSON.parse(verified.payload);
      } catch {
        payloadObj = null;
      }
    } else {
      payloadObj = verified;
    }
  }

  const nowMs = Date.now();
  if (payloadObj?.exp && Number(payloadObj.exp) < nowMs) {
    return { ok: false };
  }

  if (env?.DB) {
    const row = await env.DB.prepare("SELECT * FROM admin_sessions WHERE token = ?")
      .bind(sessionToken)
      .first();
    if (!row) return { ok: false };
    if (Date.parse(row.expires_at) < nowMs) return { ok: false };
  }

  return { ok: true, via: "cookie", token: sessionToken };
}

async function parseJsonBody(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

export async function handleDashboardRequest(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method.toUpperCase();
  const nowIso = new Date().toISOString();

  if (method === "GET" && path === "/dashboard") {
    const demoMode = isDemoMode(env);
    const auth = demoMode ? { ok: true, via: "demo" } : await authenticate(request, env);
    const config = await loadConfig(env, request.url);
    return new Response(
      renderDashboardHtml({
        config,
        siteUrl: config.site_url,
        authenticated: auth.ok,
      }),
      {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      },
    );
  }

  if (method === "GET" && path === "/api/dashboard/social-studio.js") {
    return new Response(SOCIAL_STUDIO_JS, {
      status: 200,
      headers: {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "no-cache",
      },
    });
  }

  if (method === "GET" && path === "/api/dashboard/chart.js") {
    return new Response(CHART_JS_UMD, {
      status: 200,
      headers: {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "public, max-age=86400",
      },
    });
  }

  if (method === "GET" && (path === "/api/beta-feedback.js" || path === "/api/dashboard/beta-feedback.js")) {
    return new Response(BETA_FEEDBACK_JS, {
      status: 200,
      headers: {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "no-cache",
      },
    });
  }

  if (method === "POST" && path === "/api/dashboard/login") {
    const body = await parseJsonBody(request);
    const password = String(body.password || "");
    const expected = env?.ADMIN_PASSWORD;
    if (!expected || !timingSafeEqualStr(password, expected)) {
      return jsonResponse({ ok: false, error: "Invalid password" }, 401);
    }

    const expMs = Date.now() + 24 * 60 * 60 * 1000;
    const expiresAt = new Date(expMs).toISOString();
    const payload = JSON.stringify({
      sid: randomId("sess"),
      exp: expMs,
    });
    const signedToken = await hmacSign(getSessionSecret(env), payload);

    if (env?.DB) {
      await env.DB.prepare(
        "INSERT INTO admin_sessions (token, created_at, expires_at) VALUES (?, ?, ?)",
      )
        .bind(signedToken, nowIso, expiresAt)
        .run();
    }

    const secureFlag = url.protocol === "https:" ? "; Secure" : "";
    return jsonResponse(
      { ok: true, expires_at: expiresAt },
      200,
      {
        "set-cookie": `pp_session=${encodeURIComponent(signedToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400${secureFlag}`,
      },
    );
  }

  if (method === "POST" && path === "/api/dashboard/logout") {
    const cookies = parseCookies(request.headers.get("cookie") || "");
    if (cookies.pp_session && env?.DB) {
      await env.DB.prepare("DELETE FROM admin_sessions WHERE token = ?")
        .bind(cookies.pp_session)
        .run();
    }
    return jsonResponse(
      { ok: true },
      200,
      {
        "set-cookie": "pp_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0",
      },
    );
  }

  if (!path.startsWith("/api/dashboard")) {
    return null;
  }

  const demoMode = isDemoMode(env);
  if (
    demoMode &&
    method !== "GET" &&
    method !== "HEAD" &&
    path !== "/api/dashboard/scheduler/dry-run" &&
    path !== "/api/dashboard/spoiler-check"
  ) {
    return jsonResponse(
      {
        ok: false,
        demo: true,
        error: "Read-only demo mode: modifications and external sends are disabled.",
      },
      403,
    );
  }

  const auth = await authenticate(request, env);
  if (!auth.ok && !demoMode) {
    return jsonResponse({ ok: false, error: "Unauthorized" }, 401);
  }

  if (method === "GET" && path === "/api/dashboard/overview") {
    const subRows = (await env.DB.prepare("SELECT status, COUNT(*) AS cnt FROM subscribers GROUP BY status").all())?.results || [];
    const nlRows = (await env.DB.prepare("SELECT status, COUNT(*) AS cnt FROM newsletters GROUP BY status").all())?.results || [];
    const socRows = (await env.DB.prepare("SELECT status, COUNT(*) AS cnt FROM social_posts GROUP BY status").all())?.results || [];
    const repRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM social_replies WHERE status IN ('new', 'held')",
    ).first();
    const evRows =
      (await env.DB.prepare("SELECT type, COUNT(*) AS cnt FROM events GROUP BY type").all())?.results || [];
    const linkRow = await env.DB.prepare(
      "SELECT COALESCE(SUM(clicks), 0) AS clicks, COUNT(*) AS links_count FROM links",
    ).first();
    const booksRow = await env.DB.prepare("SELECT COUNT(*) AS cnt FROM books_catalog").first();
    const spoilerRules = await loadActiveSpoilerRules(env);

    const toMap = (rows, keyField = "status") => {
      const m = {};
      for (const r of rows) m[r[keyField]] = Number(r.cnt || 0);
      return m;
    };
    const subM = toMap(subRows);
    const nlM = toMap(nlRows);
    const socM = toMap(socRows);
    const evM = toMap(evRows, "type");

    // Rich analytics datasets for Chart.js dashboard reporting
    const growthRows =
      (
        await env.DB.prepare(
          "SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS added FROM subscribers WHERE created_at IS NOT NULL GROUP BY day ORDER BY day ASC LIMIT 60",
        ).all()
      )?.results || [];
    let runningTotal = 0;
    const subscriberGrowth = growthRows.map((r) => {
      const added = Number(r.added || 0);
      runningTotal += added;
      return { day: String(r.day || ""), added, cumulative: runningTotal };
    });

    const tagCounts = new Map();
    try {
      const tagRows =
        (await env.DB.prepare("SELECT tags FROM subscribers WHERE status != 'unsubscribed'").all())?.results || [];
      for (const tr of tagRows) {
        for (const tg of parseTagList(tr.tags)) {
          tagCounts.set(tg, (tagCounts.get(tg) || 0) + 1);
        }
      }
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }
    const subscriberTags = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const nlList =
      (
        await env.DB.prepare(
          "SELECT id, subject, status, send_at FROM newsletters ORDER BY send_at DESC LIMIT 8",
        ).all()
      )?.results || [];
    const nlEvRows =
      (
        await env.DB.prepare(
          "SELECT newsletter_id, type, COUNT(*) AS cnt FROM events WHERE newsletter_id IS NOT NULL AND type IN ('open', 'click') GROUP BY newsletter_id, type",
        ).all()
      )?.results || [];
    const nlEvMap = new Map();
    for (const er of nlEvRows) {
      const id = String(er.newsletter_id || "");
      const cur = nlEvMap.get(id) || { opens: 0, clicks: 0 };
      if (er.type === "open") cur.opens = Number(er.cnt || 0);
      if (er.type === "click") cur.clicks = Number(er.cnt || 0);
      nlEvMap.set(id, cur);
    }
    const newsletterPerformance = nlList
      .slice()
      .reverse()
      .map((nl) => {
        const stats = nlEvMap.get(nl.id) || { opens: 0, clicks: 0 };
        const rawLabel = String(nl.subject || nl.id || "Issue");
        return {
          id: nl.id,
          label: rawLabel.length > 26 ? `${rawLabel.slice(0, 24)}...` : rawLabel,
          status: nl.status,
          opens: stats.opens,
          clicks: stats.clicks,
        };
      });

    const platRaw =
      (
        await env.DB.prepare(
          "SELECT platform, status, COUNT(*) AS cnt FROM social_posts GROUP BY platform, status",
        ).all()
      )?.results || [];
    const platNames = ["bluesky", "x", "threads", "facebook", "instagram"];
    const platMap = new Map(platNames.map((p) => [p, { platform: p, posted: 0, queued: 0, draft: 0, failed: 0 }]));
    for (const pr of platRaw) {
      const key = String(pr.platform || "").toLowerCase();
      if (!platMap.has(key)) {
        platMap.set(key, { platform: key, posted: 0, queued: 0, draft: 0, failed: 0 });
      }
      const entry = platMap.get(key);
      const cnt = Number(pr.cnt || 0);
      if (pr.status === "posted") entry.posted += cnt;
      else if (pr.status === "queued" || pr.status === "processing" || pr.status === "posting") entry.queued += cnt;
      else if (pr.status === "draft") entry.draft += cnt;
      else if (pr.status === "failed") entry.failed += cnt;
    }
    const socialByPlatform = Array.from(platMap.values());

    const topLinks = (
      (
        await env.DB.prepare(
          "SELECT id, label, book_id, clicks FROM links ORDER BY clicks DESC LIMIT 8",
        ).all()
      )?.results || []
    ).map((lk) => ({
      id: lk.id,
      label: String(lk.label || lk.book_id || lk.id),
      book_id: lk.book_id || null,
      clicks: Number(lk.clicks || 0),
    }));

    let automationFunnel = [];
    try {
      const autoRows = (await env.DB.prepare("SELECT id, name FROM automations ORDER BY created_at ASC").all())?.results || [];
      const enrRows =
        (
          await env.DB.prepare(
            "SELECT automation_id, status, COUNT(*) AS cnt FROM automation_enrollments GROUP BY automation_id, status",
          ).all()
        )?.results || [];
      const enrMap = new Map();
      for (const er of enrRows) {
        const cur = enrMap.get(er.automation_id) || { active: 0, completed: 0, total: 0 };
        const cnt = Number(er.cnt || 0);
        if (er.status === "active") cur.active += cnt;
        else if (er.status === "completed") cur.completed += cnt;
        cur.total += cnt;
        enrMap.set(er.automation_id, cur);
      }
      automationFunnel = autoRows.map((a) => {
        const e = enrMap.get(a.id) || { active: 0, completed: 0, total: 0 };
        return { id: a.id, name: String(a.name || a.id), total: e.total, active: e.active, completed: e.completed };
      });
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    const catalogWords = (
      (
        await env.DB.prepare(
          "SELECT book_id, title, status, word_count, chapter_count FROM books_catalog ORDER BY number ASC",
        ).all()
      )?.results || []
    ).map((b) => ({
      book_id: b.book_id,
      title: String(b.title || b.book_id),
      status: String(b.status || "planned"),
      word_count: Number(b.word_count || 0),
      chapter_count: Number(b.chapter_count || 0),
    }));

    return jsonResponse({
      booksCount: Number(booksRow?.cnt || 0),
      subscribers: {
        active: subM.active || 0,
        pending: subM.pending || 0,
        unsubscribed: subM.unsubscribed || 0,
      },
      newsletters: {
        queued: (nlM.queued || 0) + (nlM.sending || 0),
        sent: nlM.sent || 0,
      },
      social: {
        draft: socM.draft || 0,
        queued: (socM.queued || 0) + (socM.processing || 0),
        posted: socM.posted || 0,
        failed: socM.failed || 0,
      },
      replies: {
        open: Number(repRow?.cnt || 0),
      },
      engagement: {
        opens: evM.open || 0,
        clicks: evM.click || 0,
        bounces: evM.bounce || 0,
        complaints: evM.complaint || 0,
        trackedLinks: Number(linkRow?.links_count || 0),
        linkClicks: Number(linkRow?.clicks || 0),
      },
      analytics: {
        subscriberGrowth,
        subscriberTags,
        newsletterPerformance,
        socialByPlatform,
        topLinks,
        automationFunnel,
        catalogWords,
      },
      spoilerRules: spoilerRules.map((r) => ({
        book_id: r.book_id,
        title: r.title,
        status: r.status,
        terms_count: r.terms.length,
        sample_term: r.antagonist_name || r.terms[0] || "",
      })),
    });
  }

  if (method === "GET" && path === "/api/dashboard/books") {
    const res = await env.DB.prepare(
      "SELECT * FROM books_catalog ORDER BY series_slug ASC, number ASC",
    ).all();
    return jsonResponse({ items: res?.results || [] });
  }

  if (method === "POST" && path.startsWith("/api/dashboard/books/")) {
    const bookId = decodeURIComponent(path.slice("/api/dashboard/books/".length));
    const existing = await env.DB.prepare("SELECT * FROM books_catalog WHERE book_id = ?")
      .bind(bookId)
      .first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "Book not found" }, 404);
    }
    const body = await parseJsonBody(request);
    const validStatuses = new Set(["planned", "drafting", "ready", "published"]);
    const nextStatus = validStatuses.has(body.status) ? body.status : existing.status;
    const nextBlurb = typeof body.blurb === "string" ? body.blurb.trim() : existing.blurb;

    let storeLinksObj = {};
    try {
      storeLinksObj = JSON.parse(existing.store_links || "{}") || {};
    } catch {
      storeLinksObj = {};
    }
    if (body.store_links && typeof body.store_links === "object" && !Array.isArray(body.store_links)) {
      storeLinksObj = { ...body.store_links };
    }
    if (typeof body.price === "string") {
      if (body.price.trim()) storeLinksObj.price = body.price.trim();
      else delete storeLinksObj.price;
    }
    if (typeof body.formats === "string") {
      if (body.formats.trim()) storeLinksObj.formats = body.formats.trim();
      else delete storeLinksObj.formats;
    }
    const nextStoreLinks = JSON.stringify(storeLinksObj);

    await env.DB.prepare(
      "UPDATE books_catalog SET status = ?, blurb = ?, store_links = ?, updated_at = ? WHERE book_id = ?",
    )
      .bind(nextStatus, nextBlurb, nextStoreLinks, nowIso, bookId)
      .run();

    for (const [label, rawUrl] of Object.entries(storeLinksObj)) {
      if (typeof rawUrl === "string" && /^https?:\/\//i.test(rawUrl.trim())) {
        const linkId = `${bookId}-${slugify(label) || "link"}`;
        await env.DB.prepare(
          `INSERT INTO links (id, target_url, book_id, label, created_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             target_url = excluded.target_url,
             book_id = excluded.book_id,
             label = excluded.label`,
        )
          .bind(linkId, rawUrl.trim(), bookId, String(label), nowIso)
          .run();
      }
    }

    const updated = await env.DB.prepare("SELECT * FROM books_catalog WHERE book_id = ?")
      .bind(bookId)
      .first();
    return jsonResponse({ ok: true, item: updated });
  }

  if (method === "GET" && path === "/api/dashboard/settings") {
    const res = await env.DB.prepare("SELECT key, hint, updated_at FROM settings").all();
    const savedMap = new Map();
    for (const r of res?.results || []) {
      savedMap.set(r.key, r);
    }
    const allKeys = [...SECRET_KEYS, ...PLAIN_SETTING_KEYS];
    const keys = allKeys.map((k) => {
      const dbRow = savedMap.get(k);
      const envName = ENV_SETTING_NAMES[k];
      const envRaw = envName && env?.[envName] ? String(env[envName]) : "";
      const isSecret = SECRET_KEYS.includes(k);
      const fromDb = Boolean(dbRow);
      const fromEnv = !fromDb && Boolean(envRaw);
      return {
        key: k,
        secret: isSecret,
        configured: fromDb || fromEnv,
        source: fromDb ? "db" : fromEnv ? "env" : null,
        hint: dbRow?.hint || (fromEnv ? (isSecret && k !== "bluesky_handle" ? maskHint(envRaw) : envRaw) : ""),
        updated_at: dbRow?.updated_at || null,
      };
    });
    const config = await loadConfig(env, request.url);
    const spoilerRules = await loadActiveSpoilerRules(env);
    const isFlagTrue = (v) =>
      v === true || ["true", "1", "yes"].includes(String(v || "").trim().toLowerCase());
    const managedEmail = Boolean(
      isFlagTrue(env?.MANAGED_EMAIL) ||
        (env?.RESEND_API_KEY && !demoMode) ||
        config?.managed_email === true ||
        config?.managed_email?.enabled === true,
    );
    return jsonResponse({
      keys,
      managedEmail,
      encryptionActive: Boolean(env?.SETTINGS_KEY || env?.SESSION_SECRET || env?.ADMIN_PASSWORD),
      spoilerRulesCount: spoilerRules.length,
      emailDefaults: {
        from_email: savedMap.get("from_email")?.hint || config?.email?.from_email || "",
        from_name: savedMap.get("from_name")?.hint || config?.email?.from_name || config?.author?.name || "",
        reply_to: savedMap.get("reply_to")?.hint || config?.email?.reply_to || "",
      },
    });
  }

  if (method === "POST" && path === "/api/dashboard/settings") {
    const body = await parseJsonBody(request);
    const values = body?.values && typeof body.values === "object" ? body.values : body;
    const clearList = Array.isArray(body?.clear) ? body.clear : [];
    const encSecret = env?.SETTINGS_KEY || env?.SESSION_SECRET || env?.ADMIN_PASSWORD;
    if (!encSecret && Object.keys(values || {}).length > 0) {
      return jsonResponse({ ok: false, error: "SETTINGS_KEY is not configured" }, 500);
    }

    const updated = [];
    for (const [key, rawVal] of Object.entries(values || {})) {
      if (!SECRET_KEYS.includes(key) && !PLAIN_SETTING_KEYS.includes(key)) continue;
      const valStr = String(rawVal ?? "").trim();
      if (!valStr) continue;

      const isSecret = SECRET_KEYS.includes(key);
      const storedVal = isSecret ? await encryptValue(encSecret, valStr) : valStr;
      const hint = isSecret && key !== "bluesky_handle" ? maskHint(valStr) : valStr;

      await env.DB.prepare(
        `INSERT INTO settings (key, value, hint, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, hint = excluded.hint, updated_at = excluded.updated_at`,
      )
        .bind(key, storedVal, hint, nowIso)
        .run();
      updated.push(key);
    }

    const cleared = [];
    for (const rawKey of clearList) {
      const key = String(rawKey || "").trim();
      if (!SECRET_KEYS.includes(key) && !PLAIN_SETTING_KEYS.includes(key)) continue;
      await env.DB.prepare("DELETE FROM settings WHERE key = ?").bind(key).run();
      if (key === "meta_access_token") {
        await env.DB.prepare("DELETE FROM settings WHERE key = 'meta_token_refreshed_at'").run();
      } else if (key === "threads_access_token") {
        await env.DB.prepare("DELETE FROM settings WHERE key = 'threads_token_refreshed_at'").run();
      }
      cleared.push(key);
    }
    return jsonResponse({ ok: true, updated, cleared });
  }

  if (method === "POST" && path === "/api/dashboard/email/test-connection") {
    const body = await parseJsonBody(request);
    const to = String(body.to || "").trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return jsonResponse({ ok: false, error: "Enter a valid recipient email address." }, 400);
    }
    const provider = String(body.provider || "").trim().toLowerCase();
    const settings = await loadSettings(env);
    const config = await loadConfig(env, request.url);
    const payload = {
      to,
      fromEmail: settings.from_email || config?.email?.from_email || "newsletter@example.invalid",
      fromName: settings.from_name || config?.email?.from_name || config?.site_title || "PlotLint Press",
      replyTo: settings.reply_to || config?.email?.reply_to || settings.from_email || config?.email?.from_email,
      subject: `${config?.site_title || "PlotLint Press"} — Email Connection Verified`,
      html: `<p>Your email delivery configuration for <strong>${config?.site_title || "PlotLint Press"}</strong> is connected and sending cleanly.</p>`,
      text: `Your email delivery configuration for ${config?.site_title || "PlotLint Press"} is connected and sending cleanly.`,
    };
    try {
      let sent;
      if (provider === "resend") sent = await sendEmailResend(payload, settings);
      else if (provider === "ses") sent = await sendEmailSes(payload, settings);
      else sent = await sendConfiguredEmail(payload, settings);
      const usedProvider = provider || settings.email_provider || (settings.resend_api_key ? "resend" : "ses");
      return jsonResponse({ ok: true, to, provider: usedProvider, messageId: sent?.messageId || null });
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Email test send failed" }, 502);
    }
  }

  if (method === "GET" && path === "/api/dashboard/posts") {
    const res = await env.DB.prepare(
      "SELECT * FROM posts ORDER BY publish_at DESC, created_at DESC LIMIT 100",
    ).all();
    return jsonResponse({ items: res?.results || [] });
  }

  if (method === "POST" && path === "/api/dashboard/posts") {
    const body = await parseJsonBody(request);
    const title = String(body.title || "").trim();
    if (!title) {
      return jsonResponse({ ok: false, error: "Post title is required" }, 400);
    }

    const rawExplicitId = String(body.id || "").trim();
    const existingPost = rawExplicitId
      ? await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(rawExplicitId).first()
      : null;
    const id = rawExplicitId || slugify(title) || randomId("post");
    const mdRaw = body.body_md ?? body.body_markdown ?? body.markdown;
    const preserveExistingBody =
      Boolean(existingPost) &&
      typeof body.body_html !== "string" &&
      (mdRaw === undefined || (typeof mdRaw === "string" && mdRaw.trim() === ""));
    const bodyHtml = preserveExistingBody
      ? existingPost.body_html
      : typeof mdRaw === "string"
        ? renderMarkdown(mdRaw)
        : String(body.body_html || "");
    const readTime = preserveExistingBody
      ? body.read_time || existingPost.read_time
      : body.read_time ||
        estimateReadTime(typeof mdRaw === "string" ? mdRaw : bodyHtml.replace(/<[^>]+>/g, " "));
    const excerpt = preserveExistingBody
      ? body.excerpt ?? existingPost.excerpt
      : body.excerpt ??
        (bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 180) || null);
    const publishAt = String(body.publish_at || nowIso).trim() || nowIso;
    const status = body.status === "draft" ? "draft" : "published";
    const featured = body.featured ? 1 : 0;
    const tags = Array.isArray(body.tags) ? JSON.stringify(body.tags) : body.tags || null;

    await env.DB.prepare(
      `INSERT INTO posts
       (id, title, dek, category, accent, excerpt, body_html, read_time, tags, hero_caption, hero_image, featured, publish_at, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         title = excluded.title,
         dek = excluded.dek,
         category = excluded.category,
         accent = excluded.accent,
         excerpt = excluded.excerpt,
         body_html = excluded.body_html,
         read_time = excluded.read_time,
         tags = excluded.tags,
         hero_caption = excluded.hero_caption,
         hero_image = excluded.hero_image,
         featured = excluded.featured,
         publish_at = excluded.publish_at,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    )
      .bind(
        id,
        title,
        body.dek || null,
        body.category || null,
        body.accent || null,
        excerpt,
        bodyHtml,
        readTime,
        tags,
        body.hero_caption || null,
        body.hero_image || null,
        featured,
        publishAt,
        status,
        nowIso,
        nowIso,
      )
      .run();

    const saved = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, item: saved });
  }

  if (path.startsWith("/api/dashboard/posts/")) {
    const id = decodeURIComponent(path.slice("/api/dashboard/posts/".length));
    const existing = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "Post not found" }, 404);
    }

    if (method === "PUT") {
      const body = await parseJsonBody(request);
      const title = typeof body.title === "string" && body.title.trim() ? body.title.trim() : existing.title;
      const mdRaw = body.body_md ?? body.body_markdown ?? body.markdown;
      let bodyHtml = existing.body_html;
      let readTime = existing.read_time;
      if (typeof mdRaw === "string") {
        bodyHtml = renderMarkdown(mdRaw);
        readTime = body.read_time || estimateReadTime(mdRaw);
      } else if (typeof body.body_html === "string") {
        bodyHtml = body.body_html;
        readTime = body.read_time || estimateReadTime(bodyHtml.replace(/<[^>]+>/g, " "));
      } else if (body.read_time) {
        readTime = body.read_time;
      }

      const tags =
        body.tags !== undefined
          ? Array.isArray(body.tags)
            ? JSON.stringify(body.tags)
            : body.tags
          : existing.tags;

      await env.DB.prepare(
        `UPDATE posts
         SET title = ?, dek = ?, category = ?, accent = ?, excerpt = ?, body_html = ?, read_time = ?,
             tags = ?, hero_caption = ?, hero_image = ?, featured = ?, publish_at = ?, status = ?, updated_at = ?
         WHERE id = ?`,
      )
        .bind(
          title,
          body.dek !== undefined ? body.dek : existing.dek,
          body.category !== undefined ? body.category : existing.category,
          body.accent !== undefined ? body.accent : existing.accent,
          body.excerpt !== undefined ? body.excerpt : existing.excerpt,
          bodyHtml,
          readTime,
          tags,
          body.hero_caption !== undefined ? body.hero_caption : existing.hero_caption,
          body.hero_image !== undefined ? body.hero_image : existing.hero_image,
          body.featured !== undefined ? (body.featured ? 1 : 0) : existing.featured,
          body.publish_at !== undefined ? body.publish_at : existing.publish_at,
          body.status === "draft" ? "draft" : body.status === "published" ? "published" : existing.status,
          nowIso,
          id,
        )
        .run();

      const updated = await env.DB.prepare("SELECT * FROM posts WHERE id = ?").bind(id).first();
      return jsonResponse({ ok: true, item: updated });
    }

    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM posts WHERE id = ?").bind(id).run();
      return jsonResponse({ ok: true, deleted: id });
    }
  }

  if (method === "GET" && path === "/api/dashboard/social") {
    const res = await env.DB.prepare(
      "SELECT * FROM social_posts ORDER BY post_at DESC LIMIT 100",
    ).all();
    return jsonResponse({ items: res?.results || [] });
  }

  if (method === "POST" && path === "/api/dashboard/social") {
    const body = await parseJsonBody(request);
    const config = await loadConfig(env, request.url);
    const spoilerRules = await loadActiveSpoilerRules(env);
    const allowedStatuses = new Set(["draft", "queued", "canceled", "dismissed"]);

    let specs = [];
    if (Array.isArray(body.items) && body.items.length > 0) {
      specs = body.items;
    } else if (Array.isArray(body.platforms) && body.platforms.length > 0) {
      const overrides = body.overrides && typeof body.overrides === "object" ? body.overrides : {};
      specs = body.platforms.map((plat) => {
        const key = String(plat || "").trim().toLowerCase();
        const ov = overrides[key] && typeof overrides[key] === "object" ? overrides[key] : {};
        return {
          platform: key,
          body: typeof ov.body === "string" && ov.body.trim() ? ov.body : body.body,
          link_url: ov.link_url !== undefined ? ov.link_url : body.link_url,
          media_url: ov.media_url !== undefined ? ov.media_url : body.media_url,
          media_type: ov.media_type !== undefined ? ov.media_type : body.media_type,
          post_at: ov.post_at || body.post_at,
          status: body.status,
        };
      });
    } else {
      specs = [body];
    }

    const validated = [];
    for (const spec of specs) {
      const platform = String(spec.platform || "").trim().toLowerCase();
      if (!SUPPORTED_PLATFORMS.has(platform)) {
        return jsonResponse({ ok: false, error: `Unsupported platform: ${spec.platform || ""}` }, 400);
      }
      const text = String(spec.body || "").trim();
      if (!text) {
        return jsonResponse({ ok: false, error: "Social post body is required" }, 400);
      }
      const status = spec.status && allowedStatuses.has(String(spec.status)) ? String(spec.status) : "queued";
      const limit = Number(config?.platforms?.limits?.[platform] || PLATFORM_LIMITS[platform] || 300);
      if (status !== "draft" && text.length > limit) {
        return jsonResponse(
          {
            ok: false,
            error: `Post exceeds ${platform} character limit (${text.length}/${limit})`,
            length: text.length,
            limit,
            platform,
          },
          400,
        );
      }
      if (status !== "draft") {
        const hits = await checkDispatchSpoilers(text, env, spoilerRules);
        if (hits.length > 0) {
          return jsonResponse(
            {
              ok: false,
              error: "Spoiler guard blocked this post.",
              hits,
              platform,
            },
            400,
          );
        }
      }
      const id = String(spec.id || "").trim() || randomId("soc");
      const postAt = String(spec.post_at || nowIso).trim() || nowIso;
      validated.push({
        id,
        platform,
        body: text,
        link_url: spec.link_url ? String(spec.link_url).trim() : null,
        media_url: spec.media_url ? String(spec.media_url).trim() : null,
        media_type: spec.media_type ? String(spec.media_type).trim() : null,
        post_at: postAt,
        status,
      });
    }

    const inserted = [];
    for (const v of validated) {
      await env.DB.prepare(
        `INSERT INTO social_posts
         (id, platform, body, link_url, media_url, media_type, post_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(
          v.id,
          v.platform,
          v.body,
          v.link_url,
          v.media_url,
          v.media_type,
          v.post_at,
          v.status,
          nowIso,
          nowIso,
        )
        .run();
      const saved = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(v.id).first();
      if (saved) inserted.push(saved);
    }

    return jsonResponse({ ok: true, item: inserted[0] || null, items: inserted });
  }

  if (method === "POST" && path === "/api/dashboard/social/test-connection") {
    const body = await parseJsonBody(request);
    const platform = String(body.platform || "").trim().toLowerCase();
    if (!SUPPORTED_PLATFORMS.has(platform)) {
      return jsonResponse({ ok: false, platform, error: `Unsupported platform: ${body.platform || ""}` }, 400);
    }
    const settings = await loadSettings(env);
    const res = await testSocialConnection(platform, settings);
    return jsonResponse(res, 200);
  }

  if (
    method === "POST" &&
    path.startsWith("/api/dashboard/social/") &&
    path.endsWith("/publish-now")
  ) {
    const id = decodeURIComponent(path.slice("/api/dashboard/social/".length, -"/publish-now".length));
    const existing = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(id).first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "Social post not found" }, 404);
    }
    const config = await loadConfig(env, request.url);
    const limit = Number(
      config?.platforms?.limits?.[existing.platform] || PLATFORM_LIMITS[existing.platform] || 300,
    );
    if (String(existing.body || "").length > limit) {
      return jsonResponse(
        {
          ok: false,
          error: `Post exceeds ${existing.platform} character limit (${String(existing.body || "").length}/${limit})`,
        },
        400,
      );
    }
    const hits = await checkDispatchSpoilers(existing.body, env);
    if (hits.length > 0) {
      return jsonResponse({ ok: false, error: "Spoiler guard blocked this post.", hits }, 400);
    }
    const settings = await loadSettings(env);
    try {
      const res = await dispatchSocialPost(existing, settings);
      const nextStatus = res.status === "processing" ? "processing" : "posted";
      await env.DB.prepare(
        "UPDATE social_posts SET status = ?, remote_id = ?, container_id = ?, posted_at = ?, error = NULL, updated_at = ? WHERE id = ?",
      )
        .bind(
          nextStatus,
          res.remoteId || null,
          res.containerId || existing.container_id || null,
          nextStatus === "posted" ? nowIso : existing.posted_at || null,
          nowIso,
          id,
        )
        .run();
      const updated = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(id).first();
      return jsonResponse({ ok: true, item: updated });
    } catch (err) {
      const errMsg = err?.message || String(err);
      const attempts = Number(existing.attempts || 0) + 1;
      const permanent = isPermanentSocialError(errMsg);
      const nextStatus = permanent ? "failed" : existing.status;
      await env.DB.prepare(
        "UPDATE social_posts SET status = ?, attempts = ?, error = ?, updated_at = ? WHERE id = ?",
      )
        .bind(nextStatus, attempts, errMsg, nowIso, id)
        .run();
      const updated = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(id).first();
      return jsonResponse({ ok: false, error: errMsg, item: updated }, 502);
    }
  }

  if (path.startsWith("/api/dashboard/social/")) {
    const id = decodeURIComponent(path.slice("/api/dashboard/social/".length));
    const existing = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(id).first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "Social post not found" }, 404);
    }
    if (method === "DELETE") {
      await env.DB.prepare("DELETE FROM social_posts WHERE id = ?").bind(id).run();
      return jsonResponse({ ok: true, deleted: id });
    }
    if (method === "POST" || method === "PUT") {
      const body = await parseJsonBody(request);
      const nextPlatform =
        typeof body.platform === "string" && body.platform.trim()
          ? body.platform.trim().toLowerCase()
          : existing.platform;
      if (!SUPPORTED_PLATFORMS.has(nextPlatform)) {
        return jsonResponse({ ok: false, error: `Unsupported platform: ${nextPlatform}` }, 400);
      }
      const allowedStatuses = new Set(["draft", "queued", "dismissed", "canceled"]);
      const nextStatus =
        body.status && allowedStatuses.has(body.status) ? body.status : existing.status;
      const nextBody = typeof body.body === "string" ? body.body : existing.body;
      const nextPostAt = typeof body.post_at === "string" ? body.post_at : existing.post_at;
      const nextLinkUrl = body.link_url !== undefined ? (body.link_url ? String(body.link_url).trim() : null) : existing.link_url;
      const nextMediaUrl = body.media_url !== undefined ? (body.media_url ? String(body.media_url).trim() : null) : existing.media_url;
      const nextMediaType = body.media_type !== undefined ? (body.media_type ? String(body.media_type).trim() : null) : existing.media_type;

      if (nextStatus === "queued") {
        const config = await loadConfig(env, request.url);
        const limit = Number(
          config?.platforms?.limits?.[nextPlatform] || PLATFORM_LIMITS[nextPlatform] || 300,
        );
        if (String(nextBody).length > limit) {
          return jsonResponse(
            {
              ok: false,
              error: `Post exceeds ${nextPlatform} character limit (${String(nextBody).length}/${limit})`,
            },
            400,
          );
        }
        const hits = await checkDispatchSpoilers(nextBody, env);
        if (hits.length > 0) {
          return jsonResponse({ ok: false, error: "Spoiler guard blocked this post.", hits }, 400);
        }
      }

      await env.DB.prepare(
        `UPDATE social_posts
         SET platform = ?, status = ?, body = ?, post_at = ?, link_url = ?, media_url = ?, media_type = ?, error = CASE WHEN ? = 'queued' THEN NULL ELSE error END, updated_at = ?
         WHERE id = ?`,
      )
        .bind(nextPlatform, nextStatus, nextBody, nextPostAt, nextLinkUrl, nextMediaUrl, nextMediaType, nextStatus, nowIso, id)
        .run();

      const updated = await env.DB.prepare("SELECT * FROM social_posts WHERE id = ?").bind(id).first();
      return jsonResponse({ ok: true, item: updated });
    }
  }

  if (method === "GET" && path === "/api/dashboard/newsletters") {
    let items = [];
    try {
      const res = await env.DB.prepare(
        "SELECT id, subject, preheader, body_html, body_text, target_tag, send_at, status, sent_at, created_at, updated_at FROM newsletters ORDER BY send_at DESC LIMIT 100",
      ).all();
      items = res?.results || [];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const res = await env.DB.prepare(
        "SELECT id, subject, preheader, body_html, body_text, send_at, status, sent_at, created_at, updated_at FROM newsletters ORDER BY send_at DESC LIMIT 100",
      ).all();
      items = (res?.results || []).map((row) => ({ ...row, target_tag: null }));
    }
    return jsonResponse({ items });
  }

  if (method === "POST" && path === "/api/dashboard/newsletters") {
    const body = await parseJsonBody(request);
    const subject = String(body.subject || "").trim();
    if (!subject) {
      return jsonResponse({ ok: false, error: "Newsletter subject is required" }, 400);
    }
    const id = String(body.id || "").trim() || randomId("nl");
    const mdRaw = body.body_md ?? body.body_markdown ?? body.markdown;
    const bodyHtml = typeof mdRaw === "string" ? renderMarkdown(mdRaw) : String(body.body_html || "");
    const bodyText =
      typeof body.body_text === "string"
        ? body.body_text
        : typeof mdRaw === "string"
          ? mdRaw
          : null;
    const targetTag = typeof body.target_tag === "string" && body.target_tag.trim() ? body.target_tag.trim() : null;
    const sendAt = String(body.send_at || nowIso).trim() || nowIso;
    const allowedStatuses = new Set(["draft", "queued", "canceled", "dismissed"]);
    const status = body.status && allowedStatuses.has(body.status) ? body.status : "queued";

    try {
      await env.DB.prepare(
        `INSERT INTO newsletters (id, subject, preheader, body_html, body_text, target_tag, send_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           subject = excluded.subject,
           preheader = excluded.preheader,
           body_html = excluded.body_html,
           body_text = excluded.body_text,
           target_tag = excluded.target_tag,
           send_at = excluded.send_at,
           status = excluded.status,
           updated_at = excluded.updated_at`,
      )
        .bind(
          id,
          subject,
          body.preheader || null,
          bodyHtml,
          bodyText,
          targetTag,
          sendAt,
          status,
          nowIso,
          nowIso,
        )
        .run();
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      await env.DB.prepare(
        `INSERT INTO newsletters (id, subject, preheader, body_html, body_text, send_at, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           subject = excluded.subject,
           preheader = excluded.preheader,
           body_html = excluded.body_html,
           body_text = excluded.body_text,
           send_at = excluded.send_at,
           status = excluded.status,
           updated_at = excluded.updated_at`,
      )
        .bind(
          id,
          subject,
          body.preheader || null,
          bodyHtml,
          bodyText,
          sendAt,
          status,
          nowIso,
          nowIso,
        )
        .run();
    }

    const saved = await env.DB.prepare("SELECT * FROM newsletters WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, item: { target_tag: null, ...saved } });
  }

  if (
    method === "POST" &&
    path.startsWith("/api/dashboard/newsletters/") &&
    path.endsWith("/test-send")
  ) {
    const id = decodeURIComponent(
      path.slice("/api/dashboard/newsletters/".length, -"/test-send".length),
    );
    const issue = await env.DB.prepare("SELECT * FROM newsletters WHERE id = ?").bind(id).first();
    if (!issue) {
      return jsonResponse({ ok: false, error: "Newsletter not found" }, 404);
    }
    const body = await parseJsonBody(request);
    const to = String(body.to || "").trim();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      return jsonResponse({ ok: false, error: "Valid 'to' email address is required" }, 400);
    }

    const settings = await loadSettings(env);
    const config = await loadConfig(env, request.url);
    try {
      const sent = await sendConfiguredEmail(
        {
          to,
          fromEmail: settings.from_email || config.email.from_email,
          fromName: settings.from_name || config.email.from_name,
          replyTo: settings.reply_to || config.email.reply_to,
          subject: `[TEST] ${issue.subject}`,
          html: issue.body_html,
          text: issue.body_text || undefined,
        },
        settings,
      );
      return jsonResponse({ ok: true, to, messageId: sent?.messageId || null });
    } catch (err) {
      return jsonResponse({ ok: false, error: err?.message || "Test send failed" }, 500);
    }
  }

  if (method === "GET" && path === "/api/dashboard/subscribers") {
    let rows = [];
    try {
      const res = await env.DB.prepare(
        "SELECT id, email, status, tags, confirmed_at, created_at FROM subscribers ORDER BY created_at DESC LIMIT 200",
      ).all();
      rows = res?.results || [];
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      const res = await env.DB.prepare(
        "SELECT id, email, status, confirmed_at, created_at FROM subscribers ORDER BY created_at DESC LIMIT 200",
      ).all();
      rows = (res?.results || []).map((r) => ({ ...r, tags: "[]" }));
    }
    const tagFilter = String(url.searchParams.get("tag") || "").trim().toLowerCase();
    let items = rows.map((row) => ({
      ...row,
      email: demoMode ? maskEmail(row.email) : row.email,
      tags: parseTagList(row.tags),
    }));
    if (tagFilter) {
      items = items.filter((row) => row.tags.some((t) => t.toLowerCase() === tagFilter));
    }
    return jsonResponse({ items });
  }

  if (method === "POST" && path.startsWith("/api/dashboard/subscribers/")) {
    const idParam = decodeURIComponent(path.slice("/api/dashboard/subscribers/".length));
    const subId = /^\d+$/.test(idParam) ? Number(idParam) : idParam;
    let existing = null;
    try {
      existing = await env.DB.prepare(
        "SELECT id, email, status, tags, confirmed_at, created_at FROM subscribers WHERE id = ?",
      )
        .bind(subId)
        .first();
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
      existing = await env.DB.prepare(
        "SELECT id, email, status, confirmed_at, created_at FROM subscribers WHERE id = ?",
      )
        .bind(subId)
        .first();
    }
    if (!existing) {
      return jsonResponse({ ok: false, error: "Subscriber not found" }, 404);
    }

    const body = await parseJsonBody(request);
    let nextTags = parseTagList(existing.tags);
    if (body.tags !== undefined) {
      nextTags = parseTagList(body.tags);
    } else {
      if (body.add_tag) {
        nextTags = parseTagList([...nextTags, ...parseTagList(body.add_tag)]);
      }
      if (body.remove_tag) {
        const removeSet = new Set(parseTagList(body.remove_tag).map((t) => t.toLowerCase()));
        nextTags = nextTags.filter((t) => !removeSet.has(t.toLowerCase()));
      }
    }

    try {
      await env.DB.prepare("UPDATE subscribers SET tags = ? WHERE id = ?")
        .bind(JSON.stringify(nextTags), existing.id)
        .run();
    } catch (err) {
      if (!isMissingSchemaError(err)) throw err;
    }

    if (existing.status === "active" && nextTags.length > 0) {
      await enrollSubscriberInAutomations(env.DB, existing.id, nextTags, nowIso);
    }

    return jsonResponse({
      ok: true,
      item: {
        id: existing.id,
        email: demoMode ? maskEmail(existing.email) : existing.email,
        status: existing.status,
        tags: nextTags,
        confirmed_at: existing.confirmed_at,
        created_at: existing.created_at,
      },
    });
  }

  if (method === "GET" && path === "/api/dashboard/automations") {
    try {
      const autoRes = await env.DB.prepare(
        "SELECT * FROM automations ORDER BY created_at ASC, id ASC",
      ).all();
      const stepsRes = await env.DB.prepare(
        "SELECT * FROM automation_steps ORDER BY step_order ASC, created_at ASC",
      ).all();
      const enrollRes = await env.DB.prepare(
        `SELECT automation_id,
                COUNT(*) AS enrolled_count,
                SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
         FROM automation_enrollments
         GROUP BY automation_id`,
      ).all();

      const stepsByAuto = new Map();
      for (const s of stepsRes?.results || []) {
        if (!stepsByAuto.has(s.automation_id)) stepsByAuto.set(s.automation_id, []);
        stepsByAuto.get(s.automation_id).push(s);
      }
      const countsByAuto = new Map();
      for (const c of enrollRes?.results || []) {
        countsByAuto.set(c.automation_id, {
          enrolled_count: Number(c.enrolled_count || 0),
          active_count: Number(c.active_count || 0),
          completed_count: Number(c.completed_count || 0),
        });
      }

      const items = (autoRes?.results || []).map((a) => {
        const counts = countsByAuto.get(a.id) || {
          enrolled_count: 0,
          active_count: 0,
          completed_count: 0,
        };
        return {
          ...a,
          ...counts,
          steps: stepsByAuto.get(a.id) || [],
        };
      });
      return jsonResponse({ items });
    } catch (err) {
      if (isMissingSchemaError(err)) return jsonResponse({ items: [] });
      throw err;
    }
  }

  if (method === "POST" && path === "/api/dashboard/automations") {
    const body = await parseJsonBody(request);
    const rawName = String(body.name || body.automation || "").trim();
    const id = String(body.id || "").trim() || slugify(rawName) || randomId("auto");
    const existing = await env.DB.prepare("SELECT * FROM automations WHERE id = ?").bind(id).first();

    const name = rawName || existing?.name || "";
    if (!name) {
      return jsonResponse({ ok: false, error: "Automation name is required" }, 400);
    }

    const allowedStatuses = new Set(["active", "paused", "draft"]);
    const status =
      body.status && allowedStatuses.has(String(body.status).trim())
        ? String(body.status).trim()
        : existing?.status || "active";
    const triggerTag =
      body.trigger_tag !== undefined
        ? String(body.trigger_tag || "").trim() || "*"
        : existing?.trigger_tag || "*";

    const rawSteps = Array.isArray(body.steps)
      ? body.steps
      : typeof body.subject === "string" && body.subject.trim()
        ? [body]
        : [];

    const existingStepsRes = await env.DB.prepare(
      "SELECT * FROM automation_steps WHERE automation_id = ? ORDER BY step_order ASC",
    )
      .bind(id)
      .all();
    const existingSteps = existingStepsRes?.results || [];
    let maxStepOrder = existingSteps.reduce((acc, s) => Math.max(acc, Number(s.step_order || 0)), 0);

    const spoilerRules = await loadActiveSpoilerRules(env);
    const preparedSteps = [];
    for (const s of rawSteps) {
      const subject = String(s.subject || "").trim();
      if (!subject) {
        return jsonResponse({ ok: false, error: "Automation step subject is required" }, 400);
      }
      const mdRaw = s.body_md ?? s.body_markdown ?? s.markdown;
      const bodyHtml = typeof mdRaw === "string" ? renderMarkdown(mdRaw) : String(s.body_html || "");
      const bodyText =
        typeof s.body_text === "string"
          ? s.body_text
          : typeof mdRaw === "string"
            ? mdRaw
            : bodyHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      const preheader = s.preheader ? String(s.preheader).trim() : null;

      const checkText = `${subject}\n${preheader || ""}\n${bodyText || bodyHtml}`;
      const hits = await checkDispatchSpoilers(checkText, env, spoilerRules);
      if (hits.length > 0) {
        return jsonResponse(
          { ok: false, error: "Spoiler guard blocked this automation step.", hits },
          400,
        );
      }

      const stepOrder =
        Number.isInteger(Number(s.step_order)) && Number(s.step_order) >= 1
          ? Number(s.step_order)
          : ++maxStepOrder;
      const delayDays =
        Number.isFinite(Number(s.delay_days)) && Number(s.delay_days) >= 0
          ? Math.floor(Number(s.delay_days))
          : 0;
      const matchByOrder = existingSteps.find((ex) => Number(ex.step_order) === stepOrder);
      const stepId =
        String(s.step_id || s.id || "").trim() ||
        matchByOrder?.id ||
        `${id}-step-${stepOrder}`;

      preparedSteps.push({
        id: stepId,
        automation_id: id,
        step_order: stepOrder,
        delay_days: delayDays,
        subject,
        preheader,
        body_html: bodyHtml,
        body_text: bodyText,
      });
    }

    await env.DB.prepare(
      `INSERT INTO automations (id, name, trigger_tag, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         trigger_tag = excluded.trigger_tag,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    )
      .bind(id, name, triggerTag, status, existing?.created_at || nowIso, nowIso)
      .run();

    for (const st of preparedSteps) {
      await env.DB.prepare(
        `INSERT INTO automation_steps (id, automation_id, step_order, delay_days, subject, preheader, body_html, body_text, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           automation_id = excluded.automation_id,
           step_order = excluded.step_order,
           delay_days = excluded.delay_days,
           subject = excluded.subject,
           preheader = excluded.preheader,
           body_html = excluded.body_html,
           body_text = excluded.body_text,
           updated_at = excluded.updated_at`,
      )
        .bind(
          st.id,
          st.automation_id,
          st.step_order,
          st.delay_days,
          st.subject,
          st.preheader,
          st.body_html,
          st.body_text,
          nowIso,
          nowIso,
        )
        .run();
    }

    const savedAuto = await env.DB.prepare("SELECT * FROM automations WHERE id = ?").bind(id).first();
    const savedSteps =
      (
        await env.DB.prepare(
          "SELECT * FROM automation_steps WHERE automation_id = ? ORDER BY step_order ASC",
        )
          .bind(id)
          .all()
      )?.results || [];
    const enrollCounts = await env.DB.prepare(
      `SELECT COUNT(*) AS enrolled_count,
              SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active_count,
              SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed_count
       FROM automation_enrollments WHERE automation_id = ?`,
    )
      .bind(id)
      .first();

    return jsonResponse({
      ok: true,
      item: {
        ...savedAuto,
        enrolled_count: Number(enrollCounts?.enrolled_count || 0),
        active_count: Number(enrollCounts?.active_count || 0),
        completed_count: Number(enrollCounts?.completed_count || 0),
        steps: savedSteps,
      },
    });
  }

  if (method === "GET" && path === "/api/dashboard/replies") {
    const res = await env.DB.prepare(
      "SELECT * FROM social_replies ORDER BY received_at DESC LIMIT 100",
    ).all();
    return jsonResponse({ items: res?.results || [] });
  }

  if (method === "POST" && (path === "/api/dashboard/replies" || path.startsWith("/api/dashboard/replies/"))) {
    const body = await parseJsonBody(request);
    const id = path.startsWith("/api/dashboard/replies/")
      ? decodeURIComponent(path.slice("/api/dashboard/replies/".length))
      : String(body.id || "");
    if (!id) return jsonResponse({ ok: false, error: "Reply id required" }, 400);

    const existing = await env.DB.prepare("SELECT * FROM social_replies WHERE id = ?").bind(id).first();
    if (!existing) return jsonResponse({ ok: false, error: "Reply not found" }, 404);

    const action = String(body.action || "").toLowerCase();
    const statusMap = { approve: "approved", skip: "skipped", hold: "held" };
    let nextStatus = statusMap[action] || (body.status ? String(body.status) : existing.status);
    const replyText = typeof body.reply_text === "string" ? body.reply_text : existing.reply_text;
    const note = typeof body.decision_note === "string" ? body.decision_note : existing.decision_note;

    if (replyText && String(replyText).trim() && (nextStatus === "approved" || body.send_now)) {
      const hits = await checkDispatchSpoilers(replyText, env);
      if (hits.length > 0) {
        return jsonResponse({ ok: false, error: "Spoiler guard blocked this reply.", hits }, 400);
      }
    }

    if (body.send_now && replyText && String(replyText).trim() && String(existing.platform || "bluesky").toLowerCase() === "bluesky") {
      const settings = await loadSettings(env);
      try {
        const res = await postBlueskyReply({ ...existing, reply_text: replyText.trim() }, settings);
        await env.DB.prepare(
          `UPDATE social_replies
           SET status = 'posted', reply_text = ?, decision_note = ?, decided_by = 'dashboard', decided_at = ?, remote_id = ?, posted_at = ?, error = NULL, updated_at = ?
           WHERE id = ?`,
        )
          .bind(replyText.trim(), note, nowIso, res.remoteId || null, nowIso, nowIso, id)
          .run();
        const updated = await env.DB.prepare("SELECT * FROM social_replies WHERE id = ?").bind(id).first();
        return jsonResponse({ ok: true, item: updated });
      } catch (err) {
        const errMsg = err?.message || String(err);
        await env.DB.prepare(
          `UPDATE social_replies
           SET status = 'failed', reply_text = ?, decision_note = ?, decided_by = 'dashboard', decided_at = ?, error = ?, updated_at = ?
           WHERE id = ?`,
        )
          .bind(replyText.trim(), note, nowIso, errMsg, nowIso, id)
          .run();
        const updated = await env.DB.prepare("SELECT * FROM social_replies WHERE id = ?").bind(id).first();
        return jsonResponse({ ok: false, error: errMsg, item: updated }, 502);
      }
    }

    await env.DB.prepare(
      `UPDATE social_replies
       SET status = ?, reply_text = ?, decision_note = ?, decided_by = 'dashboard', decided_at = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(nextStatus, replyText, note, nowIso, nowIso, id)
      .run();

    const updated = await env.DB.prepare("SELECT * FROM social_replies WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, item: updated });
  }

  if (method === "GET" && path === "/api/dashboard/announcements") {
    const res = await env.DB.prepare(
      "SELECT * FROM announcements ORDER BY priority ASC, starts_at DESC",
    ).all();
    return jsonResponse({ items: res?.results || [] });
  }

  if (method === "POST" && path === "/api/dashboard/announcements") {
    const body = await parseJsonBody(request);
    const existing = body.id
      ? await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(String(body.id)).first()
      : null;

    const title =
      typeof body.title === "string" && body.title.trim()
        ? body.title.trim()
        : existing?.title || "";
    if (!title) return jsonResponse({ ok: false, error: "Announcement title is required" }, 400);

    const id = String(body.id || randomId("ann"));
    const isActive =
      body.is_active === undefined ? (existing ? existing.is_active : 1) : body.is_active ? 1 : 0;
    const startsAt = body.starts_at || existing?.starts_at || nowIso;
    const endsAt = body.ends_at !== undefined ? body.ends_at : existing?.ends_at || null;
    const priority = Number.isFinite(Number(body.priority))
      ? Number(body.priority)
      : existing?.priority ?? 10;

    await env.DB.prepare(
      `INSERT INTO announcements (id, eyebrow, title, body, cta_label, cta_url, starts_at, ends_at, is_active, priority, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         eyebrow = excluded.eyebrow,
         title = excluded.title,
         body = excluded.body,
         cta_label = excluded.cta_label,
         cta_url = excluded.cta_url,
         starts_at = excluded.starts_at,
         ends_at = excluded.ends_at,
         is_active = excluded.is_active,
         priority = excluded.priority,
         updated_at = excluded.updated_at`,
    )
      .bind(
        id,
        body.eyebrow !== undefined ? body.eyebrow || null : existing?.eyebrow || null,
        title,
        body.body !== undefined ? body.body || null : existing?.body || null,
        body.cta_label !== undefined ? body.cta_label || null : existing?.cta_label || null,
        body.cta_url !== undefined ? body.cta_url || null : existing?.cta_url || null,
        startsAt,
        endsAt,
        isActive,
        priority,
        existing?.created_at || nowIso,
        nowIso,
      )
      .run();

    const saved = await env.DB.prepare("SELECT * FROM announcements WHERE id = ?").bind(id).first();
    return jsonResponse({ ok: true, item: saved });
  }

  if (method === "DELETE" && path.startsWith("/api/dashboard/announcements/")) {
    const id = decodeURIComponent(path.slice("/api/dashboard/announcements/".length));
    const existing = await env.DB.prepare("SELECT id FROM announcements WHERE id = ?").bind(id).first();
    if (!existing) {
      return jsonResponse({ ok: false, error: "Announcement not found" }, 404);
    }
    await env.DB.prepare("DELETE FROM announcements WHERE id = ?").bind(id).run();
    return jsonResponse({ ok: true, deleted: id });
  }

  if (method === "GET" && path === "/api/dashboard/media") {
    const items = [];
    const seenUrls = new Set();
    const resolveUrl = (raw) => {
      const s = String(raw || "").trim();
      if (!s) return "";
      if (/^https?:\/\//i.test(s) || s.startsWith("/")) return s;
      return `/media/${s.replace(/^\/+/, "")}`;
    };

    const booksRes = await env.DB.prepare(
      "SELECT book_id, title, cover_path FROM books_catalog ORDER BY number ASC",
    ).all();
    for (const b of booksRes?.results || []) {
      const u = resolveUrl(b.cover_path);
      if (u && !seenUrls.has(u)) {
        seenUrls.add(u);
        items.push({
          key: String(b.cover_path || ""),
          url: u,
          label: `${b.title || b.book_id} Cover`,
          source: "book",
          content_type: "image/jpeg",
        });
      }
    }

    const postsRes = await env.DB.prepare(
      "SELECT id, title, hero_image FROM posts WHERE hero_image IS NOT NULL AND TRIM(hero_image) != '' ORDER BY publish_at DESC LIMIT 50",
    ).all();
    for (const p of postsRes?.results || []) {
      const u = resolveUrl(p.hero_image);
      if (u && !seenUrls.has(u)) {
        seenUrls.add(u);
        items.push({
          key: String(p.hero_image || ""),
          url: u,
          label: p.title || p.id,
          source: "post",
          content_type: "image/jpeg",
        });
      }
    }

    if (env?.PUBLIC_MEDIA && typeof env.PUBLIC_MEDIA.list === "function") {
      try {
        const listed = await env.PUBLIC_MEDIA.list({ limit: 100 });
        for (const obj of listed?.objects || []) {
          const u = `/media/${String(obj.key || "").replace(/^\/+/, "")}`;
          if (!seenUrls.has(u)) {
            seenUrls.add(u);
            items.push({
              key: obj.key,
              url: u,
              label: obj.key,
              source: "r2",
              content_type: obj.httpMetadata?.contentType || "application/octet-stream",
            });
          }
        }
      } catch {
        // Ignore R2 listing errors gracefully.
      }
    }

    return jsonResponse({ ok: true, items });
  }

  if (method === "POST" && path === "/api/dashboard/media") {
    const body = await parseJsonBody(request);
    const key = String(body.key || "").replace(/^\/+/, "").trim();
    if (!key || key.split("/").some((seg) => seg === ".." || seg === "")) {
      return jsonResponse({ ok: false, error: "Valid media key is required" }, 400);
    }
    const bytes = decodeBase64ToBytes(body.data_base64);
    if (!bytes || bytes.byteLength === 0) {
      return jsonResponse({ ok: false, error: "Valid data_base64 payload is required" }, 400);
    }
    if (!env?.PUBLIC_MEDIA || typeof env.PUBLIC_MEDIA.put !== "function") {
      return jsonResponse({ ok: false, error: "PUBLIC_MEDIA R2 bucket is not bound" }, 503);
    }
    const contentType = String(body.content_type || "application/octet-stream").trim();
    await env.PUBLIC_MEDIA.put(key, bytes, {
      httpMetadata: { contentType },
    });
    return jsonResponse({
      ok: true,
      url: `/media/${key}`,
      key,
      bytes: bytes.byteLength,
    });
  }

  if (method === "POST" && path === "/api/dashboard/scheduler/dry-run") {
    const body = await parseJsonBody(request);
    const targetIso = String(body?.now || nowIso);

    const activeRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM subscribers WHERE status = 'active'",
    ).first();
    const activeSubscribers = Number(activeRow?.cnt || 0);

    const dueNewsletters =
      (
        await env.DB.prepare(
          `SELECT id, subject, send_at, status FROM newsletters
           WHERE status IN ('queued', 'sending') AND send_at <= ?
           ORDER BY send_at ASC`,
        )
          .bind(targetIso)
          .all()
      )?.results || [];

    const dueSocialPosts =
      (
        await env.DB.prepare(
          `SELECT id, platform, body, post_at, status FROM social_posts
           WHERE status IN ('queued', 'processing')
             AND post_at <= ?
             AND (next_retry_at IS NULL OR next_retry_at <= ?)
           ORDER BY post_at ASC`,
        )
          .bind(targetIso, targetIso)
          .all()
      )?.results || [];

    const spoilerRules = await loadActiveSpoilerRules(env);
    const spoilerHits = [];
    for (const row of dueSocialPosts) {
      const hits = await checkDispatchSpoilers(row.body, env, spoilerRules);
      if (hits.length > 0) {
        spoilerHits.push({ kind: "social", id: row.id, platform: row.platform, hits });
      }
    }

    const dueNlRows =
      (
        await env.DB.prepare(
          `SELECT id, subject, body_html, body_text FROM newsletters
           WHERE status IN ('queued', 'sending') AND send_at <= ?
           ORDER BY send_at ASC`,
        )
          .bind(targetIso)
          .all()
      )?.results || [];
    for (const nl of dueNlRows) {
      const text = `${nl.subject || ""}\n${nl.body_text || nl.body_html || ""}`;
      const hits = await checkDispatchSpoilers(text, env, spoilerRules);
      if (hits.length > 0) {
        spoilerHits.push({ kind: "newsletter", id: nl.id, subject: nl.subject, hits });
      }
    }

    return jsonResponse({
      ok: true,
      now: targetIso,
      activeSubscribers,
      dueNewsletters,
      dueSocialPosts,
      spoilerHits,
    });
  }

  if (method === "POST" && path === "/api/dashboard/spoiler-check") {
    const body = await parseJsonBody(request);
    const text = String(body?.text || "");
    const spoilerRules = await loadActiveSpoilerRules(env);
    const hits = text.trim() ? await checkDispatchSpoilers(text, env, spoilerRules) : [];
    return jsonResponse({
      ok: true,
      blocked: hits.length > 0,
      hits,
      rules: spoilerRules.map((r) => ({
        book_id: r.book_id,
        title: r.title,
        status: r.status,
        terms_count: r.terms.length,
      })),
    });
  }

  return jsonResponse({ ok: false, error: "Not Found" }, 404);
}
