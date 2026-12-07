import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import worker from "../src/worker.js";
import { D1Memory } from "../src/lib/d1-memory.mjs";
import { decryptValue } from "../src/lib/crypto.mjs";

function makeEnv(db, overrides = {}) {
  return {
    DB: db,
    SITE_URL: "https://claravance.example",
    FROM_NAME: "Clara Vance",
    FROM_EMAIL: "clara@claravance.example",
    REPLY_TO: "clara@claravance.example",
    ADMIN_PASSWORD: "super-secret-password",
    SESSION_SECRET: "session-signing-secret",
    SETTINGS_KEY: "settings-encryption-secret",
    PRESS_CONFIG: JSON.stringify({
      schema_version: 1,
      site_url: "https://claravance.example",
      site_title: "Clara Vance",
      newsletter_name: "Almanac Dispatches",
      tagline: "Clockwork mysteries and maritime fiction",
      author: {
        name: "Clara Vance",
        slug: "clara-vance",
        bio: "Author of the Harbor Chronicles.",
      },
    }),
    ...overrides,
  };
}

async function seedCatalogAndContent(db) {
  const now = "2026-06-01T12:00:00.000Z";
  const past = "2026-05-01T12:00:00.000Z";
  const future = "2099-01-01T12:00:00.000Z";

  await db
    .prepare(
      `INSERT INTO books_catalog
       (book_id, series_slug, series_title, number, title, subtitle, status, blurb, cover_path, word_count, scene_count, chapter_count, store_links, spoiler_guard, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "clockwork-almanac",
      "harbor-chronicles",
      "Harbor Chronicles",
      1,
      "The Clockwork Almanac",
      "A Maritime Mystery",
      "published",
      "An archivist uncovers a brass ledger in the tidal vault.",
      "covers/clockwork.png",
      78000,
      42,
      24,
      JSON.stringify({ Bookshop: "https://bookshop.example/clockwork" }),
      JSON.stringify({}),
      now,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO books_catalog
       (book_id, series_slug, series_title, number, title, subtitle, status, blurb, store_links, spoiler_guard, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "obsidian-ledger",
      "harbor-chronicles",
      "Harbor Chronicles",
      2,
      "The Obsidian Ledger",
      "Forthcoming",
      "drafting",
      "Book two in the Harbor Chronicles.",
      JSON.stringify({}),
      JSON.stringify({ antagonist_name: "Valen Thorn", forbidden_terms: ["Sunken Bell"] }),
      now,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO posts (id, title, dek, category, body_html, featured, publish_at, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "tidal-vaults",
      "Inside the Tidal Vaults",
      "Research notes for Book One",
      "Craft",
      "<p>Brine and brass gears.</p>",
      1,
      past,
      "published",
      past,
      past,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO posts (id, title, dek, category, body_html, featured, publish_at, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "secret-future-post",
      "Secret Future Post",
      "Embargoed until 2099",
      "News",
      "<p>Do not show yet.</p>",
      0,
      future,
      "published",
      now,
      now,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO newsletters (id, subject, preheader, body_html, send_at, status, sent_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "issue-01",
      "Harbor Dispatch #1",
      "Spring reading notes",
      "<p>Welcome to the archive.</p>",
      past,
      "sent",
      past,
      past,
      past,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO announcements (id, eyebrow, title, body, cta_label, cta_url, starts_at, ends_at, is_active, priority, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      "ann-1",
      "New Release",
      "The Clockwork Almanac is out now",
      "Order your copy today.",
      "Read more",
      "/books/clockwork-almanac",
      past,
      future,
      1,
      1,
      past,
      past,
    )
    .run();

  await db
    .prepare(
      `INSERT INTO links (id, target_url, book_id, label, clicks, created_at)
       VALUES (?, ?, ?, ?, 0, ?)`,
    )
    .bind("buy-1", "https://bookshop.example/clockwork", "clockwork-almanac", "Bookshop", now)
    .run();
}

test("public routes render pages, date-gate blog posts, and serve XML feeds", async () => {
  const db = new D1Memory();
  try {
    await seedCatalogAndContent(db);
    const env = makeEnv(db, {
      PUBLIC_MEDIA: {
        async get(key) {
          if (key === "covers/clockwork.png") {
            return {
              body: new Uint8Array([137, 80, 78, 71]),
              httpMetadata: { contentType: "image/png" },
            };
          }
          return null;
        },
      },
    });

    const homeRes = await worker.fetch(new Request("https://claravance.example/"), env, {});
    assert.equal(homeRes.status, 200);
    const homeHtml = await homeRes.text();
    assert.match(homeHtml, /The Clockwork Almanac/);
    assert.match(homeHtml, /Inside the Tidal Vaults/);
    assert.match(homeHtml, /The Clockwork Almanac is out now/);
    assert.doesNotMatch(homeHtml, /Secret Future Post/);

    const booksRes = await worker.fetch(new Request("https://claravance.example/books"), env, {});
    assert.equal(booksRes.status, 200);
    const booksHtml = await booksRes.text();
    assert.match(booksHtml, /Harbor Chronicles/);
    assert.match(booksHtml, /The Obsidian Ledger/);

    const bookDetailRes = await worker.fetch(
      new Request("https://claravance.example/books/clockwork-almanac"),
      env,
      {},
    );
    assert.equal(bookDetailRes.status, 200);
    const detailHtml = await bookDetailRes.text();
    assert.match(detailHtml, /https:\/\/bookshop\.example\/clockwork/);

    const missingBookRes = await worker.fetch(
      new Request("https://claravance.example/books/nonexistent"),
      env,
      {},
    );
    assert.equal(missingBookRes.status, 404);

    const blogRes = await worker.fetch(new Request("https://claravance.example/blog"), env, {});
    assert.equal(blogRes.status, 200);
    const blogHtml = await blogRes.text();
    assert.match(blogHtml, /Inside the Tidal Vaults/);
    assert.doesNotMatch(blogHtml, /Secret Future Post/);

    const futurePostRes = await worker.fetch(
      new Request("https://claravance.example/blog/secret-future-post"),
      env,
      {},
    );
    assert.equal(futurePostRes.status, 404);

    const nlRes = await worker.fetch(new Request("https://claravance.example/newsletter"), env, {});
    assert.equal(nlRes.status, 200);
    assert.match(await nlRes.text(), /Harbor Dispatch #1/);

    const rssRes = await worker.fetch(new Request("https://claravance.example/feed.xml"), env, {});
    assert.equal(rssRes.status, 200);
    assert.match(rssRes.headers.get("content-type"), /rss\+xml/);
    const rssXml = await rssRes.text();
    assert.match(rssXml, /<rss version="2.0">/);
    assert.match(rssXml, /Inside the Tidal Vaults/);
    assert.doesNotMatch(rssXml, /Secret Future Post/);

    const mapRes = await worker.fetch(new Request("https://claravance.example/sitemap.xml"), env, {});
    assert.equal(mapRes.status, 200);
    const mapXml = await mapRes.text();
    assert.match(mapXml, /https:\/\/claravance\.example\/books\/clockwork-almanac/);
    assert.match(mapXml, /https:\/\/claravance\.example\/blog\/tidal-vaults/);
    assert.doesNotMatch(mapXml, /secret-future-post/);

    const mediaRes = await worker.fetch(
      new Request("https://claravance.example/media/covers/clockwork.png"),
      env,
      {},
    );
    assert.equal(mediaRes.status, 200);
    assert.equal(mediaRes.headers.get("content-type"), "image/png");

    const annRes = await worker.fetch(
      new Request("https://claravance.example/api/announcements"),
      env,
      {},
    );
    assert.equal(annRes.status, 200);
    const annJson = await annRes.json();
    assert.equal(annJson.announcements.length, 1);
  } finally {
    db.close();
  }
});

test("subscribe, confirm, unsubscribe, preferences, click redirect, and open pixel work", async () => {
  const db = new D1Memory();
  try {
    await seedCatalogAndContent(db);
    const env = makeEnv(db);

    // Honeypot trap silently drops without inserting
    const botRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "bot@spam.example", company: "SpamCorp" }),
      }),
      env,
      {},
    );
    assert.equal(botRes.status, 200);
    const botRow = await db
      .prepare("SELECT * FROM subscribers WHERE email = ?")
      .bind("bot@spam.example")
      .first();
    assert.equal(botRow, null);

    // Valid signup
    const subRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "Reader@Example.com" }),
      }),
      env,
      {},
    );
    assert.equal(subRes.status, 200);
    const subJson = await subRes.json();
    assert.equal(subJson.ok, true);
    assert.equal(subJson.status, "pending");

    const subRow = await db
      .prepare("SELECT * FROM subscribers WHERE email = ?")
      .bind("reader@example.com")
      .first();
    assert.ok(subRow.confirm_token);
    assert.ok(subRow.unsub_token);

    // Confirm
    const confRes = await worker.fetch(
      new Request(`https://claravance.example/confirm?token=${subRow.confirm_token}`),
      env,
      {},
    );
    assert.equal(confRes.status, 200);
    const confirmedRow = await db
      .prepare("SELECT * FROM subscribers WHERE email = ?")
      .bind("reader@example.com")
      .first();
    assert.equal(confirmedRow.status, "active");

    // Preferences update
    const prefRes = await worker.fetch(
      new Request(`https://claravance.example/preferences?token=${subRow.unsub_token}`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: "status=unsubscribed",
      }),
      env,
      {},
    );
    assert.equal(prefRes.status, 200);
    const afterPref = await db
      .prepare("SELECT status FROM subscribers WHERE id = ?")
      .bind(subRow.id)
      .first();
    assert.equal(afterPref.status, "unsubscribed");

    // Re-activate via preferences and unsubscribe via /unsubscribe
    await db.prepare("UPDATE subscribers SET status = 'active' WHERE id = ?").bind(subRow.id).run();
    const unsubRes = await worker.fetch(
      new Request(`https://claravance.example/unsubscribe?token=${subRow.unsub_token}`),
      env,
      {},
    );
    assert.equal(unsubRes.status, 200);
    const unsubRow = await db
      .prepare("SELECT status FROM subscribers WHERE id = ?")
      .bind(subRow.id)
      .first();
    assert.equal(unsubRow.status, "unsubscribed");

    // Click redirect
    const clickRes = await worker.fetch(
      new Request("https://claravance.example/c/buy-1"),
      env,
      {},
    );
    assert.equal(clickRes.status, 302);
    assert.equal(clickRes.headers.get("location"), "https://bookshop.example/clockwork");
    const linkRow = await db.prepare("SELECT clicks FROM links WHERE id = 'buy-1'").first();
    assert.equal(linkRow.clicks, 1);

    // Open pixel
    const openRes = await worker.fetch(
      new Request(`https://claravance.example/o/issue-01?s=${subRow.id}`),
      env,
      {},
    );
    assert.equal(openRes.status, 200);
    assert.equal(openRes.headers.get("content-type"), "image/gif");
    const openBytes = new Uint8Array(await openRes.arrayBuffer());
    assert.equal(openBytes[0], 71); // 'G'
    assert.equal(openBytes[1], 73); // 'I'
    assert.equal(openBytes[2], 70); // 'F'

    const openEvent = await db
      .prepare("SELECT * FROM events WHERE type = 'open' AND newsletter_id = 'issue-01'")
      .first();
    assert.equal(openEvent.subscriber_id, subRow.id);
  } finally {
    db.close();
  }
});

