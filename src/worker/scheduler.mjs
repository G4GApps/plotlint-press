import {
  loadSettings,
  refreshMetaTokens,
  loadActiveSpoilerRules,
  checkDispatchSpoilers,
  dispatchSocialPost,
  isPermanentSocialError,
  isPermanentSendError,
  sendConfiguredEmail,
  createBlueskySession,
} from "./platforms.mjs";

export const MAX_SENDS_PER_RUN = 40;

function addMinutesIso(iso, minutes) {
  const base = Date.parse(iso);
  const ms = Number.isNaN(base) ? Date.now() : base;
  return new Date(ms + minutes * 60_000).toISOString();
}

function appendOpenPixel(html, siteUrl, newsletterId, subscriberId) {
  const pixel = `<img src="${siteUrl}/o/${encodeURIComponent(newsletterId)}?s=${encodeURIComponent(subscriberId)}" width="1" height="1" alt="" style="display:none;">`;
  const source = String(html || "");
  if (/<\/body>/i.test(source)) {
    return source.replace(/<\/body>/i, `${pixel}</body>`);
  }
  return `${source}${pixel}`;
}

function formatHitLabel(hit) {
  if (typeof hit === "string") return hit;
  if (hit && typeof hit === "object") {
    return hit.term || hit.match || hit.token || JSON.stringify(hit);
  }
  return String(hit);
}

async function processSocialQueue(env, settings, nowIso) {
  const spoilerRules = await loadActiveSpoilerRules(env);
  const dueRes = await env.DB.prepare(
    `SELECT * FROM social_posts
     WHERE status IN ('queued', 'processing')
       AND post_at <= ?
       AND (next_retry_at IS NULL OR next_retry_at <= ?)
     ORDER BY post_at ASC`,
  )
    .bind(nowIso, nowIso)
    .all();

  const rows = dueRes?.results || [];
  let processed = 0;

  for (const row of rows) {
    processed += 1;
    const hits = await checkDispatchSpoilers(row.body, env, spoilerRules);
    if (hits.length > 0) {
      const hitList = hits.map(formatHitLabel).join(", ");
      const msg = `Permanent spoiler guard hit: ${hitList}`;
      await env.DB.prepare(
        "UPDATE social_posts SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
      )
        .bind(msg, nowIso, row.id)
        .run();
      continue;
    }

    try {
      const res = await dispatchSocialPost(row, settings);
      if (res.status === "processing") {
        await env.DB.prepare(
          "UPDATE social_posts SET status = 'processing', container_id = ?, error = NULL, updated_at = ? WHERE id = ?",
        )
          .bind(res.containerId || row.container_id || null, nowIso, row.id)
          .run();
      } else {
        await env.DB.prepare(
          "UPDATE social_posts SET status = 'posted', remote_id = ?, container_id = ?, posted_at = ?, error = NULL, updated_at = ? WHERE id = ?",
        )
          .bind(
            res.remoteId || null,
            res.containerId || row.container_id || null,
            nowIso,
            nowIso,
            row.id,
          )
          .run();
      }
    } catch (err) {
      const errMsg = err?.message || String(err);
      const attempts = Number(row.attempts || 0) + 1;
      const permanent = isPermanentSocialError(errMsg) || attempts >= 3;
      if (permanent) {
        await env.DB.prepare(
          "UPDATE social_posts SET status = 'failed', attempts = ?, error = ?, updated_at = ? WHERE id = ?",
        )
          .bind(attempts, errMsg, nowIso, row.id)
          .run();
      } else {
        const nextRetry = addMinutesIso(nowIso, 15 * attempts);
        await env.DB.prepare(
          "UPDATE social_posts SET attempts = ?, next_retry_at = ?, error = ?, updated_at = ? WHERE id = ?",
        )
          .bind(attempts, nextRetry, errMsg, nowIso, row.id)
          .run();
      }
    }
  }

  return processed;
}

