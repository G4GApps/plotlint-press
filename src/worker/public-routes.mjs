import {
  renderHomePage,
  renderBooksPage,
  renderBookDetailPage,
  renderAboutPage,
  renderBlogIndex,
  renderBlogPost,
  renderNewsletterArchive,
  renderRssFeed,
  renderSitemap,
  renderStatusPage,
} from "./templates.mjs";
import { loadSettings, sendConfiguredEmail } from "./platforms.mjs";

const GIF_1X1 = new Uint8Array([
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33, 249, 4, 1, 0, 0, 0,
  0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
]);

function randomTokenHex(bytes = 16) {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      ...extraHeaders,
    },
  });
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function guessContentType(key) {
  const lower = String(key || "").toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".gif")) return "image/gif";
  if (lower.endsWith(".svg")) return "image/svg+xml";
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".epub")) return "application/epub+zip";
  if (lower.endsWith(".css")) return "text/css; charset=utf-8";
  if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript; charset=utf-8";
  if (lower.endsWith(".json")) return "application/json; charset=utf-8";
  return "application/octet-stream";
}

export function isDemoMode(env) {
  return String(env?.DEMO_MODE || "").toLowerCase() === "true";
}

export async function loadConfig(env, requestUrl) {
  let cfg = {};
  if (env?.PRESS_CONFIG) {
    if (typeof env.PRESS_CONFIG === "string") {
      try {
        cfg = JSON.parse(env.PRESS_CONFIG);
      } catch {
        cfg = {};
      }
    } else if (typeof env.PRESS_CONFIG === "object") {
      cfg = { ...env.PRESS_CONFIG };
    }
  } else if (env?.DB) {
    try {
      const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'press_config'").first();
      if (row?.value) {
        cfg = JSON.parse(row.value);
      }
    } catch {
      cfg = {};
    }
  }

  const origin = requestUrl ? new URL(requestUrl).origin : "https://example.invalid";
  const authorName = cfg?.author?.name || env?.FROM_NAME || "Author";
  const ALLOWED_THEMES = new Set(["editorial-paper", "coastal-slate", "midnight-ink"]);
  const rawQueryTheme = isDemoMode(env) && requestUrl ? new URL(requestUrl).searchParams.get("theme") || "" : "";
  const queryTheme = ALLOWED_THEMES.has(rawQueryTheme) ? rawQueryTheme : "";
  const configuredTheme = String(cfg?.theme || env?.SITE_THEME || "editorial-paper").trim() || "editorial-paper";
  const theme = queryTheme || configuredTheme;
  const themeDefaultAccent =
    theme === "coastal-slate"
      ? "#2b5b7a"
      : theme === "midnight-ink"
        ? "#d49b54"
        : "#8b3a2b";
  const resolvedAccent =
    queryTheme && queryTheme !== configuredTheme ? themeDefaultAccent : cfg.accent_color || themeDefaultAccent;
  const authorPhoto = cfg?.author?.photo || cfg?.author_photo || env?.AUTHOR_PHOTO || "";

  return {
    schema_version: 1,
    site_url: cfg.site_url || env?.SITE_URL || origin,
    site_title: cfg.site_title || authorName,
    newsletter_name: cfg.newsletter_name || `${authorName} Dispatches`,
    tagline: cfg.tagline || cfg?.author?.tagline || "",
    subscribe_blurb: cfg.subscribe_blurb || "",
    newsletter_blurb: cfg.newsletter_blurb || "",
    theme,
    accent_color: resolvedAccent,
    og_image: cfg.og_image || env?.OG_IMAGE || "",
    author_photo: authorPhoto,
    demo_mode: isDemoMode(env),
    turnstile_site_key: String(env?.TURNSTILE_SITE_KEY || "").trim(),
    platforms: cfg?.platforms || {},
    author: {
      name: authorName,
      slug: cfg?.author?.slug || "author",
      tagline: cfg?.author?.tagline || cfg.tagline || "",
      bio: cfg?.author?.bio || "",
      about: cfg?.author?.about || "",
      photo: authorPhoto,
      website: cfg?.author?.website || cfg.site_url || env?.SITE_URL || origin,
    },
    email: {
      provider: cfg?.email?.provider || env?.EMAIL_PROVIDER || "ses",
      from_name: cfg?.email?.from_name || env?.FROM_NAME || authorName,
      from_email: cfg?.email?.from_email || env?.FROM_EMAIL || "newsletter@example.invalid",
      reply_to: cfg?.email?.reply_to || env?.REPLY_TO || env?.FROM_EMAIL || "newsletter@example.invalid",
    },
  };
}

