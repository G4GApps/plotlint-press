import test from "node:test";
import assert from "node:assert/strict";
import { D1Memory } from "../src/lib/d1-memory.mjs";
import { decryptValue, encryptValue } from "../src/lib/crypto.mjs";
import { runScheduled, processAutomations, MAX_SENDS_PER_RUN } from "../src/worker/scheduler.mjs";
import { refreshMetaTokens, loadSettings } from "../src/worker/platforms.mjs";

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    SITE_URL: "https://claravance.example",
    FROM_NAME: "Clara Vance",
    FROM_EMAIL: "clara@claravance.example",
    REPLY_TO: "clara@claravance.example",
    SES_REGION: "us-east-1",
    BLUESKY_HANDLE: "clara.bsky.social",
    BLUESKY_APP_PASSWORD: "app-password-123",
    X_API_KEY: "x-ck",
    X_API_SECRET: "x-cs",
    X_ACCESS_TOKEN: "x-tk",
    X_ACCESS_SECRET: "x-ts",
    META_PAGE_ID: "fb-page-1",
    META_ACCESS_TOKEN: "meta-tok-1",
    IG_USER_ID: "ig-user-1",
    THREADS_USER_ID: "th-user-1",
    THREADS_ACCESS_TOKEN: "th-tok-1",
    ...overrides,
  };
}

