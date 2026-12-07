import { encryptValue, decryptValue, oauth1Header, awsSigV4Headers } from "../lib/crypto.mjs";
import { findSpoilerHits } from "../lib/tokens.mjs";

const FORTY_FIVE_DAYS_MS = 45 * 24 * 60 * 60 * 1000;

const ENV_SETTINGS_MAP = {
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

function base64EncodeUtf8(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function readJsonResponse(res, label) {
  const raw = await res.text();
  let data = null;
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = { message: raw };
  }
  if (!res.ok) {
    const errMsg = data?.error?.message || data?.message || data?.error || raw || `HTTP ${res.status}`;
    const err = new Error(`${label} HTTP ${res.status}: ${errMsg}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function loadSettings(env) {
  const settings = {};
  for (const [key, envName] of Object.entries(ENV_SETTINGS_MAP)) {
    if (env?.[envName]) settings[key] = String(env[envName]);
  }
  if (!settings.ses_region) settings.ses_region = "us-east-1";

  const plainKeys = new Set([
    "press_config",
    "meta_token_refreshed_at",
    "threads_token_refreshed_at",
    "email_provider",
    "from_email",
    "from_name",
    "reply_to",
    "ses_region",
    "meta_app_id",
  ]);

  if (env?.DB) {
    const res = await env.DB.prepare("SELECT key, value FROM settings").all();
    const rows = res?.results || [];
    for (const row of rows) {
      if (!row || !row.key) continue;
      let val = row.value;
      if (env.SETTINGS_KEY && typeof val === "string" && !plainKeys.has(row.key)) {
        const decrypted = await decryptValue(env.SETTINGS_KEY, val);
        if (decrypted !== null) {
          val = decrypted;
        }
      }
      if (val !== undefined && val !== null && val !== "") {
        settings[row.key] = val;
      }
    }
  }
  return settings;
}

function isTokenStale(refreshedAtIso, nowMs) {
  if (!refreshedAtIso) return true;
  const parsed = Date.parse(refreshedAtIso);
  if (Number.isNaN(parsed)) return true;
  return nowMs - parsed > FORTY_FIVE_DAYS_MS;
}

async function persistSetting(db, key, value, hint, nowIso) {
  await db
    .prepare(
      `INSERT INTO settings (key, value, hint, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, hint = excluded.hint, updated_at = excluded.updated_at`,
    )
    .bind(key, value, hint, nowIso)
    .run();
}

export async function refreshMetaTokens(env, settings, nowIso = new Date().toISOString()) {
  const refreshed = [];
  if (!env?.DB || !settings) return { refreshed };

  const parsedNow = Date.parse(nowIso);
  const nowMs = Number.isNaN(parsedNow) ? Date.now() : parsedNow;

  const appId = settings.meta_app_id || env?.META_APP_ID || "";
  const appSecret = settings.meta_app_secret || env?.META_APP_SECRET || "";

  if (
    settings.meta_access_token &&
    appId &&
    appSecret &&
    isTokenStale(settings.meta_token_refreshed_at, nowMs)
  ) {
    try {
      const url = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
      url.searchParams.set("grant_type", "fb_exchange_token");
      url.searchParams.set("client_id", String(appId));
      url.searchParams.set("client_secret", String(appSecret));
      url.searchParams.set("fb_exchange_token", String(settings.meta_access_token));
      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        if (data?.access_token) {
          const nextToken = String(data.access_token);
          const stored = env.SETTINGS_KEY
            ? await encryptValue(env.SETTINGS_KEY, nextToken)
            : nextToken;
          const hint = nextToken.length <= 4 ? "••••" : `••••${nextToken.slice(-4)}`;
          await persistSetting(env.DB, "meta_access_token", stored, hint, nowIso);
          await persistSetting(env.DB, "meta_token_refreshed_at", nowIso, nowIso, nowIso);
          settings.meta_access_token = nextToken;
          settings.meta_token_refreshed_at = nowIso;
          refreshed.push("meta_access_token");
        }
      }
    } catch {
      // Do not fail scheduled dispatches on token refresh failure.
    }
  }

  if (
    settings.threads_access_token &&
    isTokenStale(settings.threads_token_refreshed_at, nowMs)
  ) {
    try {
      const url = new URL("https://graph.threads.net/refresh_access_token");
      url.searchParams.set("grant_type", "th_refresh_token");
      url.searchParams.set("access_token", String(settings.threads_access_token));
      const res = await fetch(url.toString());
      if (res.ok) {
        const data = await res.json();
        if (data?.access_token) {
          const nextToken = String(data.access_token);
          const stored = env.SETTINGS_KEY
            ? await encryptValue(env.SETTINGS_KEY, nextToken)
            : nextToken;
          const hint = nextToken.length <= 4 ? "••••" : `••••${nextToken.slice(-4)}`;
          await persistSetting(env.DB, "threads_access_token", stored, hint, nowIso);
          await persistSetting(env.DB, "threads_token_refreshed_at", nowIso, nowIso, nowIso);
          settings.threads_access_token = nextToken;
          settings.threads_token_refreshed_at = nowIso;
          refreshed.push("threads_access_token");
        }
      }
    } catch {
      // Do not fail scheduled dispatches on token refresh failure.
    }
  }

  return { refreshed };
}

export function isPermanentSocialError(msg) {
  const text = String(msg || "").toLowerCase();
  if (!text) return false;
  if (
    text.includes("429") ||
    text.includes("500") ||
    text.includes("502") ||
    text.includes("503") ||
    text.includes("504") ||
    text.includes("rate limit") ||
    text.includes("timeout") ||
    text.includes("temporarily unavailable") ||
    text.includes("network") ||
    text.includes("fetch failed")
  ) {
    return false;
  }
  return (
    text.includes("401") ||
    text.includes("403") ||
    text.includes("400") ||
    text.includes("unauthorized") ||
    text.includes("forbidden") ||
    text.includes("invalid token") ||
    text.includes("expired") ||
    text.includes("oauth") ||
    text.includes("authentication") ||
    text.includes("requires media_url") ||
    text.includes("missing media_url") ||
    text.includes("spoiler") ||
    text.includes("suspended") ||
    text.includes("malformed")
  );
}

export function isPermanentSendError(msg) {
  const text = String(msg || "").toLowerCase();
  if (!text) return false;
  if (
    text.includes("429") ||
    text.includes("500") ||
    text.includes("502") ||
    text.includes("503") ||
    text.includes("504") ||
    text.includes("throttl") ||
    text.includes("timeout") ||
    text.includes("network")
  ) {
    return false;
  }
  return (
    text.includes("550") ||
    text.includes("bounce") ||
    text.includes("mailbox unavailable") ||
    text.includes("user unknown") ||
    text.includes("invalid recipient") ||
    text.includes("suppressed") ||
    text.includes("401") ||
    text.includes("403") ||
    text.includes("invalid credentials") ||
    text.includes("missing email")
  );
}

export async function loadActiveSpoilerRules(env) {
  if (!env?.DB) return [];
  const res = await env.DB.prepare(
    "SELECT book_id, title, status, spoiler_guard FROM books_catalog WHERE status != 'published'",
  ).all();
  const rules = [];
  for (const row of res?.results || []) {
    if (!row?.spoiler_guard) continue;
    let parsed = null;
    try {
      parsed = typeof row.spoiler_guard === "string" ? JSON.parse(row.spoiler_guard) : row.spoiler_guard;
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== "object") continue;
    const terms = [];
    if (parsed.antagonist_name) terms.push(parsed.antagonist_name);
    if (Array.isArray(parsed.forbidden_terms)) {
      for (const t of parsed.forbidden_terms) {
        if (t) terms.push(t);
      }
    }
    if (terms.length) {
      rules.push({
        book_id: row.book_id,
        title: row.title,
        status: row.status,
        antagonist_name: parsed.antagonist_name || "",
        forbidden_terms: Array.isArray(parsed.forbidden_terms) ? parsed.forbidden_terms : [],
        terms,
      });
    }
  }
  return rules;
}

export async function checkDispatchSpoilers(text, env, spoilerRules = null) {
  const rules = spoilerRules ?? (await loadActiveSpoilerRules(env));
  if (!rules || (Array.isArray(rules) && rules.length === 0)) return [];
  const hits = findSpoilerHits(text || "", rules);
  return Array.isArray(hits) ? hits : [];
}

export async function createBlueskySession(settings) {
  if (!settings.bluesky_handle || !settings.bluesky_app_password) {
    throw new Error("401 Missing Bluesky credentials");
  }
  const res = await fetch("https://bsky.social/xrpc/com.atproto.server.createSession", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      identifier: settings.bluesky_handle,
      password: settings.bluesky_app_password,
    }),
  });
  return readJsonResponse(res, "Bluesky createSession");
}

function extractBlueskyLinkFacets(text) {
  const src = String(text || "");
  if (!src) return [];
  const encoder = new TextEncoder();
  const facets = [];
  const re = /https?:\/\/[^\s<>()]+/g;
  let match;
  while ((match = re.exec(src)) !== null) {
    let rawUrl = match[0];
    while (rawUrl.length > 0 && /[.,!?;:)\]]$/.test(rawUrl)) {
      rawUrl = rawUrl.slice(0, -1);
    }
    if (!rawUrl) continue;
    const byteStart = encoder.encode(src.slice(0, match.index)).byteLength;
    const byteEnd = byteStart + encoder.encode(rawUrl).byteLength;
    facets.push({
      index: { byteStart, byteEnd },
      features: [{ $type: "app.bsky.richtext.facet#link", uri: rawUrl }],
    });
  }
  return facets;
}

export async function postBluesky(row, settings) {
  const session = await createBlueskySession(settings);
  const text = String(row.body || "");
  const facets = extractBlueskyLinkFacets(text);
  const record = {
    $type: "app.bsky.feed.post",
    text,
    createdAt: new Date().toISOString(),
    ...(facets.length ? { facets } : {}),
  };

  let attachedImage = false;
  if (row.media_url && row.media_type !== "video") {
    try {
      const imgRes = await fetch(row.media_url);
      if (imgRes.ok) {
        const ct = String(imgRes.headers.get("content-type") || "image/png").split(";")[0].trim();
        const bytes = await imgRes.arrayBuffer();
        const uploadRes = await fetch("https://bsky.social/xrpc/com.atproto.repo.uploadBlob", {
          method: "POST",
          headers: {
            "content-type": ct || "image/png",
            authorization: `Bearer ${session.accessJwt}`,
          },
          body: bytes,
        });
        const uploaded = await readJsonResponse(uploadRes, "Bluesky uploadBlob");
        if (uploaded?.blob) {
          record.embed = {
            $type: "app.bsky.embed.images",
            images: [
              {
                alt: String(row.media_alt || text || "Book promotional image").slice(0, 120),
                image: uploaded.blob,
              },
            ],
          };
          attachedImage = true;
        }
      }
    } catch {
      // Fall back to external card embed if media upload cannot complete.
    }
  }

  if (!attachedImage && row.link_url) {
    record.embed = {
      $type: "app.bsky.embed.external",
      external: {
        uri: row.link_url,
        title: row.link_url,
        description: "",
      },
    };
  }
  const res = await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${session.accessJwt}`,
    },
    body: JSON.stringify({
      repo: session.did,
      collection: "app.bsky.feed.post",
      record,
    }),
  });
  const data = await readJsonResponse(res, "Bluesky createRecord");
  return { status: "posted", remoteId: data.uri || data.cid || "" };
}

export async function postBlueskyReply(replyRow, settings) {
  const text = String(replyRow?.reply_text || "").trim();
  if (!text) {
    throw new Error("Missing reply_text for Bluesky reply");
  }
  const session = await createBlueskySession(settings);
  const facets = extractBlueskyLinkFacets(text);
  const parentUri = replyRow.id;
  const parentCid = replyRow.cid;
  const rootUri = replyRow.root_uri || parentUri;
  const rootCid = replyRow.root_cid || parentCid;
  if (!parentUri || !parentCid) {
    throw new Error("Reply record missing parent URI or CID");
  }
  const record = {
    $type: "app.bsky.feed.post",
    text,
    createdAt: new Date().toISOString(),
    reply: {
      root: { uri: rootUri, cid: rootCid },
      parent: { uri: parentUri, cid: parentCid },
    },
    ...(facets.length ? { facets } : {}),
  };
  const res = await fetch("https://bsky.social/xrpc/com.atproto.repo.createRecord", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${session.accessJwt}`,
    },
    body: JSON.stringify({
      repo: session.did,
      collection: "app.bsky.feed.post",
      record,
    }),
  });
  const data = await readJsonResponse(res, "Bluesky reply createRecord");
  return { status: "posted", remoteId: data.uri || data.cid || "" };
}

export async function testSocialConnection(platform, settings) {
  const plat = String(platform || "").trim().toLowerCase();
  try {
    if (plat === "bluesky") {
      const session = await createBlueskySession(settings || {});
      return {
        ok: true,
        platform: "bluesky",
        account: session.handle || settings.bluesky_handle || "connected",
      };
    }
    if (plat === "x") {
      if (
        !settings?.x_api_key ||
        !settings?.x_api_secret ||
        !settings?.x_access_token ||
        !settings?.x_access_secret
      ) {
        return { ok: false, platform: "x", error: "Missing X OAuth 1.0a API key/secret or access tokens." };
      }
      const url = "https://api.twitter.com/2/users/me";
      const authHeader = await oauth1Header({
        method: "GET",
        url,
        consumerKey: settings.x_api_key,
        consumerSecret: settings.x_api_secret,
        token: settings.x_access_token,
        tokenSecret: settings.x_access_secret,
      });
      const authorization = typeof authHeader === "string" ? authHeader : authHeader?.Authorization || "";
      const res = await fetch(url, { headers: { authorization } });
      const data = await readJsonResponse(res, "X users/me");
      const username = data?.data?.username || data?.data?.id || "connected";
      return {
        ok: true,
        platform: "x",
        account: String(username).startsWith("@") ? String(username) : `@${username}`,
      };
    }
    if (plat === "instagram") {
      if (!settings?.ig_user_id || !settings?.meta_access_token) {
        return { ok: false, platform: "instagram", error: "Missing Instagram Business ID or Meta Access Token." };
      }
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(settings.ig_user_id)}?fields=id,username&access_token=${encodeURIComponent(settings.meta_access_token)}`;
      const res = await fetch(url);
      const data = await readJsonResponse(res, "Instagram account check");
      const acct = data?.username ? `@${data.username}` : data?.id || settings.ig_user_id;
      return { ok: true, platform: "instagram", account: String(acct) };
    }
    if (plat === "facebook") {
      if (!settings?.meta_page_id || !settings?.meta_access_token) {
        return { ok: false, platform: "facebook", error: "Missing Facebook Page ID or Meta Access Token." };
      }
      const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(settings.meta_page_id)}?fields=id,name&access_token=${encodeURIComponent(settings.meta_access_token)}`;
      const res = await fetch(url);
      const data = await readJsonResponse(res, "Facebook Page check");
      return { ok: true, platform: "facebook", account: String(data?.name || data?.id || settings.meta_page_id) };
    }
    if (plat === "threads") {
      if (!settings?.threads_user_id || !settings?.threads_access_token) {
        return { ok: false, platform: "threads", error: "Missing Threads User ID or Threads Access Token." };
      }
      const url = `https://graph.threads.net/v1.0/${encodeURIComponent(settings.threads_user_id)}?fields=id,username&access_token=${encodeURIComponent(settings.threads_access_token)}`;
      const res = await fetch(url);
      const data = await readJsonResponse(res, "Threads profile check");
      const acct = data?.username ? `@${data.username}` : data?.id || settings.threads_user_id;
      return { ok: true, platform: "threads", account: String(acct) };
    }
    return { ok: false, platform: plat, error: `Unsupported platform: ${platform}` };
  } catch (err) {
    return { ok: false, platform: plat, error: err?.message || String(err) };
  }
}