async function loadActiveAnnouncements(env, nowIso) {
  if (!env?.DB) return [];
  const res = await env.DB.prepare(
    `SELECT * FROM announcements
     WHERE is_active = 1
       AND starts_at <= ?
       AND (ends_at IS NULL OR ends_at >= ?)
     ORDER BY priority ASC, starts_at DESC`,
  )
    .bind(nowIso, nowIso)
    .all();
  return res?.results || [];
}

async function parseRequestBody(request) {
  const ct = String(request.headers.get("content-type") || "").toLowerCase();
  if (ct.includes("application/json")) {
    try {
      return await request.json();
    } catch {
      return {};
    }
  }
  if (ct.includes("application/x-www-form-urlencoded") || ct.includes("multipart/form-data")) {
    try {
      const fd = await request.formData();
      const out = {};
      for (const [k, v] of fd.entries()) out[k] = typeof v === "string" ? v : "";
      return out;
    } catch {
      return {};
    }
  }
  try {
    const text = await request.text();
    return text ? JSON.parse(text) : {};
  } catch {
    return {};
  }
}

function isHeadReadPath(path) {
  const clean = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return (
    clean === "/" ||
    clean === "/books" ||
    clean.startsWith("/books/") ||
    clean === "/about" ||
    clean === "/blog" ||
    clean.startsWith("/blog/") ||
    clean === "/newsletter" ||
    clean === "/feed.xml" ||
    clean === "/robots.txt" ||
    clean === "/sitemap.xml" ||
    clean === "/api/announcements" ||
    clean.startsWith("/media/")
  );
}

export async function handlePublicRequest(request, env, ctx) {
  const rawMethod = request.method.toUpperCase();
  const url = new URL(request.url);
  const path = url.pathname;
  const isHead = rawMethod === "HEAD" && isHeadReadPath(path);
  const resp = await _handlePublicInner(request, env, ctx, isHead ? "GET" : rawMethod, url, path);
  if (isHead && resp) {
    return new Response(null, { status: resp.status, headers: resp.headers });
  }
  return resp;
}