function jsonResponse(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("scheduler dispatches Bluesky, X, Instagram 2-step, Facebook, and Threads posts", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const calls = [];
  let igStatusPolls = 0;

  try {
    const now = "2026-06-01T12:00:00.000Z";
    const past = "2026-06-01T11:00:00.000Z";

    const posts = [
      ["sp-bsky", "bluesky", "Hello Bluesky!", "https://claravance.example/books/b1", null, null],
      ["sp-x", "x", "Hello X!", null, null, null],
      ["sp-ig", "instagram", "Cover reveal!", null, "https://claravance.example/media/cover.png", "image"],
      ["sp-fb", "facebook", "Hello Facebook!", "https://claravance.example/blog/p1", null, null],
      ["sp-th", "threads", "Hello Threads!", null, null, null],
    ];

    for (const [id, platform, body, link, media, mediaType] of posts) {
      await db
        .prepare(
          `INSERT INTO social_posts (id, platform, body, link_url, media_url, media_type, post_at, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?)`,
        )
        .bind(id, platform, body, link, media, mediaType, past, past, past)
        .run();
    }

    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      calls.push({ url: u, method: init.method || "GET", headers: init.headers || {}, body: init.body || "" });

      if (u.endsWith("/com.atproto.server.createSession")) {
        return jsonResponse({ accessJwt: "bsky-jwt", did: "did:plc:123" });
      }
      if (u.endsWith("/com.atproto.repo.createRecord")) {
        return jsonResponse({ uri: "at://did:plc:123/app.bsky.feed.post/abc", cid: "cid-1" });
      }
      if (u.endsWith("/app.bsky.notification.listNotifications?limit=25")) {
        return jsonResponse({
          notifications: [
            {
              uri: "at://did:plc:reader/app.bsky.feed.post/reply1",
              cid: "cid-reply-1",
              reason: "reply",
              author: { did: "did:plc:reader", handle: "reader.bsky.social", displayName: "A Reader" },
              record: { text: "Loved chapter 3!", reply: { root: { uri: "at://root", cid: "cid-root" } } },
              indexedAt: now,
            },
          ],
        });
      }
      if (u === "https://api.twitter.com/2/tweets") {
        assert.match(String(init.headers.authorization || ""), /^OAuth /);
        return jsonResponse({ data: { id: "tweet-999" } });
      }
      if (u === "https://graph.facebook.com/v21.0/ig-user-1/media") {
        return jsonResponse({ id: "ig-container-42" });
      }
      if (u.startsWith("https://graph.facebook.com/v21.0/ig-container-42")) {
        igStatusPolls += 1;
        return jsonResponse({ status_code: igStatusPolls === 1 ? "IN_PROGRESS" : "FINISHED" });
      }
      if (u === "https://graph.facebook.com/v21.0/ig-user-1/media_publish") {
        return jsonResponse({ id: "ig-media-777" });
      }
      if (u === "https://graph.facebook.com/v21.0/fb-page-1/feed") {
        return jsonResponse({ id: "fb-post-555" });
      }
      if (u === "https://graph.threads.net/v1.0/th-user-1/threads") {
        return jsonResponse({ id: "th-creation-11" });
      }
      if (u === "https://graph.threads.net/v1.0/th-user-1/threads_publish") {
        return jsonResponse({ id: "th-post-22" });
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    const env = makeEnv(db);
    const firstRun = await runScheduled(env, now);
    assert.equal(firstRun.socialProcessed, 5);
    assert.equal(firstRun.repliesFetched, 1);

    const bskyRow = await db.prepare("SELECT status, remote_id FROM social_posts WHERE id = 'sp-bsky'").first();
    assert.equal(bskyRow.status, "posted");
    assert.equal(bskyRow.remote_id, "at://did:plc:123/app.bsky.feed.post/abc");

    const xRow = await db.prepare("SELECT status, remote_id FROM social_posts WHERE id = 'sp-x'").first();
    assert.equal(xRow.status, "posted");
    assert.equal(xRow.remote_id, "tweet-999");

    // Instagram should be 'processing' after first run
    const igRow1 = await db
      .prepare("SELECT status, container_id FROM social_posts WHERE id = 'sp-ig'")
      .first();
    assert.equal(igRow1.status, "processing");
    assert.equal(igRow1.container_id, "ig-container-42");

    const fbRow = await db.prepare("SELECT status, remote_id FROM social_posts WHERE id = 'sp-fb'").first();
    assert.equal(fbRow.status, "posted");
    assert.equal(fbRow.remote_id, "fb-post-555");

    const thRow = await db.prepare("SELECT status, remote_id FROM social_posts WHERE id = 'sp-th'").first();
    assert.equal(thRow.status, "posted");
    assert.equal(thRow.remote_id, "th-post-22");

    const replyRow = await db.prepare("SELECT * FROM social_replies").first();
    assert.equal(replyRow.author_handle, "reader.bsky.social");
    assert.equal(replyRow.text, "Loved chapter 3!");

    // Second run finishes Instagram container publish
    const secondRun = await runScheduled(env, "2026-06-01T12:15:00.000Z");
    assert.equal(secondRun.socialProcessed, 1);
    const igRow2 = await db
      .prepare("SELECT status, remote_id FROM social_posts WHERE id = 'sp-ig'")
      .first();
    assert.equal(igRow2.status, "posted");
    assert.equal(igRow2.remote_id, "ig-media-777");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("scheduler blocks spoiler leaks permanently and handles transient 503 vs permanent 401 failures", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  let fetchCalledForSpoiler = false;

  try {
    const now = "2026-06-01T12:00:00.000Z";
    const past = "2026-06-01T11:00:00.000Z";

    await db
      .prepare(
        `INSERT INTO books_catalog
         (book_id, series_slug, number, title, status, spoiler_guard, updated_at)
         VALUES ('obsidian-ledger', 'harbor-chronicles', 2, 'The Obsidian Ledger', 'drafting', ?, ?)`,
      )
      .bind(JSON.stringify({ antagonist_name: "Valen Thorn", forbidden_terms: ["Sunken Bell"] }), past)
      .run();

    await db
      .prepare(
        `INSERT INTO social_posts (id, platform, body, post_at, status, created_at, updated_at)
         VALUES ('sp-spoiler', 'x', 'Turns out Valen Thorn stole the key!', ?, 'queued', ?, ?)`,
      )
      .bind(past, past, past)
      .run();

    await db
      .prepare(
        `INSERT INTO social_posts (id, platform, body, post_at, status, created_at, updated_at)
         VALUES ('sp-503', 'x', 'Transient outage post', ?, 'queued', ?, ?)`,
      )
      .bind(past, past, past)
      .run();

    await db
      .prepare(
        `INSERT INTO social_posts (id, platform, body, post_at, status, created_at, updated_at)
         VALUES ('sp-401', 'facebook', 'Unauthorized post', ?, 'queued', ?, ?)`,
      )
      .bind(past, past, past)
      .run();

    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u === "https://api.twitter.com/2/tweets") {
        if (String(init.body || "").includes("Valen Thorn")) {
          fetchCalledForSpoiler = true;
        }
        return jsonResponse({ error: "Service Unavailable" }, 503);
      }
      if (u === "https://graph.facebook.com/v21.0/fb-page-1/feed") {
        return jsonResponse({ error: { message: "Invalid OAuth access token" } }, 401);
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    const env = makeEnv(db, { BLUESKY_HANDLE: "", BLUESKY_APP_PASSWORD: "" });
    await runScheduled(env, now);

    assert.equal(fetchCalledForSpoiler, false);

    const spoilerRow = await db
      .prepare("SELECT status, error FROM social_posts WHERE id = 'sp-spoiler'")
      .first();
    assert.equal(spoilerRow.status, "failed");
    assert.match(spoilerRow.error, /Permanent spoiler guard hit/i);
    assert.match(spoilerRow.error, /Valen Thorn/);

    const retryRow = await db
      .prepare("SELECT status, attempts, next_retry_at FROM social_posts WHERE id = 'sp-503'")
      .first();
    assert.equal(retryRow.status, "queued");
    assert.equal(retryRow.attempts, 1);
    assert.ok(retryRow.next_retry_at > now);

    const permRow = await db
      .prepare("SELECT status, attempts, error FROM social_posts WHERE id = 'sp-401'")
      .first();
    assert.equal(permRow.status, "failed");
    assert.equal(permRow.attempts, 1);
    assert.match(permRow.error, /401/);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("scheduler batches newsletter sends up to MAX_SENDS_PER_RUN via SES and supports Resend", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  let sesRequests = 0;
  let lastSesPayload = null;
  let lastSesAuth = "";

  try {
    const past = "2026-06-01T10:00:00.000Z";
    const now1 = "2026-06-01T12:00:00.000Z";
    const now2 = "2026-06-01T12:15:00.000Z";

    // Seed 45 active subscribers
    for (let i = 1; i <= 45; i += 1) {
      await db
        .prepare(
          `INSERT INTO subscribers (email, status, unsub_token, created_at)
           VALUES (?, 'active', ?, ?)`,
        )
        .bind(`reader${i}@example.com`, `unsub-${i}`, past)
        .run();
    }

    await db
      .prepare(
        `INSERT INTO newsletters (id, subject, body_html, body_text, send_at, status, created_at, updated_at)
         VALUES ('nl-batch', 'Monthly Dispatch', '<p>Hello! <a href="{{unsubscribe_url}}">Unsubscribe</a></p>', 'Hello!', ?, 'queued', ?, ?)`,
      )
      .bind(past, past, past)
      .run();

    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u === "https://email.us-east-1.amazonaws.com/v2/email/outbound-emails") {
        sesRequests += 1;
        lastSesAuth = init.headers?.Authorization || init.headers?.authorization || "";
        lastSesPayload = JSON.parse(init.body);
        return jsonResponse({ MessageId: `ses-msg-${sesRequests}` });
      }
      if (u === "https://api.resend.com/emails") {
        return jsonResponse({ id: "resend-msg-1" });
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    const sesEnv = makeEnv(db, {
      BLUESKY_HANDLE: "",
      BLUESKY_APP_PASSWORD: "",
      EMAIL_PROVIDER: "ses",
      SES_ACCESS_KEY_ID: "AKIAEXAMPLE",
      SES_SECRET_ACCESS_KEY: "secret-key-example",
    });

    const run1 = await runScheduled(sesEnv, now1);
    assert.equal(run1.newslettersProcessed, 1);
    assert.equal(run1.emailsSent, MAX_SENDS_PER_RUN);
    assert.equal(sesRequests, 40);
    assert.match(lastSesAuth, /^AWS4-HMAC-SHA256 /);

    const decodedMime = Buffer.from(lastSesPayload.Content.Raw.Data, "base64").toString("utf8");
    assert.match(decodedMime, /List-Unsubscribe:/);
    assert.match(decodedMime, /https:\/\/claravance\.example\/o\/nl-batch\?s=/);

    const nlMid = await db.prepare("SELECT status FROM newsletters WHERE id = 'nl-batch'").first();
    assert.equal(nlMid.status, "sending");

    const run2 = await runScheduled(sesEnv, now2);
    assert.equal(run2.emailsSent, 5);
    assert.equal(sesRequests, 45);

    const nlEnd = await db.prepare("SELECT status, sent_at FROM newsletters WHERE id = 'nl-batch'").first();
    assert.equal(nlEnd.status, "sent");
    assert.equal(nlEnd.sent_at, now2);

    // Also verify Resend provider path
    await db
      .prepare(
        `INSERT INTO newsletters (id, subject, body_html, send_at, status, created_at, updated_at)
         VALUES ('nl-resend', 'Resend Dispatch', '<p>Hi via Resend</p>', ?, 'queued', ?, ?)`,
      )
      .bind(now2, now2, now2)
      .run();

    // Limit to 1 active subscriber for Resend check
    await db.prepare("UPDATE subscribers SET status = 'unsubscribed' WHERE id > 1").run();
    const resendEnv = makeEnv(db, {
      BLUESKY_HANDLE: "",
      BLUESKY_APP_PASSWORD: "",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test_key",
    });
    const run3 = await runScheduled(resendEnv, "2026-06-01T12:30:00.000Z");
    assert.equal(run3.emailsSent, 1);
    const resendSend = await db
      .prepare("SELECT status, ses_message_id FROM sends WHERE newsletter_id = 'nl-resend'")
      .first();
    assert.equal(resendSend.status, "sent");
    assert.equal(resendSend.ses_message_id, "resend-msg-1");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("scheduler refreshes stale Meta and Threads tokens (>45 days or missing) and persists encrypted tokens", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const refreshUrls = [];

  try {
    const settingsKey = "test-settings-encryption-key";
    const staleDate = "2026-03-01T00:00:00.000Z"; // >45 days before 2026-06-01
    const now = "2026-06-01T12:00:00.000Z";

    await db
      .prepare(
        `INSERT INTO settings (key, value, hint, updated_at) VALUES
         ('meta_access_token', ?, '••••old1', ?),
         ('meta_token_refreshed_at', ?, ?, ?),
         ('threads_access_token', ?, '••••old2', ?)`,
      )
      .bind(
        await encryptValue(settingsKey, "old-meta-token"),
        staleDate,
        staleDate,
        staleDate,
        staleDate,
        await encryptValue(settingsKey, "old-threads-token"),
        staleDate,
      )
      .run();

    globalThis.fetch = async (url) => {
      const u = String(url);
      refreshUrls.push(u);
      if (u.startsWith("https://graph.facebook.com/v21.0/oauth/access_token")) {
        assert.match(u, /grant_type=fb_exchange_token/);
        assert.match(u, /client_id=meta-app-123/);
        assert.match(u, /client_secret=meta-secret-xyz/);
        assert.match(u, /fb_exchange_token=old-meta-token/);
        return jsonResponse({ access_token: "fresh-meta-token-9999" });
      }
      if (u.startsWith("https://graph.threads.net/refresh_access_token")) {
        assert.match(u, /grant_type=th_refresh_token/);
        assert.match(u, /access_token=old-threads-token/);
        return jsonResponse({ access_token: "fresh-threads-token-8888" });
      }
      throw new Error(`Unexpected URL: ${u}`);
    };

    const env = {
      DB: db,
      SETTINGS_KEY: settingsKey,
      META_APP_ID: "meta-app-123",
      META_APP_SECRET: "meta-secret-xyz",
    };

    await runScheduled(env, now);
    assert.equal(refreshUrls.length, 2);

    const metaRow = await db
      .prepare("SELECT value, hint FROM settings WHERE key = 'meta_access_token'")
      .first();
    assert.notEqual(metaRow.value, "fresh-meta-token-9999");
    assert.equal(metaRow.hint, "••••9999");
    assert.equal(await decryptValue(settingsKey, metaRow.value), "fresh-meta-token-9999");

    const metaTs = await db
      .prepare("SELECT value FROM settings WHERE key = 'meta_token_refreshed_at'")
      .first();
    assert.equal(metaTs.value, now);

    const thRow = await db
      .prepare("SELECT value, hint FROM settings WHERE key = 'threads_access_token'")
      .first();
    assert.equal(thRow.hint, "••••8888");
    assert.equal(await decryptValue(settingsKey, thRow.value), "fresh-threads-token-8888");

    // Second run within 45 days must NOT call refresh endpoints again
    const loaded = await loadSettings(env);
    const secondRefresh = await refreshMetaTokens(env, loaded, "2026-06-15T12:00:00.000Z");
    assert.deepEqual(secondRefresh.refreshed, []);
    assert.equal(refreshUrls.length, 2);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("scheduler runs welcome drip automations with spoiler guard and filters newsletters by target_tag", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const sentEmails = [];

  try {
    const day0 = "2026-06-01T12:00:00.000Z";
    const day3 = "2026-06-04T12:00:00.000Z";
    const day7 = "2026-06-08T12:00:00.000Z";

    await db
      .prepare(
        `INSERT INTO books_catalog
         (book_id, series_slug, number, title, status, spoiler_guard, updated_at)
         VALUES ('obsidian-ledger', 'harbor-chronicles', 2, 'The Obsidian Ledger', 'drafting', ?, ?)`,
      )
      .bind(JSON.stringify({ antagonist_name: "Valen Thorn", forbidden_terms: ["Sunken Bell"] }), day0)
      .run();

    await db
      .prepare(
        `INSERT INTO subscribers (email, status, tags, unsub_token, created_at) VALUES
         ('vip@example.com', 'active', '["reader-magnet","vip"]', 'unsub-vip', ?),
         ('plain@example.com', 'active', '[]', 'unsub-plain', ?)`,
      )
      .bind(day0, day0)
      .run();
    const vipSub = await db.prepare("SELECT id FROM subscribers WHERE email = 'vip@example.com'").first();

    // Target-tag newsletter should only reach vip@example.com
    await db
      .prepare(
        `INSERT INTO newsletters (id, subject, body_html, body_text, target_tag, send_at, status, created_at, updated_at)
         VALUES ('nl-vip', 'VIP Bonus', '<p>VIP only</p>', 'VIP only', 'vip', ?, 'queued', ?, ?)`,
      )
      .bind(day0, day0, day0)
      .run();

    // 3-step welcome automation (Day 0, Day 3, Day 7) + 1 spoiler-blocked automation
    await db
      .prepare(
        `INSERT INTO automations (id, name, trigger_tag, status, created_at, updated_at) VALUES
         ('welcome-drip', 'Welcome Series', 'reader-magnet', 'active', ?, ?),
         ('leaky-drip', 'Leaky Series', '*', 'active', ?, ?)`,
      )
      .bind(day0, day0, day0, day0)
      .run();

    await db
      .prepare(
        `INSERT INTO automation_steps (id, automation_id, step_order, delay_days, subject, preheader, body_html, body_text, created_at, updated_at) VALUES
         ('w-1', 'welcome-drip', 1, 0, 'Day 0 Prequel', 'Start here', '<p>Step 1 <a href="{{unsubscribe_url}}">Unsub</a></p>', 'Step 1', ?, ?),
         ('w-2', 'welcome-drip', 2, 3, 'Day 3 Order', 'Reading order', '<p>Step 2</p>', 'Step 2', ?, ?),
         ('w-3', 'welcome-drip', 3, 7, 'Day 7 Notes', 'Harbor notes', '<p>Step 3</p>', 'Step 3', ?, ?),
         ('leak-1', 'leaky-drip', 1, 0, 'Spoiler: Valen Thorn', '', '<p>Leak</p>', 'Leak', ?, ?)`,
      )
      .bind(day0, day0, day0, day0, day0, day0, day0, day0)
      .run();

    await db
      .prepare(
        `INSERT INTO automation_enrollments (automation_id, subscriber_id, current_step, next_send_at, status, created_at, updated_at) VALUES
         ('welcome-drip', ?, 0, ?, 'active', ?, ?),
         ('leaky-drip', ?, 0, ?, 'active', ?, ?)`,
      )
      .bind(vipSub.id, day0, day0, day0, vipSub.id, day0, day0, day0)
      .run();

    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === "https://api.resend.com/emails") {
        const body = JSON.parse(init.body);
        sentEmails.push(body);
        return jsonResponse({ id: `re-${sentEmails.length}` });
      }
      throw new Error(`Unexpected URL: ${url}`);
    };

    const env = makeEnv(db, {
      BLUESKY_HANDLE: "",
      BLUESKY_APP_PASSWORD: "",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test_key",
    });

    const r1 = await runScheduled(env, day0);
    assert.equal(r1.emailsSent, 1); // only vip@example.com received target_tag='vip'
    assert.equal(r1.automationEmailsSent, 1); // Step 1 sent; leaky-drip blocked
    assert.equal(r1.automationSpoilerBlocked, 1);
    assert.equal(sentEmails.filter((e) => e.subject === "VIP Bonus").length, 1);
    assert.equal(sentEmails.filter((e) => e.subject === "Day 0 Prequel").length, 1);
    assert.equal(sentEmails.some((e) => e.subject.includes("Valen Thorn")), false);

    const leakyAfter = await db
      .prepare("SELECT status FROM automation_enrollments WHERE automation_id = 'leaky-drip'")
      .first();
    assert.equal(leakyAfter.status, "paused");

    const enrollAfter1 = await db
      .prepare("SELECT current_step, next_send_at, status FROM automation_enrollments WHERE automation_id = 'welcome-drip'")
      .first();
    assert.equal(enrollAfter1.current_step, 1);
    assert.equal(enrollAfter1.next_send_at, day3);
    assert.equal(enrollAfter1.status, "active");

    // Day 2: nothing due yet
    const rEarly = await processAutomations(env, await loadSettings(env), "2026-06-03T12:00:00.000Z");
    assert.equal(rEarly.automationEmailsSent, 0);

    // Day 3: step 2 fires, advances next_send_at to day 7
    const r2 = await processAutomations(env, await loadSettings(env), day3);
    assert.equal(r2.automationEmailsSent, 1);
    const enrollAfter2 = await db
      .prepare("SELECT current_step, next_send_at, status FROM automation_enrollments WHERE automation_id = 'welcome-drip'")
      .first();
    assert.equal(enrollAfter2.current_step, 2);
    assert.equal(enrollAfter2.next_send_at, day7);
    assert.equal(enrollAfter2.status, "active");

    // Day 7: step 3 fires and marks enrollment completed
    const r3 = await processAutomations(env, await loadSettings(env), day7);
    assert.equal(r3.automationEmailsSent, 1);
    const enrollAfter3 = await db
      .prepare("SELECT current_step, next_send_at, status FROM automation_enrollments WHERE automation_id = 'welcome-drip'")
      .first();
    assert.equal(enrollAfter3.current_step, 3);
    assert.equal(enrollAfter3.next_send_at, null);
    assert.equal(enrollAfter3.status, "completed");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("scheduler uploads Bluesky images, builds UTF-8 URL facets, skips drafts, and posts approved replies", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const createdRecords = [];

  try {
    const now = "2026-06-02T12:00:00.000Z";
    await db
      .prepare(
        `INSERT INTO social_posts (id, platform, body, media_url, media_type, post_at, status, created_at, updated_at)
         VALUES
           ('sp-media', 'bluesky', 'Check out the cover: https://claravance.example/books/b1 #mystery', 'https://claravance.example/media/cover.png', 'image', '2026-06-02T11:00:00.000Z', 'queued', ?, ?),
           ('sp-draft', 'bluesky', 'Should stay draft.', NULL, NULL, '2026-06-02T11:00:00.000Z', 'draft', ?, ?)`,
      )
      .bind(now, now, now, now)
      .run();

    await db
      .prepare(
        `INSERT INTO social_replies (id, platform, cid, reason, author_handle, text, root_uri, root_cid, received_at, status, reply_text, decided_at, created_at, updated_at)
         VALUES ('at://did:plc:reader/app.bsky.feed.post/r9', 'bluesky', 'cid-r9', 'reply', 'reader.bsky.social', 'When is Book 2 out?', 'at://root9', 'cid-root9', ?, 'approved', 'Out now! https://claravance.example', ?, ?, ?)`,
      )
      .bind(now, now, now, now)
      .run();

    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u === "https://claravance.example/media/cover.png") {
        return new Response(new Uint8Array([137, 80, 78, 71]), {
          status: 200,
          headers: { "content-type": "image/png" },
        });
      }
      if (u.endsWith("/com.atproto.server.createSession")) {
        return jsonResponse({ accessJwt: "bsky-jwt", did: "did:plc:clara", handle: "clara.bsky.social" });
      }
      if (u.endsWith("/com.atproto.repo.uploadBlob")) {
        assert.equal(init.headers["content-type"], "image/png");
        return jsonResponse({ blob: { $type: "blob", ref: { $link: "bafyblob1" }, mimeType: "image/png", size: 4 } });
      }
      if (u.endsWith("/com.atproto.repo.createRecord")) {
        const body = JSON.parse(init.body);
        createdRecords.push(body);
        return jsonResponse({ uri: `at://did:plc:clara/app.bsky.feed.post/${createdRecords.length}`, cid: "cid-x" });
      }
      if (u.includes("listNotifications")) {
        return jsonResponse({ notifications: [] });
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    const env = makeEnv(db);
    const res = await runScheduled(env, now);
    assert.equal(res.socialProcessed, 1);
    assert.equal(res.repliesPosted, 1);
    assert.equal(createdRecords.length, 2);

    // First record: uploaded image embed + link facet
    assert.equal(createdRecords[0].record.embed.$type, "app.bsky.embed.images");
    assert.equal(createdRecords[0].record.facets[0].features[0].uri, "https://claravance.example/books/b1");

    // Second record: Bluesky threaded reply
    assert.equal(createdRecords[1].record.reply.parent.cid, "cid-r9");

    const draftRow = await db.prepare("SELECT status FROM social_posts WHERE id = 'sp-draft'").first();
    assert.equal(draftRow.status, "draft");

    const replyAfter = await db.prepare("SELECT status, remote_id FROM social_replies WHERE id = 'at://did:plc:reader/app.bsky.feed.post/r9'").first();
    assert.equal(replyAfter.status, "posted");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});