async function processNewsletters(env, settings, nowIso) {
  const dueRes = await env.DB.prepare(
    `SELECT * FROM newsletters
     WHERE status IN ('queued', 'sending')
       AND send_at <= ?
     ORDER BY send_at ASC`,
  )
    .bind(nowIso)
    .all();

  const issues = dueRes?.results || [];
  let newslettersProcessed = 0;
  let emailsSent = 0;

  const siteUrl = String(env.SITE_URL || settings.site_url || "https://example.invalid").replace(/\/+$/, "");
  const fromEmail = settings.from_email || env.FROM_EMAIL || "newsletter@example.invalid";
  const fromName = settings.from_name || env.FROM_NAME || "PlotLint Press";
  const replyTo = settings.reply_to || env.REPLY_TO || fromEmail;

  for (const issue of issues) {
    if (emailsSent >= MAX_SENDS_PER_RUN) break;
    newslettersProcessed += 1;

    if (issue.status === "queued") {
      await env.DB.prepare(
        "UPDATE newsletters SET status = 'sending', updated_at = ? WHERE id = ?",
      )
        .bind(nowIso, issue.id)
        .run();
    }

    await env.DB.prepare(
      `INSERT OR IGNORE INTO sends (newsletter_id, subscriber_id, email, status)
       SELECT ?, id, email, 'queued'
       FROM subscribers
       WHERE status = 'active'`,
    )
      .bind(issue.id)
      .run();

    const remainingBudget = MAX_SENDS_PER_RUN - emailsSent;
    const queuedRes = await env.DB.prepare(
      `SELECT s.id, s.newsletter_id, s.subscriber_id, s.email, s.attempts, sub.unsub_token
       FROM sends s
       LEFT JOIN subscribers sub ON sub.id = s.subscriber_id
       WHERE s.newsletter_id = ?
         AND s.status = 'queued'
         AND (s.next_retry_at IS NULL OR s.next_retry_at <= ?)
       ORDER BY s.id ASC
       LIMIT ?`,
    )
      .bind(issue.id, nowIso, remainingBudget)
      .all();

    const queuedSends = queuedRes?.results || [];
    for (const send of queuedSends) {
      const unsubUrl = send.unsub_token
        ? `${siteUrl}/unsubscribe?token=${encodeURIComponent(send.unsub_token)}`
        : `${siteUrl}/unsubscribe`;
      const htmlWithUnsub = String(issue.body_html || "").replace(/\{\{unsubscribe_url\}\}/g, unsubUrl);
      const html = appendOpenPixel(htmlWithUnsub, siteUrl, issue.id, send.subscriber_id);
      const text = issue.body_text
        ? String(issue.body_text).replace(/\{\{unsubscribe_url\}\}/g, unsubUrl)
        : undefined;

      try {
        const res = await sendConfiguredEmail(
          {
            to: send.email,
            fromEmail,
            fromName,
            replyTo,
            subject: issue.subject,
            html,
            text,
            listUnsubscribe: `<${unsubUrl}>`,
          },
          settings,
        );
        const attempts = Number(send.attempts || 0) + 1;
        await env.DB.prepare(
          "UPDATE sends SET status = 'sent', ses_message_id = ?, sent_at = ?, attempts = ?, error = NULL WHERE id = ?",
        )
          .bind(res.messageId || null, nowIso, attempts, send.id)
          .run();
        emailsSent += 1;
      } catch (err) {
        const errMsg = err?.message || String(err);
        const attempts = Number(send.attempts || 0) + 1;
        const permanent = isPermanentSendError(errMsg) || attempts >= 3;
        if (permanent) {
          await env.DB.prepare(
            "UPDATE sends SET status = 'failed', attempts = ?, error = ? WHERE id = ?",
          )
            .bind(attempts, errMsg, send.id)
            .run();
        } else {
          const nextRetry = addMinutesIso(nowIso, 15 * attempts);
          await env.DB.prepare(
            "UPDATE sends SET attempts = ?, next_retry_at = ?, error = ? WHERE id = ?",
          )
            .bind(attempts, nextRetry, errMsg, send.id)
            .run();
        }
      }
    }

    const remRow = await env.DB.prepare(
      "SELECT COUNT(*) AS cnt FROM sends WHERE newsletter_id = ? AND status = 'queued'",
    )
      .bind(issue.id)
      .first();
    if (Number(remRow?.cnt || 0) === 0) {
      await env.DB.prepare(
        "UPDATE newsletters SET status = 'sent', sent_at = ?, updated_at = ? WHERE id = ?",
      )
        .bind(nowIso, nowIso, issue.id)
        .run();
    }
  }

  return { newslettersProcessed, emailsSent };
}

async function pollBlueskyReplies(env, settings, nowIso) {
  if (!settings.bluesky_handle || !settings.bluesky_app_password) return 0;
  try {
    const session = await createBlueskySession(settings);
    const res = await fetch(
      "https://bsky.social/xrpc/app.bsky.notification.listNotifications?limit=25",
      {
        headers: { authorization: `Bearer ${session.accessJwt}` },
      },
    );
    if (!res.ok) return 0;
    const data = await res.json();
    const notifications = Array.isArray(data?.notifications) ? data.notifications : [];
    let count = 0;

    for (const n of notifications) {
      if (n.reason !== "reply" && n.reason !== "mention") continue;
      if (!n.uri || !n.cid) continue;
      const existing = await env.DB.prepare("SELECT id FROM social_replies WHERE id = ?")
        .bind(n.uri)
        .first();
      if (existing) continue;

      const text = n.record?.text || "";
      const rootUri = n.record?.reply?.root?.uri || n.uri;
      const rootCid = n.record?.reply?.root?.cid || n.cid;
      await env.DB.prepare(
        `INSERT OR IGNORE INTO social_replies
         (id, platform, cid, reason, author_did, author_handle, author_name, text, root_uri, root_cid, received_at, status, created_at, updated_at)
         VALUES (?, 'bluesky', ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, ?)`,
      )
        .bind(
          n.uri,
          n.cid,
          n.reason,
          n.author?.did || null,
          n.author?.handle || null,
          n.author?.displayName || null,
          text,
          rootUri,
          rootCid,
          n.indexedAt || nowIso,
          nowIso,
          nowIso,
        )
        .run();
      count += 1;
    }
    return count;
  } catch {
    return 0;
  }
}

export async function runScheduled(env, nowIso = new Date().toISOString()) {
  const settings = await loadSettings(env);
  await refreshMetaTokens(env, settings, nowIso);
  const socialProcessed = await processSocialQueue(env, settings, nowIso);
  const { newslettersProcessed, emailsSent } = await processNewsletters(env, settings, nowIso);
  const repliesFetched = await pollBlueskyReplies(env, settings, nowIso);

  return {
    newslettersProcessed,
    emailsSent,
    socialProcessed,
    repliesFetched,
  };
}