test("dashboard auth, encrypted settings, social queue edits, replies, and logout", async () => {
  const db = new D1Memory();
  try {
    await seedCatalogAndContent(db);
    await db
      .prepare(
        `INSERT INTO social_posts (id, platform, body, post_at, status, created_at, updated_at)
         VALUES ('soc-1', 'bluesky', 'Draft post', '2026-06-02T12:00:00.000Z', 'queued', '2026-06-01T12:00:00.000Z', '2026-06-01T12:00:00.000Z')`,
      )
      .run();

    const env = makeEnv(db);

    // Unauthenticated API request fails with 401
    const unauthRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/overview"),
      env,
      {},
    );
    assert.equal(unauthRes.status, 401);

    // Login
    const loginRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password: "super-secret-password" }),
      }),
      env,
      {},
    );
    assert.equal(loginRes.status, 200);
    const setCookie = loginRes.headers.get("set-cookie");
    assert.ok(setCookie);
    assert.match(setCookie, /pp_session=/);
    assert.match(setCookie, /HttpOnly/);
    const cookieHeader = setCookie.split(";")[0];

    // Dashboard HTML renders authenticated state
    const dashRes = await worker.fetch(
      new Request("https://claravance.example/dashboard", {
        headers: { cookie: cookieHeader },
      }),
      env,
      {},
    );
    assert.equal(dashRes.status, 200);
    assert.match(await dashRes.text(), /data-authenticated="true"/);

    // Save encrypted settings
    const saveRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({
          values: {
            resend_api_key: "re_live_secret_9876",
            bluesky_handle: "clara.bsky.social",
          },
        }),
      }),
      env,
      {},
    );
    assert.equal(saveRes.status, 200);

    const rawRow = await db
      .prepare("SELECT value, hint FROM settings WHERE key = 'resend_api_key'")
      .first();
    assert.notEqual(rawRow.value, "re_live_secret_9876");
    assert.equal(rawRow.hint, "••••9876");
    const decrypted = await decryptValue(env.SETTINGS_KEY, rawRow.value);
    assert.equal(decrypted, "re_live_secret_9876");

    // GET settings returns hint, never raw secret
    const getSettingsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", {
        headers: { cookie: cookieHeader },
      }),
      env,
      {},
    );
    const settingsJson = await getSettingsRes.json();
    const resendItem = settingsJson.keys.find((k) => k.key === "resend_api_key");
    assert.equal(resendItem.hint, "••••9876");
    assert.equal(resendItem.configured, true);

    // Update social post
    const socUpdateRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social/soc-1", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: cookieHeader,
        },
        body: JSON.stringify({ status: "dismissed", body: "Updated body" }),
      }),
      env,
      {},
    );
    assert.equal(socUpdateRes.status, 200);
    const socRow = await db.prepare("SELECT status, body FROM social_posts WHERE id = 'soc-1'").first();
    assert.equal(socRow.status, "dismissed");
    assert.equal(socRow.body, "Updated body");

    // Logout invalidates session
    const logoutRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/logout", {
        method: "POST",
        headers: { cookie: cookieHeader },
      }),
      env,
      {},
    );
    assert.equal(logoutRes.status, 200);

    const afterLogoutRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/overview", {
        headers: { cookie: cookieHeader },
      }),
      env,
      {},
    );
    assert.equal(afterLogoutRes.status, 401);
  } finally {
    db.close();
  }
});