export async function postX(row, settings) {
  if (!settings.x_api_key || !settings.x_api_secret || !settings.x_access_token || !settings.x_access_secret) {
    throw new Error("401 Missing X OAuth1 credentials");
  }
  const url = "https://api.twitter.com/2/tweets";
  const authHeader = await oauth1Header({
    method: "POST",
    url,
    consumerKey: settings.x_api_key,
    consumerSecret: settings.x_api_secret,
    token: settings.x_access_token,
    tokenSecret: settings.x_access_secret,
  });
  const authorization = typeof authHeader === "string" ? authHeader : authHeader?.Authorization || "";
  const text =
    row.link_url && !String(row.body || "").includes(row.link_url)
      ? `${row.body}\n${row.link_url}`
      : row.body;

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization,
    },
    body: JSON.stringify({ text }),
  });
  const data = await readJsonResponse(res, "X post");
  return { status: "posted", remoteId: data?.data?.id || data?.id || "" };
}

export async function postInstagram(row, settings) {
  if (!settings.ig_user_id || !settings.meta_access_token) {
    throw new Error("401 Missing Instagram credentials");
  }
  if (!row.media_url) {
    throw new Error("Instagram post requires media_url");
  }
  const token = settings.meta_access_token;
  const igUserId = encodeURIComponent(settings.ig_user_id);
  let containerId = row.container_id || "";

  if (!containerId) {
    const createPayload = {
      caption: row.body,
      access_token: token,
      ...(row.media_type === "video"
        ? { media_type: "REELS", video_url: row.media_url }
        : { image_url: row.media_url }),
    };
    const createRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(createPayload),
    });
    const created = await readJsonResponse(createRes, "Instagram create container");
    containerId = created.id || "";
    if (!containerId) throw new Error("Instagram media container creation returned no id");
  }

  const statusRes = await fetch(
    `https://graph.facebook.com/v21.0/${encodeURIComponent(containerId)}?fields=status_code&access_token=${encodeURIComponent(token)}`,
  );
  const statusData = await readJsonResponse(statusRes, "Instagram container status");
  const code = String(statusData.status_code || "").toUpperCase();

  if (code === "ERROR" || code === "EXPIRED") {
    throw new Error(`Instagram container failed: ${code}`);
  }
  if (code !== "FINISHED" && code !== "PUBLISHED") {
    return { status: "processing", containerId };
  }

  const publishRes = await fetch(`https://graph.facebook.com/v21.0/${igUserId}/media_publish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      creation_id: containerId,
      access_token: token,
    }),
  });
  const pubData = await readJsonResponse(publishRes, "Instagram publish");
  return { status: "posted", remoteId: pubData.id || containerId, containerId };
}

export async function postFacebook(row, settings) {
  if (!settings.meta_page_id || !settings.meta_access_token) {
    throw new Error("401 Missing Facebook Page credentials");
  }
  const pageId = encodeURIComponent(settings.meta_page_id);
  const token = settings.meta_access_token;

  const isPhoto = Boolean(row.media_url && row.media_type !== "video");
  const endpoint = isPhoto
    ? `https://graph.facebook.com/v21.0/${pageId}/photos`
    : `https://graph.facebook.com/v21.0/${pageId}/feed`;
  const payload = isPhoto
    ? { url: row.media_url, message: row.body, access_token: token }
    : {
        message: row.body,
        ...(row.link_url ? { link: row.link_url } : {}),
        access_token: token,
      };

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await readJsonResponse(res, "Facebook post");
  return { status: "posted", remoteId: data.id || data.post_id || "" };
}

