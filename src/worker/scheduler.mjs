import {
  loadSettings,
  refreshMetaTokens,
  loadActiveSpoilerRules,
  checkDispatchSpoilers,
  dispatchSocialPost,
  postBlueskyReply,
  isPermanentSocialError,
  isPermanentSendError,
  sendConfiguredEmail,
  createBlueskySession,
} from "./platforms.mjs";
import { parseTagList, isMissingSchemaError } from "./public-routes.mjs";

export const MAX_SENDS_PER_RUN = 40;

function addMinutesIso(iso, minutes) {
  const base = Date.parse(iso);
  const ms = Number.isNaN(base) ? Date.now() : base;
  return new Date(ms + minutes * 60_000).toISOString();
}

function addDaysIso(iso, days) {
  const base = Date.parse(iso);
  const ms = Number.isNaN(base) ? Date.now() : base;
  return new Date(ms + Number(days || 0) * 86_400_000).toISOString();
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

    const targetTag = typeof issue.target_tag === "string" ? issue.target_tag.trim() : "";
    if (targetTag) {
      let activeSubs = [];
      try {
        const subRes = await env.DB.prepare(
          "SELECT id, email, tags FROM subscribers WHERE status = 'active'",
        ).all();
        activeSubs = subRes?.results || [];
      } catch (err) {
        if (!isMissingSchemaError(err)) throw err;
        activeSubs = [];
      }
      const targetLower = targetTag.toLowerCase();
      for (const sub of activeSubs) {
        const subTags = parseTagList(sub.tags).map((t) => t.toLowerCase());
        if (!subTags.includes(targetLower)) continue;
        await env.DB.prepare(
          "INSERT OR IGNORE INTO sends (newsletter_id, subscriber_id, email, status) VALUES (?, ?, ?, 'queued')",
        )
          .bind(issue.id, sub.id, sub.email)
          .run();
      }
    } else {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO sends (newsletter_id, subscriber_id, email, status)
         SELECT ?, id, email, 'queued'
         FROM subscribers
         WHERE status = 'active'`,
      )
        .bind(issue.id)
        .run();
    }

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

export async function processAutomations(env, settings, nowIso = new Date().toISOString()) {
  if (!env?.DB) {
    return { automationsProcessed: 0, automationEmailsSent: 0, automationSpoilerBlocked: 0 };
  }

  let dueEnrollments = [];
  try {
    const dueRes = await env.DB.prepare(
      `SELECT e.*, a.name AS automation_name, a.status AS automation_status,
              sub.email, sub.status AS subscriber_status, sub.unsub_token
       FROM automation_enrollments e
       JOIN automations a ON a.id = e.automation_id
       JOIN subscribers sub ON sub.id = e.subscriber_id
       WHERE e.status = 'active'
         AND e.next_send_at IS NOT NULL
         AND e.next_send_at <= ?
         AND a.status = 'active'
       ORDER BY e.next_send_at ASC
       LIMIT ?`,
    )
      .bind(nowIso, MAX_SENDS_PER_RUN)
      .all();
    dueEnrollments = dueRes?.results || [];
  } catch (err) {
    if (isMissingSchemaError(err)) {
      return { automationsProcessed: 0, automationEmailsSent: 0, automationSpoilerBlocked: 0 };
    }
    throw err;
  }

  const spoilerRules = await loadActiveSpoilerRules(env);
  const siteUrl = String(env.SITE_URL || settings.site_url || "https://example.invalid").replace(/\/+$/, "");
  const fromEmail = settings.from_email || env.FROM_EMAIL || "newsletter@example.invalid";
  const fromName = settings.from_name || env.FROM_NAME || "PlotLint Press";
  const replyTo = settings.reply_to || env.REPLY_TO || fromEmail;

  let automationsProcessed = 0;
  let automationEmailsSent = 0;
  let automationSpoilerBlocked = 0;

  for (const enrollment of dueEnrollments) {
    automationsProcessed += 1;

    if (enrollment.subscriber_status !== "active") {
      await env.DB.prepare(
        "UPDATE automation_enrollments SET status = 'canceled', next_send_at = NULL, updated_at = ? WHERE id = ?",
      )
        .bind(nowIso, enrollment.id)
        .run();
      continue;
    }

    const step = await env.DB.prepare(
      `SELECT * FROM automation_steps
       WHERE automation_id = ? AND step_order > ?
       ORDER BY step_order ASC
       LIMIT 1`,
    )
      .bind(enrollment.automation_id, Number(enrollment.current_step || 0))
      .first();

    if (!step) {
      await env.DB.prepare(
        "UPDATE automation_enrollments SET status = 'completed', next_send_at = NULL, updated_at = ? WHERE id = ?",
      )
        .bind(nowIso, enrollment.id)
        .run();
      continue;
    }

    const spoilerText = `${step.subject || ""}\n${step.preheader || ""}\n${step.body_text || step.body_html || ""}`;
    const hits = await checkDispatchSpoilers(spoilerText, env, spoilerRules);
    if (hits.length > 0) {
      automationSpoilerBlocked += 1;
      await env.DB.prepare(
        "UPDATE automation_enrollments SET status = 'paused', updated_at = ? WHERE id = ?",
      )
        .bind(nowIso, enrollment.id)
        .run();
      await env.DB.prepare(
        "INSERT INTO events (type, subscriber_id, email, meta, created_at) VALUES ('spoiler_blocked', ?, ?, ?, ?)",
      )
        .bind(
          enrollment.subscriber_id,
          enrollment.email,
          JSON.stringify({ automation_id: enrollment.automation_id, step_id: step.id, hits }),
          nowIso,
        )
        .run();
      continue;
    }

    const unsubUrl = enrollment.unsub_token
      ? `${siteUrl}/unsubscribe?token=${encodeURIComponent(enrollment.unsub_token)}`
      : `${siteUrl}/unsubscribe`;
    const html = String(step.body_html || "").replace(/\{\{unsubscribe_url\}\}/g, unsubUrl);
    const text = step.body_text
      ? String(step.body_text).replace(/\{\{unsubscribe_url\}\}/g, unsubUrl)
      : undefined;

    try {
      await sendConfiguredEmail(
        {
          to: enrollment.email,
          fromEmail,
          fromName,
          replyTo,
          subject: step.subject,
          html,
          text,
          listUnsubscribe: `<${unsubUrl}>`,
        },
        settings,
      );
      automationEmailsSent += 1;

      await env.DB.prepare(
        "INSERT INTO events (type, subscriber_id, email, meta, created_at) VALUES ('automation_send', ?, ?, ?, ?)",
      )
        .bind(
          enrollment.subscriber_id,
          enrollment.email,
          JSON.stringify({
            automation_id: enrollment.automation_id,
            step_id: step.id,
            step_order: step.step_order,
          }),
          nowIso,
        )
        .run();

      const nextStep = await env.DB.prepare(
        `SELECT step_order, delay_days FROM automation_steps
         WHERE automation_id = ? AND step_order > ?
         ORDER BY step_order ASC
         LIMIT 1`,
      )
        .bind(enrollment.automation_id, Number(step.step_order))
        .first();

      if (nextStep) {
        const deltaDays = Math.max(0, Number(nextStep.delay_days || 0) - Number(step.delay_days || 0));
        const nextSendAt = addDaysIso(nowIso, deltaDays);
        await env.DB.prepare(
          `UPDATE automation_enrollments
           SET current_step = ?, next_send_at = ?, status = 'active', updated_at = ?
           WHERE id = ?`,
        )
          .bind(step.step_order, nextSendAt, nowIso, enrollment.id)
          .run();
      } else {
        await env.DB.prepare(
          `UPDATE automation_enrollments
           SET current_step = ?, next_send_at = NULL, status = 'completed', updated_at = ?
           WHERE id = ?`,
        )
          .bind(step.step_order, nowIso, enrollment.id)
          .run();
      }
    } catch (err) {
      const errMsg = err?.message || String(err);
      if (isPermanentSendError(errMsg)) {
        await env.DB.prepare(
          "UPDATE automation_enrollments SET status = 'paused', updated_at = ? WHERE id = ?",
        )
          .bind(nowIso, enrollment.id)
          .run();
      } else {
        const nextRetry = addMinutesIso(nowIso, 15);
        await env.DB.prepare(
          "UPDATE automation_enrollments SET next_send_at = ?, updated_at = ? WHERE id = ?",
        )
          .bind(nextRetry, nowIso, enrollment.id)
          .run();
      }
    }
  }

  return { automationsProcessed, automationEmailsSent, automationSpoilerBlocked };
}

export async function processApprovedReplies(env, settings, nowIso = new Date().toISOString()) {
  if (!env?.DB) return 0;
  let rows = [];
  try {
    const res = await env.DB.prepare(
      `SELECT * FROM social_replies
       WHERE status = 'approved'
         AND reply_text IS NOT NULL
         AND TRIM(reply_text) != ''
       ORDER BY decided_at ASC, received_at ASC
       LIMIT 25`,
    ).all();
    rows = res?.results || [];
  } catch (err) {
    if (isMissingSchemaError(err)) return 0;
    throw err;
  }

  if (!rows.length) return 0;
  const spoilerRules = await loadActiveSpoilerRules(env);
  let repliesPosted = 0;

  for (const row of rows) {
    const replyText = String(row.reply_text || "").trim();
    const hits = await checkDispatchSpoilers(replyText, env, spoilerRules);
    if (hits.length > 0) {
      const hitList = hits.map(formatHitLabel).join(", ");
      const msg = `Permanent spoiler guard hit: ${hitList}`;
      await env.DB.prepare(
        "UPDATE social_replies SET status = 'failed', error = ?, updated_at = ? WHERE id = ?",
      )
        .bind(msg, nowIso, row.id)
        .run();
      continue;
    }

    if (String(row.platform || "bluesky").toLowerCase() !== "bluesky") {
      continue;
    }

    try {
      const res = await postBlueskyReply(row, settings);
      await env.DB.prepare(
        "UPDATE social_replies SET status = 'posted', remote_id = ?, posted_at = ?, error = NULL, updated_at = ? WHERE id = ?",
      )
        .bind(res.remoteId || null, nowIso, nowIso, row.id)
        .run();
      repliesPosted += 1;
    } catch (err) {
      const errMsg = err?.message || String(err);
      const attempts = Number(row.attempts || 0) + 1;
      const permanent = isPermanentSocialError(errMsg) || attempts >= 3;
      if (permanent) {
        await env.DB.prepare(
          "UPDATE social_replies SET status = 'failed', attempts = ?, error = ?, updated_at = ? WHERE id = ?",
        )
          .bind(attempts, errMsg, nowIso, row.id)
          .run();
      } else {
        await env.DB.prepare(
          "UPDATE social_replies SET attempts = ?, error = ?, updated_at = ? WHERE id = ?",
        )
          .bind(attempts, errMsg, nowIso, row.id)
          .run();
      }
    }
  }

  return repliesPosted;
}

export async function runScheduled(env, nowIso = new Date().toISOString()) {
  const settings = await loadSettings(env);
  await refreshMetaTokens(env, settings, nowIso);
  const socialProcessed = await processSocialQueue(env, settings, nowIso);
  const repliesPosted = await processApprovedReplies(env, settings, nowIso);
  const { newslettersProcessed, emailsSent } = await processNewsletters(env, settings, nowIso);
  const {
    automationsProcessed,
    automationEmailsSent,
    automationSpoilerBlocked,
  } = await processAutomations(env, settings, nowIso);
  const repliesFetched = await pollBlueskyReplies(env, settings, nowIso);

  return {
    newslettersProcessed,
    emailsSent,
    automationsProcessed,
    automationEmailsSent,
    automationSpoilerBlocked,
    socialProcessed,
    repliesPosted,
    repliesFetched,
  };
}