test("themes, SEO meta/JSON-LD, 2:3 covers, author photo, nav without /dashboard, and zero node:* imports", async () => {
  for (const rel of ["src/worker.js", ...fs.readdirSync("src/worker").map((f) => path.join("src/worker", f))]) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(/\bfrom\s+["']node:/.test(src), false, `${rel} must not import node:*`);
    assert.equal(/\bimport\s+["']node:/.test(src), false, `${rel} must not import node:*`);
  }

  const db = new D1Memory();
  try {
    await seedCatalogAndContent(db);

    // Default fallback uses "Author" (not Clara Vance) when PRESS_CONFIG & FROM_NAME omitted
    const fallbackEnv = { DB: db, SITE_URL: "https://author.example" };
    const fbRes = await worker.fetch(new Request("https://author.example/"), fallbackEnv, {});
    const fbHtml = await fbRes.text();
    assert.match(fbHtml, /<h1>Author<\/h1>/);
    assert.match(fbHtml, /data-theme="editorial-paper"/);
    assert.doesNotMatch(fbHtml, /href="\/dashboard"/);

    for (const theme of ["editorial-paper", "coastal-slate", "midnight-ink"]) {
      const env = makeEnv(db, {
        PRESS_CONFIG: JSON.stringify({
          schema_version: 1,
          site_url: "https://claravance.example",
          site_title: "Clara Vance",
          theme,
          author_photo: "author/portrait.jpg",
          author: {
            name: "Clara Vance",
            slug: "clara-vance",
            bio: "Author of the Harbor Chronicles.",
          },
        }),
      });

      const homeRes = await worker.fetch(new Request("https://claravance.example/"), env, {});
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.match(homeHtml, new RegExp(`data-theme="${theme}"`));
      assert.match(homeHtml, /class="author-photo"[^>]*src="\/media\/author\/portrait\.jpg"/);
      assert.match(homeHtml, /aspect-ratio:\s*2\s*\/\s*3/);
      assert.doesNotMatch(homeHtml, /<nav class="nav-links"[\s\S]*\/dashboard/);
      assert.match(homeHtml, /<link rel="canonical" href="https:\/\/claravance\.example\/">/);
      assert.match(homeHtml, /<meta property="og:type" content="website">/);
      assert.match(homeHtml, /<meta property="og:title" content="Clara Vance">/);
      assert.match(homeHtml, /<meta name="twitter:card" content="summary_large_image">/);
      assert.match(homeHtml, /"@type":"Person"/);

      const bookRes = await worker.fetch(
        new Request("https://claravance.example/books/clockwork-almanac"),
        env,
        {},
      );
      assert.equal(bookRes.status, 200);
      const bookHtml = await bookRes.text();
      assert.match(
        bookHtml,
        /<link rel="canonical" href="https:\/\/claravance\.example\/books\/clockwork-almanac">/,
      );
      assert.match(bookHtml, /<meta property="og:type" content="book">/);
      assert.match(
        bookHtml,
        /<meta property="og:image" content="https:\/\/claravance\.example\/media\/covers\/clockwork\.png">/,
      );
      assert.match(bookHtml, /"@type":"Book"/);
      assert.match(bookHtml, /"name":"The Clockwork Almanac"/);
    }
  } finally {
    db.close();
  }
});

test("SES SNS webhook handles SubscriptionConfirmation, Bounce, and Complaint", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  let confirmedUrl = "";

  try {
    await seedCatalogAndContent(db);
    const now = "2026-06-01T12:00:00.000Z";
    await db
      .prepare(
        `INSERT INTO subscribers (email, status, unsub_token, created_at)
         VALUES ('bounced@example.com', 'active', 'u1', ?), ('complained@example.com', 'active', 'u2', ?)`,
      )
      .bind(now, now)
      .run();

    const sub1 = await db.prepare("SELECT id FROM subscribers WHERE email = 'bounced@example.com'").first();
    await db
      .prepare(
        `INSERT INTO sends (newsletter_id, subscriber_id, email, ses_message_id, status)
         VALUES ('issue-01', ?, 'bounced@example.com', 'ses-id-1', 'sent')`,
      )
      .bind(sub1.id)
      .run();

    globalThis.fetch = async (url) => {
      confirmedUrl = String(url);
      return new Response("OK", { status: 200 });
    };

    const env = makeEnv(db);

    // 1. SubscriptionConfirmation
    const subConfRes = await worker.fetch(
      new Request("https://claravance.example/api/webhooks/ses", {
        method: "POST",
        headers: { "content-type": "text/plain; charset=UTF-8" },
        body: JSON.stringify({
          Type: "SubscriptionConfirmation",
          SubscribeURL: "https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=abc",
        }),
      }),
      env,
      {},
    );
    assert.equal(subConfRes.status, 200);
    assert.equal(
      confirmedUrl,
      "https://sns.us-east-1.amazonaws.com/?Action=ConfirmSubscription&Token=abc",
    );

    // 2. Bounce Notification
    const bounceRes = await worker.fetch(
      new Request("https://claravance.example/api/webhooks/ses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          Type: "Notification",
          Message: JSON.stringify({
            notificationType: "Bounce",
            mail: { messageId: "ses-id-1" },
            bounce: {
              bounceType: "Permanent",
              bouncedRecipients: [{ emailAddress: "Bounced@Example.com" }],
            },
          }),
        }),
      }),
      env,
      {},
    );
    assert.equal(bounceRes.status, 200);
    const bouncedSub = await db
      .prepare("SELECT status FROM subscribers WHERE email = 'bounced@example.com'")
      .first();
    assert.equal(bouncedSub.status, "bounced");
    const bouncedSend = await db
      .prepare("SELECT status FROM sends WHERE ses_message_id = 'ses-id-1'")
      .first();
    assert.equal(bouncedSend.status, "bounced");
    const bounceEvt = await db
      .prepare("SELECT type, email, ses_message_id FROM events WHERE type = 'bounce'")
      .first();
    assert.equal(bounceEvt.email, "bounced@example.com");
    assert.equal(bounceEvt.ses_message_id, "ses-id-1");

    // 3. Complaint Notification
    const compRes = await worker.fetch(
      new Request("https://claravance.example/api/webhooks/ses", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          Type: "Notification",
          Message: JSON.stringify({
            notificationType: "Complaint",
            mail: { messageId: "ses-id-2" },
            complaint: {
              complainedRecipients: [{ emailAddress: "complained@example.com" }],
            },
          }),
        }),
      }),
      env,
      {},
    );
    assert.equal(compRes.status, 200);
    const compSub = await db
      .prepare("SELECT status FROM subscribers WHERE email = 'complained@example.com'")
      .first();
    assert.equal(compSub.status, "complained");
    const compEvt = await db
      .prepare("SELECT type, email FROM events WHERE type = 'complaint'")
      .first();
    assert.equal(compEvt.email, "complained@example.com");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("Turnstile verification enforces token when TURNSTILE_SECRET_KEY is configured", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;

  try {
    await seedCatalogAndContent(db);
    const env = makeEnv(db, {
      TURNSTILE_SECRET_KEY: "turnstile-secret-123",
      TURNSTILE_SITE_KEY: "turnstile-site-abc",
    });

    // Missing token -> 400
    const missingRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "reader1@example.com" }),
      }),
      env,
      {},
    );
    assert.equal(missingRes.status, 400);

    // Failed verification -> 400
    globalThis.fetch = async (url) => {
      assert.equal(String(url), "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      return new Response(JSON.stringify({ success: false }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const failRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "reader1@example.com", turnstile_token: "bad-tok" }),
      }),
      env,
      {},
    );
    assert.equal(failRes.status, 400);

    // Valid verification -> 200
    globalThis.fetch = async (url, init) => {
      assert.equal(String(url), "https://challenges.cloudflare.com/turnstile/v0/siteverify");
      assert.match(String(init.body), /secret=turnstile-secret-123/);
      assert.match(String(init.body), /response=good-tok/);
      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const okRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "reader1@example.com", turnstile_token: "good-tok" }),
      }),
      env,
      {},
    );
    assert.equal(okRes.status, 200);
    const subRow = await db
      .prepare("SELECT status FROM subscribers WHERE email = 'reader1@example.com'")
      .first();
    assert.equal(subRow.status, "pending");
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("Dashboard CMS CRUD, spoiler guard, test-send, media upload, dry-run, and DEMO_MODE", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const r2Store = new Map();
  let testEmailSent = null;

  try {
    await seedCatalogAndContent(db);
    const env = makeEnv(db, {
      ADMIN_TOKEN: "admin-bearer-secret",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_test_123",
      PUBLIC_MEDIA: {
        async put(key, data, opts) {
          r2Store.set(key, { data, httpMetadata: opts?.httpMetadata || {} });
        },
        async get(key) {
          const item = r2Store.get(key);
          if (!item) return null;
          return { body: item.data, httpMetadata: item.httpMetadata };
        },
      },
    });
    const authHeaders = {
      "content-type": "application/json",
      authorization: "Bearer admin-bearer-secret",
    };

    // Dashboard HTML exposes new CMS tabs & widgets
    const dashRes = await worker.fetch(
      new Request("https://claravance.example/dashboard", {
        headers: { authorization: "Bearer admin-bearer-secret" },
      }),
      env,
      {},
    );
    const dashHtml = await dashRes.text();
    assert.match(dashHtml, /data-tab="posts"/);
    assert.match(dashHtml, /data-tab="media"/);
    assert.match(dashHtml, /dry-run-btn/);
    assert.match(dashHtml, /\/api\/dashboard\/social-studio\.js/);

    // 1. Blog Posts CRUD
    const createPostRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: "Harbor Lantern Notes",
          dek: "Behind the scenes",
          category: "Craft",
          body_md: "# Lanterns\n\nA **bright** beacon.",
          publish_at: "2026-05-15T12:00:00Z",
        }),
      }),
      env,
      {},
    );
    assert.equal(createPostRes.status, 200);
    const createdPost = (await createPostRes.json()).item;
    assert.equal(createdPost.id, "harbor-lantern-notes");
    assert.match(createdPost.body_html, /<h1>Lanterns<\/h1>/);
    assert.match(createdPost.body_html, /<strong>bright<\/strong>/);
    assert.equal(createdPost.read_time, "1 min read");

    const listPostsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(listPostsRes.status, 200);
    assert.ok((await listPostsRes.json()).items.some((p) => p.id === "harbor-lantern-notes"));

    const editPostRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts/harbor-lantern-notes", {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({
          title: "Harbor Lantern Notes Revised",
          body_md: "Updated **markdown** copy.",
        }),
      }),
      env,
      {},
    );
    assert.equal(editPostRes.status, 200);
    const editedPost = (await editPostRes.json()).item;
    assert.equal(editedPost.title, "Harbor Lantern Notes Revised");
    assert.match(editedPost.body_html, /<strong>markdown<\/strong>/);

    // Public blog post renders the edited post
    const pubPostRes = await worker.fetch(
      new Request("https://claravance.example/blog/harbor-lantern-notes"),
      env,
      {},
    );
    assert.equal(pubPostRes.status, 200);
    assert.match(await pubPostRes.text(), /Harbor Lantern Notes Revised/);

    const delPostRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts/harbor-lantern-notes", {
        method: "DELETE",
        headers: authHeaders,
      }),
      env,
      {},
    );
    assert.equal(delPostRes.status, 200);

    // 2. Newsletter create + test-send
    const createNlRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/newsletters", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          id: "nl-cms-1",
          subject: "Summer Harbor Letter",
          preheader: "New notes",
          body_md: "Hello **readers**!",
          send_at: "2026-05-20T12:00:00Z",
          status: "queued",
        }),
      }),
      env,
      {},
    );
    assert.equal(createNlRes.status, 200);
    const nlJson = await createNlRes.json();
    assert.match(nlJson.item.body_html, /<strong>readers<\/strong>/);

    globalThis.fetch = async (url, init) => {
      if (String(url) === "https://api.resend.com/emails") {
        testEmailSent = JSON.parse(init.body);
        return new Response(JSON.stringify({ id: "re-test-msg" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    };
    const testSendRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/newsletters/nl-cms-1/test-send", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ to: "preview@example.com" }),
      }),
      env,
      {},
    );
    assert.equal(testSendRes.status, 200);
    assert.deepEqual(testEmailSent.to, ["preview@example.com"]);
    assert.equal(testEmailSent.subject, "[TEST] Summer Harbor Letter");

    // 3. Social compose with char limit + live spoiler check
    const tooLongRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          platform: "x",
          body: "X".repeat(281),
        }),
      }),
      env,
      {},
    );
    assert.equal(tooLongRes.status, 400);

    const spoilerRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          platform: "bluesky",
          body: "Wait until Valen Thorn enters the harbor!",
        }),
      }),
      env,
      {},
    );
    assert.equal(spoilerRes.status, 400);
    const spoilerJson = await spoilerRes.json();
    assert.ok(spoilerJson.hits.length >= 1);

    const okSocRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          id: "soc-cms-1",
          platform: "bluesky",
          body: "Check out Book 1 today!",
          post_at: "2026-05-20T12:00:00Z",
        }),
      }),
      env,
      {},
    );
    assert.equal(okSocRes.status, 200);

    // 4. Announcements create, toggle, delete
    const annCreateRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/announcements", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ id: "ann-cms", title: "Live Q&A Friday" }),
      }),
      env,
      {},
    );
    assert.equal(annCreateRes.status, 200);

    const annToggleRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/announcements", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ id: "ann-cms", is_active: false }),
      }),
      env,
      {},
    );
    assert.equal(annToggleRes.status, 200);
    assert.equal((await annToggleRes.json()).item.is_active, 0);

    const annDelRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/announcements/ann-cms", {
        method: "DELETE",
        headers: authHeaders,
      }),
      env,
      {},
    );
    assert.equal(annDelRes.status, 200);

    // 5. Media upload -> R2 + /media/:key fetch
    const mediaUploadRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/media", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          key: "covers/new-cover.png",
          content_type: "image/png",
          data_base64: Buffer.from([137, 80, 78, 71]).toString("base64"),
        }),
      }),
      env,
      {},
    );
    assert.equal(mediaUploadRes.status, 200);
    const mediaJson = await mediaUploadRes.json();
    assert.equal(mediaJson.url, "/media/covers/new-cover.png");

    const mediaGetRes = await worker.fetch(
      new Request("https://claravance.example/media/covers/new-cover.png"),
      env,
      {},
    );
    assert.equal(mediaGetRes.status, 200);
    assert.equal(mediaGetRes.headers.get("content-type"), "image/png");

    // 6. Scheduler dry-run (does not call fetch or mutate)
    globalThis.fetch = () => {
      throw new Error("dry-run must not call fetch");
    };
    const dryRunRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/scheduler/dry-run", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ now: "2026-06-01T12:00:00.000Z" }),
      }),
      env,
      {},
    );
    assert.equal(dryRunRes.status, 200);
    const dryJson = await dryRunRes.json();
    assert.equal(dryJson.ok, true);
    assert.ok(dryJson.dueNewsletters.some((n) => n.id === "nl-cms-1"));
    assert.ok(dryJson.dueSocialPosts.some((s) => s.id === "soc-cms-1"));

    // 7. DEMO_MODE blocks writes & external sends while rendering demo bar
    const demoEnv = makeEnv(db, {
      ADMIN_TOKEN: "admin-bearer-secret",
      DEMO_MODE: "true",
    });
    const demoHomeRes = await worker.fetch(new Request("https://claravance.example/"), demoEnv, {});
    assert.match(await demoHomeRes.text(), /Live Read-Only PlotLint Press Demo/);

    const demoSubRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "demo-visitor@example.com" }),
      }),
      demoEnv,
      {},
    );
    assert.equal(demoSubRes.status, 200);
    const demoSubJson = await demoSubRes.json();
    assert.equal(demoSubJson.ok, true);
    assert.equal(demoSubJson.demo, true);
    const demoSubRow = await db
      .prepare("SELECT * FROM subscribers WHERE email = 'demo-visitor@example.com'")
      .first();
    assert.equal(demoSubRow, null);

    const demoWriteRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ title: "Blocked in demo" }),
      }),
      demoEnv,
      {},
    );
    assert.equal(demoWriteRes.status, 403);
    assert.equal((await demoWriteRes.json()).demo, true);

    const demoDryRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/scheduler/dry-run", {
        method: "POST",
        headers: authHeaders,
      }),
      demoEnv,
      {},
    );
    assert.equal(demoDryRes.status, 200);

    // Interactive DEMO_MODE tour: /dashboard unlocked without credentials, /about + ?theme work, spoiler-check & masked subscribers
    const demoDashHtmlRes = await worker.fetch(new Request("https://claravance.example/dashboard"), demoEnv, {});
    assert.equal(demoDashHtmlRes.status, 200);
    const demoDashHtml = await demoDashHtmlRes.text();
    assert.match(demoDashHtml, /data-authenticated="true"/);
    assert.match(demoDashHtml, /Live Spoiler Guard Sandbox/);

    const demoOverviewRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/overview"),
      demoEnv,
      {},
    );
    assert.equal(demoOverviewRes.status, 200);
    const demoOverviewJson = await demoOverviewRes.json();
    assert.ok(Array.isArray(demoOverviewJson.spoilerRules));
    assert.ok(demoOverviewJson.spoilerRules.length >= 1);
    assert.ok(demoOverviewJson.engagement && typeof demoOverviewJson.engagement.opens === "number");
    assert.ok(typeof demoOverviewJson.booksCount === "number");

    const demoBooksRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/books"),
      demoEnv,
      {},
    );
    assert.equal(demoBooksRes.status, 200);
    const demoBooksJson = await demoBooksRes.json();
    assert.ok(Array.isArray(demoBooksJson.items) && demoBooksJson.items.length >= 1);

    const nonDemoThemeRes = await worker.fetch(
      new Request("https://claravance.example/?theme=midnight-ink"),
      env,
      {},
    );
    assert.match(await nonDemoThemeRes.text(), /data-theme="editorial-paper"/);

    const demoSubsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/subscribers"),
      demoEnv,
      {},
    );
    assert.equal(demoSubsRes.status, 200);
    const demoSubsJson = await demoSubsRes.json();
    assert.ok(Array.isArray(demoSubsJson.items));
    if (demoSubsJson.items.length > 0) {
      assert.match(demoSubsJson.items[0].email, /•••/);
    }

    const demoSpoilerHitRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/spoiler-check", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: "Wait until Valen Thorn enters the harbor!" }),
      }),
      demoEnv,
      {},
    );
    assert.equal(demoSpoilerHitRes.status, 200);
    assert.equal((await demoSpoilerHitRes.json()).blocked, true);

    const aboutRes = await worker.fetch(new Request("https://claravance.example/about?theme=coastal-slate"), demoEnv, {});
    assert.equal(aboutRes.status, 200);
    const aboutHtml = await aboutRes.text();
    assert.match(aboutHtml, /About Clara Vance/);
    assert.match(aboutHtml, /data-theme="coastal-slate"/);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("reader magnet gated download, subscriber tags, automations API, store_links /c/ upsert, and /demo-store preview", async () => {
  const db = new D1Memory();
  const originalFetch = globalThis.fetch;
  const r2Store = new Map();
  const emailsSent = [];

  try {
    await seedCatalogAndContent(db);
    r2Store.set("assets/prequel/midnight-tide.epub", {
      data: new Uint8Array([80, 75, 3, 4]),
      httpMetadata: { contentType: "application/epub+zip" },
    });

    // Seed a welcome automation matching tag 'reader-magnet'
    const now = "2026-06-01T12:00:00.000Z";
    await db
      .prepare(
        `INSERT INTO automations (id, name, trigger_tag, status, created_at, updated_at)
         VALUES ('welcome-series', 'Welcome Series', 'reader-magnet', 'active', ?, ?)`,
      )
      .bind(now, now)
      .run();
    await db
      .prepare(
        `INSERT INTO automation_steps (id, automation_id, step_order, delay_days, subject, preheader, body_html, body_text, created_at, updated_at)
         VALUES ('w1', 'welcome-series', 1, 0, 'Welcome Aboard', 'Start here', '<p>Hello!</p>', 'Hello!', ?, ?)`,
      )
      .bind(now, now)
      .run();

    const env = makeEnv(db, {
      ADMIN_TOKEN: "admin-bearer-secret",
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_live_123",
      MANAGED_EMAIL: "true",
      SESSION_SECRET: "session-hmac-secret",
      PRESS_CONFIG: JSON.stringify({
        schema_version: 1,
        site_url: "https://claravance.example",
        site_title: "Clara Vance",
        newsletter_name: "Harbor Dispatches",
        managed_email: true,
        reader_magnet: {
          title: "The Midnight Tide (Prequel)",
          description: "Free spoiler-free prequel EPUB.",
          asset_path: "/assets/prequel/midnight-tide.epub",
          tag: "reader-magnet",
          cta_label: "Download Free EPUB",
        },
        author: { name: "Clara Vance", slug: "clara-vance" },
      }),
      PUBLIC_MEDIA: {
        async get(key) {
          const item = r2Store.get(key);
          return item ? { body: item.data, httpMetadata: item.httpMetadata } : null;
        },
      },
    });
    const authHeaders = {
      "content-type": "application/json",
      authorization: "Bearer admin-bearer-secret",
    };

    // 1. /demo-store/:book_id/:retailer is 404 when not DEMO_MODE, 200 when DEMO_MODE=true
    const nonDemoStoreRes = await worker.fetch(
      new Request("https://claravance.example/demo-store/clockwork-almanac/kindle"),
      env,
      {},
    );
    assert.equal(nonDemoStoreRes.status, 404);

    const demoEnv = { ...env, DEMO_MODE: "true" };
    const demoStoreRes = await worker.fetch(
      new Request("https://claravance.example/demo-store/clockwork-almanac/kindle"),
      demoEnv,
      {},
    );
    assert.equal(demoStoreRes.status, 200);
    const demoStoreHtml = await demoStoreRes.text();
    assert.match(demoStoreHtml, /Amazon Kindle — The Clockwork Almanac/);
    assert.match(demoStoreHtml, /href="\/books\/clockwork-almanac"/);

    // 2. Demo subscribe returns magnet_preview_url and /download/demo-preview streams attachment
    const demoSubRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "demo@example.com", tag: "reader-magnet" }),
      }),
      demoEnv,
      {},
    );
    const demoSubJson = await demoSubRes.json();
    assert.equal(demoSubJson.ok, true);
    assert.equal(demoSubJson.demo, true);
    assert.equal(demoSubJson.magnet_preview_url, "/download/demo-preview");

    const demoDlRes = await worker.fetch(
      new Request("https://claravance.example/download/demo-preview"),
      demoEnv,
      {},
    );
    assert.equal(demoDlRes.status, 200);
    assert.match(demoDlRes.headers.get("content-disposition") || "", /attachment; filename="midnight-tide\.epub"/);

    // Non-demo mode blocks demo-preview
    const nonDemoDlRes = await worker.fetch(
      new Request("https://claravance.example/download/demo-preview"),
      env,
      {},
    );
    assert.equal(nonDemoDlRes.status, 403);

    // 3. Live subscribe with tag -> confirm -> enrolls automation -> signed /download/:token -> logs download
    globalThis.fetch = async (url, init = {}) => {
      if (String(url) === "https://api.resend.com/emails") {
        emailsSent.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ id: `re-${emailsSent.length}` }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    };

    const subRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "magnet-reader@example.com", tag: "reader-magnet" }),
      }),
      env,
      {},
    );
    assert.equal(subRes.status, 200);

    const subRow = await db
      .prepare("SELECT * FROM subscribers WHERE email = 'magnet-reader@example.com'")
      .first();
    assert.deepEqual(JSON.parse(subRow.tags), ["reader-magnet"]);

    const confirmRes = await worker.fetch(
      new Request(`https://claravance.example/confirm?token=${encodeURIComponent(subRow.confirm_token)}`),
      env,
      {},
    );
    assert.equal(confirmRes.status, 200);
    const confirmHtml = await confirmRes.text();
    const dlMatch = confirmHtml.match(/href="(\/download\/[^"]+)"/);
    assert.ok(dlMatch, "Expected signed /download/:token CTA on /confirm page");
    assert.ok(emailsSent.some((e) => e.subject.includes("The Midnight Tide (Prequel)")));

    const enrollment = await db
      .prepare("SELECT * FROM automation_enrollments WHERE subscriber_id = ?")
      .bind(subRow.id)
      .first();
    assert.ok(enrollment);
    assert.equal(enrollment.automation_id, "welcome-series");
    assert.equal(enrollment.status, "active");

    const dlRes = await worker.fetch(
      new Request(`https://claravance.example${dlMatch[1]}`),
      env,
      {},
    );
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.headers.get("content-type"), "application/epub+zip");
    assert.match(dlRes.headers.get("content-disposition") || "", /attachment; filename="midnight-tide\.epub"/);

    const dlEvt = await db
      .prepare("SELECT * FROM events WHERE type = 'download' AND subscriber_id = ?")
      .bind(subRow.id)
      .first();
    assert.ok(dlEvt);

    // Invalid/tampered token -> 403
    const badDlRes = await worker.fetch(
      new Request("https://claravance.example/download/bad.token"),
      env,
      {},
    );
    assert.equal(badDlRes.status, 403);

    // 4. Dashboard books save auto-upserts tracked /c/ links
    const bookSaveRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/books/clockwork-almanac", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          status: "published",
          store_links: {
            "Amazon Kindle": "https://amazon.example/dp/B001",
            "Bookshop.org": "https://bookshop.org/a/123",
            price: "$4.99",
            formats: "eBook, Paperback",
          },
        }),
      }),
      env,
      {},
    );
    assert.equal(bookSaveRes.status, 200);

    const kindleLink = await db
      .prepare("SELECT * FROM links WHERE id = 'clockwork-almanac-amazon-kindle'")
      .first();
    assert.equal(kindleLink.target_url, "https://amazon.example/dp/B001");
    assert.equal(kindleLink.label, "Amazon Kindle");
    const priceLink = await db
      .prepare("SELECT * FROM links WHERE id = 'clockwork-almanac-price'")
      .first();
    assert.equal(priceLink, null);

    // 5. Dashboard automations GET/POST (with spoiler guard) + subscribers tag filter/edit + settings managedEmail
    const autoListRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/automations", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(autoListRes.status, 200);
    const autoListJson = await autoListRes.json();
    assert.equal(autoListJson.items[0].enrolled_count, 1);

    const autoSpoilerRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/automations", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          id: "welcome-series",
          name: "Welcome Series",
          step_order: 2,
          delay_days: 3,
          subject: "Meet Valen Thorn",
          body_md: "Spoiler test",
        }),
      }),
      env,
      {},
    );
    assert.equal(autoSpoilerRes.status, 400);

    const autoAddStepRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/automations", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          id: "welcome-series",
          name: "Welcome Series",
          step_order: 2,
          delay_days: 3,
          subject: "Reading Order Guide",
          body_md: "Start with Book 1!",
        }),
      }),
      env,
      {},
    );
    assert.equal(autoAddStepRes.status, 200);
    const autoUpdated = (await autoAddStepRes.json()).item;
    assert.equal(autoUpdated.steps.length, 2);

    const subTagEditRes = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/subscribers/${subRow.id}`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ tags: ["reader-magnet", "arc-team"] }),
      }),
      env,
      {},
    );
    assert.equal(subTagEditRes.status, 200);
    assert.deepEqual((await subTagEditRes.json()).item.tags, ["reader-magnet", "arc-team"]);

    const subFilterRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/subscribers?tag=arc-team", {
        headers: authHeaders,
      }),
      env,
      {},
    );
    assert.equal(subFilterRes.status, 200);
    const subFilterItems = (await subFilterRes.json()).items;
    assert.equal(subFilterItems.length, 1);
    assert.equal(subFilterItems[0].email, "magnet-reader@example.com");

    const nlTagRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/newsletters", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          id: "nl-arc",
          subject: "ARC Team Update",
          target_tag: "arc-team",
          body_md: "ARC copies are ready!",
        }),
      }),
      env,
      {},
    );
    assert.equal(nlTagRes.status, 200);
    assert.equal((await nlTagRes.json()).item.target_tag, "arc-team");

    const settingsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(settingsRes.status, 200);
    assert.equal((await settingsRes.json()).managedEmail, true);

    const demoSettingsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings"),
      { ...demoEnv, MANAGED_EMAIL: "", PRESS_CONFIG: undefined },
      {},
    );
    assert.equal((await demoSettingsRes.json()).managedEmail, false);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});

test("safe runtime fallback on unmigrated DB without subscribers.tags, newsletters.target_tag, or automations tables", async () => {
  const db = new D1Memory({ skipSchema: true });
  try {
    await db.exec(`
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, hint TEXT, updated_at TEXT NOT NULL);
      CREATE TABLE admin_sessions (token TEXT PRIMARY KEY, created_at TEXT NOT NULL, expires_at TEXT NOT NULL);
      CREATE TABLE books_catalog (book_id TEXT PRIMARY KEY, series_slug TEXT NOT NULL, series_title TEXT, number INTEGER NOT NULL, title TEXT NOT NULL, subtitle TEXT, status TEXT NOT NULL DEFAULT 'planned', blurb TEXT, cover_path TEXT, word_count INTEGER NOT NULL DEFAULT 0, scene_count INTEGER NOT NULL DEFAULT 0, chapter_count INTEGER NOT NULL DEFAULT 0, store_links TEXT NOT NULL DEFAULT '{}', artifacts TEXT NOT NULL DEFAULT '{}', spoiler_guard TEXT NOT NULL DEFAULT '{}', updated_at TEXT NOT NULL);
      CREATE TABLE posts (id TEXT PRIMARY KEY, title TEXT NOT NULL, dek TEXT, category TEXT, accent TEXT, excerpt TEXT, body_html TEXT NOT NULL, read_time TEXT, tags TEXT, hero_caption TEXT, hero_image TEXT, featured INTEGER NOT NULL DEFAULT 0, publish_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'published', source_path TEXT, content_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE subscribers (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, status TEXT NOT NULL DEFAULT 'pending', unsub_token TEXT, confirm_token TEXT, confirmed_at TEXT, ip TEXT, user_agent TEXT, referer TEXT, created_at TEXT NOT NULL);
      CREATE TABLE newsletters (id TEXT PRIMARY KEY, subject TEXT NOT NULL, preheader TEXT, body_html TEXT NOT NULL, body_text TEXT, send_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', source_path TEXT, content_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, sent_at TEXT);
      CREATE TABLE sends (id INTEGER PRIMARY KEY AUTOINCREMENT, newsletter_id TEXT NOT NULL, subscriber_id INTEGER NOT NULL, email TEXT NOT NULL, ses_message_id TEXT, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, next_retry_at TEXT, sent_at TEXT, error TEXT, UNIQUE(newsletter_id, subscriber_id));
      CREATE TABLE social_posts (id TEXT PRIMARY KEY, platform TEXT NOT NULL, body TEXT NOT NULL, link_url TEXT, media_url TEXT, media_type TEXT, container_id TEXT, post_at TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'queued', attempts INTEGER NOT NULL DEFAULT 0, next_retry_at TEXT, newsletter_id TEXT, remote_id TEXT, source_path TEXT, content_hash TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, posted_at TEXT, error TEXT);
      CREATE TABLE social_replies (id TEXT PRIMARY KEY, platform TEXT NOT NULL DEFAULT 'bluesky', cid TEXT NOT NULL, reason TEXT, author_did TEXT, author_handle TEXT, author_name TEXT, author_bio TEXT, text TEXT, root_uri TEXT, root_cid TEXT, context TEXT, thread TEXT, answered_by_her INTEGER NOT NULL DEFAULT 0, received_at TEXT, status TEXT NOT NULL DEFAULT 'new', reply_text TEXT, decision_note TEXT, review TEXT, decided_by TEXT, decided_at TEXT, remote_id TEXT, posted_at TEXT, error TEXT, attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE announcements (id TEXT PRIMARY KEY, eyebrow TEXT, title TEXT NOT NULL, body TEXT, cta_label TEXT, cta_url TEXT, starts_at TEXT NOT NULL, ends_at TEXT, is_active INTEGER NOT NULL DEFAULT 1, priority INTEGER NOT NULL DEFAULT 10, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
      CREATE TABLE links (id TEXT PRIMARY KEY, target_url TEXT NOT NULL, book_id TEXT, label TEXT, clicks INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
      CREATE TABLE events (id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL, newsletter_id TEXT, subscriber_id INTEGER, email TEXT, url TEXT, ses_message_id TEXT, meta TEXT, created_at TEXT NOT NULL);
    `);

    const env = makeEnv(db, { ADMIN_TOKEN: "admin-secret" });
    const authHeaders = { "content-type": "application/json", authorization: "Bearer admin-secret" };

    const subRes = await worker.fetch(
      new Request("https://claravance.example/api/subscribe", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "legacy@example.com", tag: "reader-magnet" }),
      }),
      env,
      {},
    );
    assert.equal(subRes.status, 200);

    const subRow = await db.prepare("SELECT * FROM subscribers WHERE email = 'legacy@example.com'").first();
    const confirmRes = await worker.fetch(
      new Request(`https://claravance.example/confirm?token=${encodeURIComponent(subRow.confirm_token)}`),
      env,
      {},
    );
    assert.equal(confirmRes.status, 200);

    const dashSubsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/subscribers", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(dashSubsRes.status, 200);
    assert.deepEqual((await dashSubsRes.json()).items[0].tags, []);

    const dashNlCreate = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/newsletters", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ subject: "Legacy Issue", body_md: "Hi", target_tag: "vip" }),
      }),
      env,
      {},
    );
    assert.equal(dashNlCreate.status, 200);

    const dashAutoRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/automations", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(dashAutoRes.status, 200);
    assert.deepEqual((await dashAutoRes.json()).items, []);
  } finally {
    db.close();
  }
});