export async function postThreads(row, settings) {
  if (!settings.threads_user_id || !settings.threads_access_token) {
    throw new Error("401 Missing Threads credentials");
  }
  const userId = encodeURIComponent(settings.threads_user_id);
  const token = settings.threads_access_token;

  const mediaType = row.media_url ? (row.media_type === "video" ? "VIDEO" : "IMAGE") : "TEXT";
  const createPayload = {
    media_type: mediaType,
    text: row.body,
    access_token: token,
  };
  if (row.media_url) {
    createPayload[mediaType === "VIDEO" ? "video_url" : "image_url"] = row.media_url;
  }

  const createRes = await fetch(`https://graph.threads.net/v1.0/${userId}/threads`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(createPayload),
  });
  const created = await readJsonResponse(createRes, "Threads create");
  const creationId = created.id;
  if (!creationId) throw new Error("Threads container returned no id");

  const pubRes = await fetch(`https://graph.threads.net/v1.0/${userId}/threads_publish`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      creation_id: creationId,
      access_token: token,
    }),
  });
  const pubData = await readJsonResponse(pubRes, "Threads publish");
  return { status: "posted", remoteId: pubData.id || creationId };
}

export async function dispatchSocialPost(row, settings) {
  const platform = String(row.platform || "").toLowerCase();
  if (platform === "bluesky") return postBluesky(row, settings);
  if (platform === "x") return postX(row, settings);
  if (platform === "instagram") return postInstagram(row, settings);
  if (platform === "facebook") return postFacebook(row, settings);
  if (platform === "threads") return postThreads(row, settings);
  throw new Error(`400 Unsupported social platform: ${row.platform}`);
}