async function _handlePublicInner(request, env, ctx, method, url, path) {
  const nowIso = new Date().toISOString();

  if (
    method === "GET" &&
    path.length > 1 &&
    path.endsWith("/") &&
    !path.startsWith("/api/") &&
    !path.startsWith("/media/") &&
    !path.startsWith("/c/") &&
    !path.startsWith("/o/")
  ) {
    const target = new URL(url.toString());
    target.pathname = path.replace(/\/+$/, "") || "/";
    return new Response(null, {
      status: 301,
      headers: {
        location: target.toString(),
        "cache-control": "public, max-age=3600",
      },
    });
  }

  if (method === "GET" && path === "/api/announcements") {
    const announcements = await loadActiveAnnouncements(env, nowIso);
    return jsonResponse({ announcements });
  }

  if (method === "GET" && path.startsWith("/media/")) {
    const key = decodeURIComponent(path.slice("/media/".length));
    if (!key || !env?.PUBLIC_MEDIA) {
      return new Response("Not Found", { status: 404 });
    }
    const obj = await env.PUBLIC_MEDIA.get(key);
    if (!obj) {
      return new Response("Not Found", { status: 404 });
    }
    return new Response(obj.body, {
      status: 200,
      headers: {
        "content-type": obj.httpMetadata?.contentType || guessContentType(key),
        "cache-control": "public, max-age=3600",
      },
    });
  }

  if (method === "GET" && path.startsWith("/c/")) {
    const linkId = decodeURIComponent(path.slice("/c/".length));
    if (!linkId) return new Response("Not Found", { status: 404 });
    const link = await env.DB.prepare("SELECT * FROM links WHERE id = ?").bind(linkId).first();
    if (!link) return new Response("Not Found", { status: 404 });

    await env.DB.prepare("UPDATE links SET clicks = clicks + 1 WHERE id = ?").bind(linkId).run();
    await env.DB.prepare(
      "INSERT INTO events (type, url, meta, created_at) VALUES ('click', ?, ?, ?)",
    )
      .bind(link.target_url, JSON.stringify({ link_id: linkId, book_id: link.book_id || null }), nowIso)
      .run();

    return new Response(null, {
      status: 302,
      headers: {
        location: link.target_url,
        "cache-control": "no-store",
      },
    });
  }

  if (method === "GET" && path.startsWith("/o/")) {
    const newsletterId = decodeURIComponent(path.slice("/o/".length));
    const subParam = url.searchParams.get("s");
    const subscriberId = subParam && /^\d+$/.test(subParam) ? Number(subParam) : null;
    if (newsletterId && env?.DB) {
      await env.DB.prepare(
        "INSERT INTO events (type, newsletter_id, subscriber_id, created_at) VALUES ('open', ?, ?, ?)",
      )
        .bind(newsletterId, subscriberId, nowIso)
        .run();
    }
    return new Response(GIF_1X1, {
      status: 200,
      headers: {
        "content-type": "image/gif",
        "cache-control": "no-store, no-cache, must-revalidate",
      },
    });
  }

  const config = await loadConfig(env, request.url);
  const announcements = await loadActiveAnnouncements(env, nowIso);

  if (method === "GET" && path === "/") {
    const booksRes = await env.DB.prepare(
      "SELECT * FROM books_catalog ORDER BY series_slug ASC, number ASC",
    ).all();
    const postsRes = await env.DB.prepare(
      "SELECT * FROM posts WHERE status = 'published' AND publish_at <= ? ORDER BY featured DESC, publish_at DESC LIMIT 6",
    )
      .bind(nowIso)
      .all();
    return htmlResponse(
      renderHomePage({
        config,
        books: booksRes?.results || [],
        latestPosts: postsRes?.results || [],
        announcements,
      }),
    );
  }

  if (method === "GET" && path === "/books") {
    const booksRes = await env.DB.prepare(
      "SELECT * FROM books_catalog ORDER BY series_slug ASC, number ASC",
    ).all();
    return htmlResponse(renderBooksPage({ config, books: booksRes?.results || [], announcements }));
  }

  if (method === "GET" && path.startsWith("/books/")) {
    const slug = decodeURIComponent(path.slice("/books/".length));
    const book = await env.DB.prepare("SELECT * FROM books_catalog WHERE book_id = ?").bind(slug).first();
    if (!book) {
      return htmlResponse(
        renderStatusPage({
          config,
          heading: "Book Not Found",
          message: "We could not find that book in the catalog.",
          actionUrl: "/books",
          actionLabel: "Browse All Books",
          announcements,
        }),
        404,
      );
    }
    const seriesBooksRes = await env.DB.prepare(
      "SELECT book_id, series_slug, series_title, number, title, status, cover_path FROM books_catalog WHERE series_slug = ? ORDER BY number ASC",
    )
      .bind(book.series_slug)
      .all();
    return htmlResponse(
      renderBookDetailPage({
        config,
        book,
        seriesBooks: seriesBooksRes?.results || [],
        announcements,
      }),
    );
  }

  if (method === "GET" && path === "/about") {
    const booksRes = await env.DB.prepare(
      "SELECT * FROM books_catalog ORDER BY series_slug ASC, number ASC",
    ).all();
    return htmlResponse(
      renderAboutPage({ config, books: booksRes?.results || [], announcements }),
    );
  }

  if (method === "GET" && path === "/blog") {
    const postsRes = await env.DB.prepare(
      "SELECT * FROM posts WHERE status = 'published' AND publish_at <= ? ORDER BY publish_at DESC",
    )
      .bind(nowIso)
      .all();
    return htmlResponse(renderBlogIndex({ config, posts: postsRes?.results || [], announcements }));
  }

  if (method === "GET" && path.startsWith("/blog/")) {
    const slug = decodeURIComponent(path.slice("/blog/".length));
    const post = await env.DB.prepare(
      "SELECT * FROM posts WHERE id = ? AND status = 'published' AND publish_at <= ?",
    )
      .bind(slug, nowIso)
      .first();
    if (!post) {
      return htmlResponse(
        renderStatusPage({
          config,
          heading: "Post Not Found",
          message: "This dispatch is unavailable or has not been published yet.",
          actionUrl: "/blog",
          actionLabel: "Back to Blog",
          announcements,
        }),
        404,
      );
    }
    return htmlResponse(renderBlogPost({ config, post, announcements }));
  }

  if (method === "GET" && path === "/newsletter") {
    const issuesRes = await env.DB.prepare(
      "SELECT * FROM newsletters WHERE status = 'sent' ORDER BY COALESCE(sent_at, send_at) DESC",
    ).all();
    return htmlResponse(
      renderNewsletterArchive({ config, issues: issuesRes?.results || [], announcements }),
    );
  }

  if (method === "GET" && path === "/feed.xml") {
    const postsRes = await env.DB.prepare(
      "SELECT * FROM posts WHERE status = 'published' AND publish_at <= ? ORDER BY publish_at DESC LIMIT 25",
    )
      .bind(nowIso)
      .all();
    const xml = renderRssFeed({
      config,
      siteUrl: config.site_url,
      posts: postsRes?.results || [],
    });
    return new Response(xml, {
      status: 200,
      headers: { "content-type": "application/rss+xml; charset=utf-8" },
    });
  }

  if (method === "GET" && path === "/robots.txt") {
    const base = String(config?.site_url || "").replace(/\/+$/, "");
    const txt = `User-agent: *\nAllow: /\nDisallow: /dashboard\nDisallow: /api/\n${base ? `Sitemap: ${base}/sitemap.xml\n` : ""}`;
    return new Response(txt, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" },
    });
  }

  if (method === "GET" && path === "/sitemap.xml") {
    const booksRes = await env.DB.prepare(
      "SELECT book_id, updated_at FROM books_catalog ORDER BY series_slug ASC, number ASC",
    ).all();
    const postsRes = await env.DB.prepare(
      "SELECT id, publish_at, updated_at FROM posts WHERE status = 'published' AND publish_at <= ? ORDER BY publish_at DESC",
    )
      .bind(nowIso)
      .all();
    const xml = renderSitemap({
      siteUrl: config.site_url,
      books: booksRes?.results || [],
      posts: postsRes?.results || [],
    });
    return new Response(xml, {
      status: 200,
      headers: { "content-type": "application/xml; charset=utf-8" },
    });
  }

  if (method === "POST" && path === "/api/webhooks/ses") {
    if (isDemoMode(env)) {
      return jsonResponse({ ok: false, demo: true, error: "Read-only demo mode: webhooks are disabled." }, 403);
    }
    const body = await parseRequestBody(request);
    const snsType = String(body?.Type || request.headers.get("x-amz-sns-message-type") || "");

    if (snsType === "SubscriptionConfirmation") {
      const subUrl = String(body?.SubscribeURL || "");
      if (!/^https?:\/\//i.test(subUrl)) {
        return jsonResponse({ ok: false, error: "Missing valid SubscribeURL" }, 400);
      }
      await fetch(subUrl);
      return jsonResponse({ ok: true, type: "SubscriptionConfirmation", subscribed: true });
    }

    if (snsType === "Notification") {
      let inner = body?.Message;
      if (typeof inner === "string") {
        try {
          inner = JSON.parse(inner);
        } catch {
          return jsonResponse({ ok: false, error: "Invalid SNS Notification Message JSON" }, 400);
        }
      }
      if (!inner || typeof inner !== "object") {
        return jsonResponse({ ok: false, error: "Missing SNS Notification Message" }, 400);
      }

      const notifType = String(inner.notificationType || inner.eventType || "");
      const sesMessageId = inner?.mail?.messageId || null;

      if (notifType === "Bounce" || notifType === "Complaint") {
        const nextStatus = notifType === "Bounce" ? "bounced" : "complained";
        const eventType = notifType === "Bounce" ? "bounce" : "complaint";
        const recipients =
          notifType === "Bounce"
            ? Array.isArray(inner?.bounce?.bouncedRecipients)
              ? inner.bounce.bouncedRecipients
              : []
            : Array.isArray(inner?.complaint?.complainedRecipients)
              ? inner.complaint.complainedRecipients
              : [];

        let processed = 0;
        const metaJson = JSON.stringify(notifType === "Bounce" ? inner.bounce || {} : inner.complaint || {});
        for (const rec of recipients) {
          const email = String(rec?.emailAddress || "").trim().toLowerCase();
          if (!email) continue;
          const sub = await env.DB.prepare("SELECT id FROM subscribers WHERE email = ?")
            .bind(email)
            .first();
          await env.DB.prepare("UPDATE subscribers SET status = ? WHERE email = ?")
            .bind(nextStatus, email)
            .run();
          if (sesMessageId) {
            await env.DB.prepare(
              "UPDATE sends SET status = ?, error = ? WHERE ses_message_id = ? AND email = ?",
            )
              .bind(nextStatus, `${notifType} received via SNS`, sesMessageId, email)
              .run();
          }
          await env.DB.prepare(
            "INSERT INTO events (type, subscriber_id, email, ses_message_id, meta, created_at) VALUES (?, ?, ?, ?, ?, ?)",
          )
            .bind(eventType, sub?.id ?? null, email, sesMessageId, metaJson, nowIso)
            .run();
          processed += 1;
        }
        return jsonResponse({ ok: true, type: notifType, processed });
      }

      return jsonResponse({ ok: true, type: notifType || "Notification", ignored: true });
    }

    return jsonResponse({ ok: false, error: "Unsupported SNS payload" }, 400);
  }

  if (method === "POST" && path === "/api/subscribe") {
    const body = await parseRequestBody(request);
    const trap = String(body.company || body.website || "").trim();
    if (trap) {
      return jsonResponse({ ok: true, status: "pending" }, 200);
    }

    const email = String(body.email || "").trim().toLowerCase();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ ok: false, error: "Please enter a valid email address." }, 400);
    }

    if (isDemoMode(env)) {
      return jsonResponse({
        ok: true,
        demo: true,
        status: "demo",
        message: "Demo mode: subscription simulated without storing or sending email.",
      });
    }

    const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || null;
    const turnstileSecret = String(env?.TURNSTILE_SECRET_KEY || "").trim();
    if (turnstileSecret) {
      const turnstileToken = String(body.turnstile_token || body["cf-turnstile-response"] || "").trim();
      if (!turnstileToken) {
        return jsonResponse({ ok: false, error: "Turnstile verification is required." }, 400);
      }
      const form = new URLSearchParams();
      form.set("secret", turnstileSecret);
      form.set("response", turnstileToken);
      if (ip) form.set("remoteip", ip);
      try {
        const verifyRes = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
          method: "POST",
          headers: { "content-type": "application/x-www-form-urlencoded" },
          body: form.toString(),
        });
        const verifyData = await verifyRes.json();
        if (!verifyRes.ok || !verifyData?.success) {
          return jsonResponse({ ok: false, error: "Turnstile verification failed." }, 400);
        }
      } catch {
        return jsonResponse({ ok: false, error: "Turnstile verification failed." }, 400);
      }
    }

    const autoConfirm = String(env?.AUTO_CONFIRM || "").toLowerCase() === "true";
    const status = autoConfirm ? "active" : "pending";
    const confirmToken = autoConfirm ? null : randomTokenHex(16);
    const unsubToken = randomTokenHex(16);
    const ua = request.headers.get("user-agent") || null;
    const referer = request.headers.get("referer") || null;

    const existing = await env.DB.prepare("SELECT * FROM subscribers WHERE email = ?").bind(email).first();
    if (existing) {
      if (existing.status === "active") {
        return jsonResponse({ ok: true, status: "active" });
      }
      await env.DB.prepare(
        `UPDATE subscribers
         SET status = ?, confirm_token = ?, unsub_token = COALESCE(unsub_token, ?),
             confirmed_at = ?, ip = ?, user_agent = ?, referer = ?
         WHERE id = ?`,
      )
        .bind(
          status,
          confirmToken,
          unsubToken,
          autoConfirm ? nowIso : null,
          ip,
          ua,
          referer,
          existing.id,
        )
        .run();
    } else {
      await env.DB.prepare(
        `INSERT INTO subscribers (email, status, unsub_token, confirm_token, confirmed_at, ip, user_agent, referer, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(email, status, unsubToken, confirmToken, autoConfirm ? nowIso : null, ip, ua, referer, nowIso)
        .run();
    }

    if (status === "pending" && confirmToken) {
      try {
        const settings = await loadSettings(env);
        if (settings.ses_access_key_id || settings.resend_api_key) {
          const siteBase = String(config.site_url || url.origin).replace(/\/+$/, "");
          const confirmUrl = `${siteBase}/confirm?token=${encodeURIComponent(confirmToken)}`;
          await sendConfiguredEmail(
            {
              to: email,
              fromEmail: settings.from_email || config.email.from_email,
              fromName: settings.from_name || config.email.from_name,
              replyTo: settings.reply_to || config.email.reply_to,
              subject: `Confirm your subscription to ${config.newsletter_name}`,
              html: `<p>Please confirm your subscription by visiting <a href="${confirmUrl}">${confirmUrl}</a>.</p>`,
              text: `Confirm your subscription: ${confirmUrl}`,
            },
            settings,
          );
        }
      } catch {
        // Confirmation email dispatch failure should not fail subscriber capture.
      }
    }

    return jsonResponse({ ok: true, status });
  }

  if (method === "GET" && path === "/confirm") {
    const token = url.searchParams.get("token") || "";
    const sub = token
      ? await env.DB.prepare("SELECT * FROM subscribers WHERE confirm_token = ?").bind(token).first()
      : null;
    if (!sub) {
      return htmlResponse(
        renderStatusPage({
          config,
          heading: "Invalid Confirmation Link",
          message: "That confirmation token is missing or has already been used.",
          announcements,
        }),
        404,
      );
    }

    await env.DB.prepare(
      "UPDATE subscribers SET status = 'active', confirmed_at = ?, confirm_token = NULL WHERE id = ?",
    )
      .bind(nowIso, sub.id)
      .run();
    await env.DB.prepare(
      "INSERT INTO events (type, subscriber_id, email, created_at) VALUES ('confirm', ?, ?, ?)",
    )
      .bind(sub.id, sub.email, nowIso)
      .run();

    return htmlResponse(
      renderStatusPage({
        config,
        heading: "Subscription Confirmed",
        message: `Thank you! ${sub.email} is now subscribed to ${config.newsletter_name}.`,
        announcements,
      }),
    );
  }

  if ((method === "GET" || method === "POST") && path === "/unsubscribe") {
    let token = url.searchParams.get("token") || "";
    if (!token && method === "POST") {
      const body = await parseRequestBody(request);
      token = String(body.token || "");
    }
    const sub = token
      ? await env.DB.prepare("SELECT * FROM subscribers WHERE unsub_token = ?").bind(token).first()
      : null;
    if (!sub) {
      if (String(request.headers.get("accept") || "").includes("application/json")) {
        return jsonResponse({ ok: false, error: "Invalid unsubscribe token" }, 404);
      }
      return htmlResponse(
        renderStatusPage({
          config,
          heading: "Invalid Unsubscribe Link",
          message: "We could not find a matching subscription.",
          announcements,
        }),
        404,
      );
    }

    await env.DB.prepare("UPDATE subscribers SET status = 'unsubscribed' WHERE id = ?")
      .bind(sub.id)
      .run();
    await env.DB.prepare(
      "INSERT INTO events (type, subscriber_id, email, created_at) VALUES ('unsubscribe', ?, ?, ?)",
    )
      .bind(sub.id, sub.email, nowIso)
      .run();

    if (String(request.headers.get("accept") || "").includes("application/json")) {
      return jsonResponse({ ok: true, status: "unsubscribed" });
    }
    return htmlResponse(
      renderStatusPage({
        config,
        heading: "Unsubscribed",
        message: `${sub.email} has been unsubscribed from ${config.newsletter_name}.`,
        announcements,
      }),
    );
  }

  if ((method === "GET" || method === "POST") && path === "/preferences") {
    let token = url.searchParams.get("token") || "";
    let body = {};
    if (method === "POST") {
      body = await parseRequestBody(request);
      if (!token) token = String(body.token || "");
    }
    const sub = token
      ? await env.DB.prepare(
          "SELECT * FROM subscribers WHERE unsub_token = ? OR confirm_token = ?",
        )
          .bind(token, token)
          .first()
      : null;

    if (!sub) {
      return htmlResponse(
        renderStatusPage({
          config,
          heading: "Preferences Unavailable",
          message: "No matching subscriber token was provided.",
          announcements,
        }),
        404,
      );
    }

    let currentStatus = sub.status;
    if (method === "POST") {
      const nextStatus = body.status === "unsubscribed" ? "unsubscribed" : "active";
      await env.DB.prepare("UPDATE subscribers SET status = ? WHERE id = ?")
        .bind(nextStatus, sub.id)
        .run();
      await env.DB.prepare(
        "INSERT INTO events (type, subscriber_id, email, meta, created_at) VALUES ('preferences', ?, ?, ?, ?)",
      )
        .bind(sub.id, sub.email, JSON.stringify({ status: nextStatus }), nowIso)
        .run();
      currentStatus = nextStatus;
    }

    const extraHtml = `<form method="post" action="/preferences?token=${encodeURIComponent(token)}" style="margin-top:1rem;">
  <label><input type="radio" name="status" value="active" ${currentStatus === "active" ? "checked" : ""}> Active (receive dispatches)</label><br>
  <label><input type="radio" name="status" value="unsubscribed" ${currentStatus === "unsubscribed" ? "checked" : ""}> Unsubscribed</label><br>
  <button class="btn" style="margin-top:0.75rem;" type="submit">Save Preferences</button>
</form>`;

    return htmlResponse(
      renderStatusPage({
        config,
        heading: "Subscription Preferences",
        message: `Preferences for ${sub.email} (current status: ${currentStatus}).`,
        extraHtml,
        announcements,
      }),
    );
  }

  return null;
}