test("Social Studio batch create, draft, edit/delete, publish-now, test-connection, reply dispatch, and media library", async () => {
  const db = new D1Memory();
  const r2Map = new Map([
    ["covers/clockwork.png", { body: new Uint8Array([137, 80, 78, 71]), httpMetadata: { contentType: "image/png" } }],
  ]);
  const r2 = {
    async get(key) { return r2Map.get(key) || null; },
    async put(key, body, opts) { r2Map.set(key, { body, httpMetadata: opts?.httpMetadata || {} }); },
    async list() {
      return {
        objects: Array.from(r2Map.entries()).map(([key, v]) => ({ key, httpMetadata: v.httpMetadata })),
      };
    },
  };
  const originalFetch = globalThis.fetch;
  try {
    await seedCatalogAndContent(db);
    const env = makeEnv(db, {
      ADMIN_TOKEN: "admin-secret",
      PUBLIC_MEDIA: r2,
      BLUESKY_HANDLE: "clara.bsky.social",
      BLUESKY_APP_PASSWORD: "bsky-app-password",
    });
    const authHeaders = { "content-type": "application/json", authorization: "Bearer admin-secret" };

    // 1. Social Studio frontend bundle endpoint
    const jsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social-studio.js"),
      env,
      {},
    );
    assert.equal(jsRes.status, 200);
    assert.match(jsRes.headers.get("content-type"), /javascript/);
    const jsBody = await jsRes.text();
    assert.match(jsBody, /PlotLintSocialStudio/);

    // 2. Batch multi-platform create + per-channel overrides
    const batchRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          platforms: ["bluesky", "x"],
          body: "Default announcement copy for Alder Bay.",
          overrides: { x: { body: "Short X announcement!" } },
          link_url: "https://claravance.example/books/clockwork-almanac",
          post_at: "2026-12-12T15:00:00Z",
          status: "queued",
        }),
      }),
      env,
      {},
    );
    assert.equal(batchRes.status, 200);
    const batchJson = await batchRes.json();
    assert.equal(batchJson.items.length, 2);
    assert.equal(batchJson.items.find((x) => x.platform === "x").body, "Short X announcement!");

    // 3. Draft post allows long/unscheduled copy until queued
    const draftRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          platform: "bluesky",
          body: "Draft idea about upcoming release.",
          status: "draft",
        }),
      }),
      env,
      {},
    );
    assert.equal(draftRes.status, 200);
    const draftItem = (await draftRes.json()).item;
    assert.equal(draftItem.status, "draft");

    // 4. Edit draft via PUT and verify delete works
    const editRes = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/social/${draftItem.id}`, {
        method: "PUT",
        headers: authHeaders,
        body: JSON.stringify({ status: "queued", body: "Ready for Bluesky readers!" }),
      }),
      env,
      {},
    );
    assert.equal(editRes.status, 200);
    const edited = (await editRes.json()).item;
    assert.equal(edited.status, "queued");
    assert.equal(edited.body, "Ready for Bluesky readers!");

    const bskyPosts = [];
    globalThis.fetch = async (url, init = {}) => {
      const u = String(url);
      if (u.endsWith("/com.atproto.server.createSession")) {
        return new Response(JSON.stringify({ accessJwt: "jwt-1", did: "did:plc:clara", handle: "clara.bsky.social" }), { status: 200 });
      }
      if (u.endsWith("/com.atproto.repo.createRecord")) {
        bskyPosts.push(JSON.parse(init.body));
        return new Response(JSON.stringify({ uri: "at://did:plc:clara/app.bsky.feed.post/now1", cid: "cid-now" }), { status: 200 });
      }
      throw new Error(`Unexpected fetch URL: ${u}`);
    };

    // 5. Publish Now + Test Connection
    const pubNowRes = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/social/${edited.id}/publish-now`, {
        method: "POST",
        headers: authHeaders,
      }),
      env,
      {},
    );
    assert.equal(pubNowRes.status, 200);
    const pubNowData = await pubNowRes.json();
    assert.equal(pubNowData.item.status, "posted");
    assert.equal(pubNowData.item.remote_id, "at://did:plc:clara/app.bsky.feed.post/now1");

    const testConnOk = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social/test-connection", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ platform: "bluesky" }),
      }),
      env,
      {},
    );
    assert.equal(testConnOk.status, 200);
    assert.equal((await testConnOk.json()).account, "clara.bsky.social");

    const testConnMiss = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social/test-connection", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ platform: "x" }),
      }),
      env,
      {},
    );
    assert.equal((await testConnMiss.json()).ok, false);

    // 6. Reply Spoiler Guard + send_now Bluesky dispatch
    await db.prepare(
      `INSERT INTO social_replies (id, platform, cid, reason, author_handle, text, root_uri, root_cid, received_at, status, created_at, updated_at)
       VALUES ('at://did:plc:r/app.bsky.feed.post/1', 'bluesky', 'cid-r1', 'reply', 'reader.bsky.social', 'Who did it?', 'at://root', 'cid-root', '2026-06-01T10:00:00Z', 'new', '2026-06-01T10:00:00Z', '2026-06-01T10:00:00Z')`,
    ).run();

    const badReply = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/replies/${encodeURIComponent("at://did:plc:r/app.bsky.feed.post/1")}`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ action: "approve", reply_text: "It was Valen Thorn!", send_now: true }),
      }),
      env,
      {},
    );
    assert.equal(badReply.status, 400);

    const goodReply = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/replies/${encodeURIComponent("at://did:plc:r/app.bsky.feed.post/1")}`, {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ action: "approve", reply_text: "Read Chapter 1 at https://claravance.example to find out!", send_now: true }),
      }),
      env,
      {},
    );
    assert.equal(goodReply.status, 200);
    assert.equal((await goodReply.json()).item.status, "posted");
    assert.equal(bskyPosts.at(-1).record.reply.parent.uri, "at://did:plc:r/app.bsky.feed.post/1");
    assert.equal(bskyPosts.at(-1).record.facets.length, 1);

    // 7. Delete post + list Media Library
    const delRes = await worker.fetch(
      new Request(`https://claravance.example/api/dashboard/social/${batchJson.items[0].id}`, {
        method: "DELETE",
        headers: authHeaders,
      }),
      env,
      {},
    );
    assert.equal(delRes.status, 200);

    const mediaListRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/media", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(mediaListRes.status, 200);
    const mediaList = await mediaListRes.json();
    assert.ok(mediaList.items.some((m) => m.url === "/media/covers/clockwork.png"));

    // 8. Dashboard left sidebar + channel onboarding markup
    const dashHtmlRes = await worker.fetch(
      new Request("https://claravance.example/dashboard", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(dashHtmlRes.status, 200);
    const dashHtml = await dashHtmlRes.text();
    assert.match(dashHtml, /press-sidebar/);
    assert.match(dashHtml, /settings-shell/);
    assert.match(dashHtml, /data-settings-sub/);
    assert.match(dashHtml, /dash-help-card/);
    assert.match(dashHtml, /dash-tip/);
    assert.match(dashHtml, /https:\/\/plotlint\.com\/docs\/press-dashboard#automations/);
    assert.match(dashHtml, /data-auto-preset/);
    assert.match(jsBody, /https:\/\/bsky\.app\/settings\/app-passwords/);
    assert.match(jsBody, /https:\/\/resend\.com\/api-keys/);
    assert.match(jsBody, /renderChannelCardHtml/);

    // 9. Settings GET (source, encryptionActive, spoilerRulesCount, emailDefaults), POST clear[], email test-connection, and non-destructive post edit
    const stSaveRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          values: {
            x_api_key: "xk-1",
            x_api_secret: "xs-1",
            resend_api_key: "re_test_123",
            from_email: "clara@claravance.example",
            from_name: "Clara Vance",
            reply_to: "reply@claravance.example",
          },
        }),
      }),
      env,
      {},
    );
    assert.equal(stSaveRes.status, 200);

    const stGetRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(stGetRes.status, 200);
    const stData = await stGetRes.json();
    const bskyHandleRow = stData.keys.find((k) => k.key === "bluesky_handle");
    const xKeyRow = stData.keys.find((k) => k.key === "x_api_key");
    assert.equal(bskyHandleRow.source, "env");
    assert.equal(bskyHandleRow.configured, true);
    assert.equal(xKeyRow.source, "db");
    assert.equal(xKeyRow.configured, true);
    assert.equal(typeof stData.encryptionActive, "boolean");
    assert.ok(stData.spoilerRulesCount >= 1);
    assert.equal(stData.emailDefaults.reply_to, "reply@claravance.example");

    const stClearRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/settings", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ clear: ["x_api_key", "x_api_secret"] }),
      }),
      env,
      {},
    );
    assert.equal(stClearRes.status, 200);
    const stClearJson = await stClearRes.json();
    assert.deepEqual(stClearJson.cleared, ["x_api_key", "x_api_secret"]);

    const stAfterClear = await (
      await worker.fetch(new Request("https://claravance.example/api/dashboard/settings", { headers: authHeaders }), env, {})
    ).json();
    assert.equal(stAfterClear.keys.find((k) => k.key === "x_api_key").configured, false);

    // Mock Resend API and test POST /api/dashboard/email/test-connection
    globalThis.fetch = async (url) => {
      if (String(url) === "https://api.resend.com/emails") {
        return new Response(JSON.stringify({ id: "re_msg_test_1" }), { status: 200 });
      }
      throw new Error(`Unexpected fetch in email test: ${url}`);
    };
    const emailTestRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/email/test-connection", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ to: "reader@example.com", provider: "resend" }),
      }),
      env,
      {},
    );
    assert.equal(emailTestRes.status, 200);
    const emailTestJson = await emailTestRes.json();
    assert.equal(emailTestJson.ok, true);
    assert.equal(emailTestJson.provider, "resend");

    // Blog post update with empty body_md preserves existing body_html
    await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ id: "harbor-update", title: "Original Title", body_md: "Preserved body paragraph." }),
      }),
      env,
      {},
    );
    await worker.fetch(
      new Request("https://claravance.example/api/dashboard/posts", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({ id: "harbor-update", title: "Renamed Title", body_md: "" }),
      }),
      env,
      {},
    );
    const updatedPostRow = await db.prepare("SELECT title, body_html FROM posts WHERE id = 'harbor-update'").first();
    assert.equal(updatedPostRow.title, "Renamed Title");
    assert.match(updatedPostRow.body_html, /Preserved body paragraph/);

    // Chart.js vendored bundle & Overview analytics payload
    const chartJsRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/chart.js"),
      env,
      {},
    );
    assert.equal(chartJsRes.status, 200);
    assert.match(chartJsRes.headers.get("content-type") || "", /javascript/);
    const chartJsBody = await chartJsRes.text();
    assert.ok(chartJsBody.length > 50000);
    assert.match(chartJsBody, /Chart/);

    const ovRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/overview", { headers: authHeaders }),
      env,
      {},
    );
    assert.equal(ovRes.status, 200);
    const ovJson = await ovRes.json();
    assert.ok(ovJson.analytics, "overview response should include analytics");
    assert.ok(Array.isArray(ovJson.analytics.subscriberGrowth));
    assert.ok(Array.isArray(ovJson.analytics.subscriberTags));
    assert.ok(Array.isArray(ovJson.analytics.newsletterPerformance));
    assert.ok(Array.isArray(ovJson.analytics.socialByPlatform));
    assert.ok(Array.isArray(ovJson.analytics.topLinks));
    assert.ok(Array.isArray(ovJson.analytics.catalogWords));

    const chartDashRes = await worker.fetch(
      new Request("https://claravance.example/dashboard"),
      env,
      {},
    );
    assert.equal(chartDashRes.status, 200);
    const chartDashHtml = await chartDashRes.text();
    assert.match(chartDashHtml, /\/api\/dashboard\/chart\.js/);
    assert.match(chartDashHtml, /chart-ov-growth/);
    assert.match(chartDashHtml, /https:\/\/plotlint\.com\/docs\/markdown/);
    assert.match(chartDashHtml, /Syntax Cheat Sheet/);
    assert.doesNotMatch(chartDashHtml, /markdownguide\.org/);

    const studioBundleRes = await worker.fetch(
      new Request("https://claravance.example/api/dashboard/social-studio.js"),
      env,
      {},
    );
    assert.equal(studioBundleRes.status, 200);
    const studioBundleJs = await studioBundleRes.text();
    assert.match(studioBundleJs, /https:\/\/plotlint\.com\/docs\/channel-setup#bluesky/);
    assert.match(studioBundleJs, /https:\/\/plotlint\.com\/docs\/channel-setup#ses/);
    assert.doesNotMatch(studioBundleJs, /markdownguide\.org|docs\.x\.com|developers\.facebook\.com\/docs\/|resend\.com\/docs|docs\.aws\.amazon\.com/);

    assert.match(chartDashHtml, /\/api\/beta-feedback\.js/);
    const betaJsRes = await worker.fetch(
      new Request("https://claravance.example/api/beta-feedback.js"),
      env,
      {},
    );
    assert.equal(betaJsRes.status, 200);
    assert.match(betaJsRes.headers.get("content-type") || "", /javascript/);
    const betaJsBody = await betaJsRes.text();
    assert.match(betaJsBody, /PlotLintBetaBar/);
  } finally {
    globalThis.fetch = originalFetch;
    db.close();
  }
});