function buildMimeMessage({ to, fromEmail, fromName, replyTo, subject, html, text, listUnsubscribe }) {
  const boundary = `plp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  const fromHeader = fromName ? `"${fromName.replace(/"/g, "")}" <${fromEmail}>` : fromEmail;
  const headers = [
    `From: ${fromHeader}`,
    `To: ${to}`,
    ...(replyTo ? [`Reply-To: ${replyTo}`] : []),
    `Subject: ${subject}`,
    "MIME-Version: 1.0",
    ...(listUnsubscribe
      ? [`List-Unsubscribe: ${listUnsubscribe}`, "List-Unsubscribe-Post: List-Unsubscribe=One-Click"]
      : []),
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
  ];

  const plainBody = text || String(html || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return [
    headers.join("\r\n"),
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    plainBody,
    "",
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    html || plainBody,
    "",
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

export async function sendEmailSes(
  { to, fromEmail, fromName, replyTo, subject, html, text, listUnsubscribe },
  settings,
) {
  if (!settings.ses_access_key_id || !settings.ses_secret_access_key) {
    throw new Error("401 Missing SES credentials");
  }
  const region = settings.ses_region || "us-east-1";
  const url = `https://email.${region}.amazonaws.com/v2/email/outbound-emails`;
  const rawMime = buildMimeMessage({ to, fromEmail, fromName, replyTo, subject, html, text, listUnsubscribe });
  const body = JSON.stringify({
    Content: {
      Raw: {
        Data: base64EncodeUtf8(rawMime),
      },
    },
  });

  const signedHeaders = await awsSigV4Headers({
    method: "POST",
    url,
    region,
    service: "ses",
    accessKeyId: settings.ses_access_key_id,
    secretAccessKey: settings.ses_secret_access_key,
    body,
    headers: { "content-type": "application/json" },
  });

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...signedHeaders,
    },
    body,
  });
  const data = await readJsonResponse(res, "SES SendEmail");
  return { messageId: data.MessageId || data.messageId || "" };
}

export async function sendEmailResend(
  { to, fromEmail, fromName, replyTo, subject, html, text, listUnsubscribe },
  settings,
) {
  if (!settings.resend_api_key) {
    throw new Error("401 Missing Resend API key");
  }
  const from = fromName ? `${fromName} <${fromEmail}>` : fromEmail;
  const payload = {
    from,
    to: [to],
    subject,
    html,
    ...(text ? { text } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
    ...(listUnsubscribe
      ? {
          headers: {
            "List-Unsubscribe": listUnsubscribe,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        }
      : {}),
  };

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${settings.resend_api_key}`,
    },
    body: JSON.stringify(payload),
  });
  const data = await readJsonResponse(res, "Resend SendEmail");
  return { messageId: data.id || "" };
}

export async function sendConfiguredEmail(msg, settings) {
  const provider = String(settings.email_provider || "").toLowerCase();
  if (provider === "resend" || (!provider && settings.resend_api_key && !settings.ses_access_key_id)) {
    return sendEmailResend(msg, settings);
  }
  if (provider === "ses" || settings.ses_access_key_id) {
    return sendEmailSes(msg, settings);
  }
  if (settings.resend_api_key) {
    return sendEmailResend(msg, settings);
  }
  throw new Error("Missing email provider credentials");
}
