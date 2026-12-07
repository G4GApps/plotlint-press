import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {
  escapeHtml,
  parseFrontmatter,
  renderMarkdown,
  estimateReadTime,
} from "../src/lib/markdown.mjs";
import {
  sha256Hex,
  encryptValue,
  decryptValue,
  hmacSign,
  hmacVerify,
  oauth1Header,
  awsSigV4Headers,
} from "../src/lib/crypto.mjs";
import {
  PLATFORM_LIMITS,
  resolveTokens,
  findUnknownTokens,
  findSpoilerHits,
} from "../src/lib/tokens.mjs";
import { validateAuthorBundle, importAuthorBundle } from "../src/lib/bundle.mjs";
import { checkSite } from "../src/lib/checker.mjs";
import { sqlLiteral, buildSyncPlan, applySyncToD1 } from "../src/lib/sync.mjs";
import { D1Memory } from "../src/lib/d1-memory.mjs";

function makeTempDir(prefix = "plotlint-press-test-") {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function makeSyntheticBundle() {
  return {
    schema_version: "author-bundle/v1",
    exported_at: "2026-05-01T10:00:00Z",
    author: {
      name: "Nadia Thorne",
      slug: "nadia-thorne",
      tagline: "Clockwork mysteries & maritime noir.",
      bio: "Author of the Brass Harbor series.",
      website: "https://nadiathorne.example",
    },
    series: [
      {
        slug: "brass-harbor",
        title: "Brass Harbor Mysteries",
        genre_pack: "cozy-mystery",
        blurb: "Lantern-lit puzzles along a foggy tidewater port.",
      },
    ],
    books: [
      {
        book_id: "brass-harbor-1",
        series_slug: "brass-harbor",
        number: 1,
        title: "The Copper Compass",
        subtitle: "Book One",
        status: "published",
        blurb: "A cartographer vanishes before the harbor regatta.",
        cover_path: "assets/copper-compass.png",
        word_count: 68000,
        scene_count: 42,
        chapter_count: 18,
        store_links: {
          primary: "https://books.example/copper-compass",
          direct: "https://nadiathorne.example/books/brass-harbor-1",
        },
        artifacts: {
          epub_path: "artifacts/copper-compass.epub",
          txt_path: null,
          print_pdf_path: null,
        },
        spoiler_guard: {
          antagonist_name: "Harbor Master Quinn",
          forbidden_terms: ["sunken ledger"],
        },
      },
      {
        book_id: "brass-harbor-2",
        series_slug: "brass-harbor",
        number: 2,
        title: "Signal at Low Tide",
        subtitle: "Book Two",
        status: "drafting",
        blurb: "A lighthouse beam flashes an impossible cipher.",
        cover_path: null,
        word_count: 41000,
        scene_count: 25,
        chapter_count: 11,
        store_links: {},
        spoiler_guard: {
          antagonist_name: "Dr. Alistair Fenwick",
          forbidden_terms: ["hollow buoy", "false beacon code"],
        },
      },
    ],
    blog_posts: [
      {
        slug: "welcome-to-brass-harbor",
        title: "Welcome to Brass Harbor",
        book_id: "brass-harbor-1",
        date: "2026-05-01",
        body_markdown:
          "# Setting Sail\n\nPick up [The Copper Compass]({{book:brass-harbor-1}}) or visit {{siteUrl}}.",
      },
    ],
  };
}

test("worker-safe modules have zero node:* imports", () => {
  for (const file of ["markdown.mjs", "crypto.mjs", "tokens.mjs"]) {
    const src = fs.readFileSync(path.resolve("src/lib", file), "utf8");
    assert.equal(/\bfrom\s+["']node:/.test(src), false, `${file} must not import node:*`);
    assert.equal(/\bimport\s+["']node:/.test(src), false, `${file} must not import node:*`);
  }
});

test("markdown: YAML & JSON frontmatter including social riders and multiline body", () => {
  const yamlDoc = `---
title: "Harbor Dispatch #1"
featured: true
priority: 12
tags: [mystery, harbor, "cozy noir"]
categories:
  - craft
  - updates
meta:
  author: Nadia Thorne
  draft: false
social:
  - platform: bluesky
    post_at: 2026-06-01T14:00:00Z
    body: |
      New chapter notes are live!
      Read more at {{siteUrl}}
  - platform: x
    post_at: "2026-06-01T15:30:00Z"
    link_url: "{{book:brass-harbor-1}}"
    body: |
      Grab Book 1 today.
---
# Hello Harbor

This is *italic* and **bold** with \`inline <code/>\`.
`;

  const parsed = parseFrontmatter(yamlDoc);
  assert.equal(parsed.hasFrontmatter, true);
  assert.equal(parsed.data.title, "Harbor Dispatch #1");
  assert.equal(parsed.data.featured, true);
  assert.equal(parsed.data.priority, 12);
  assert.deepEqual(parsed.data.tags, ["mystery", "harbor", "cozy noir"]);
  assert.deepEqual(parsed.data.categories, ["craft", "updates"]);
  assert.deepEqual(parsed.data.meta, { author: "Nadia Thorne", draft: false });
  assert.equal(parsed.data.social.length, 2);
  assert.equal(parsed.data.social[0].platform, "bluesky");
  assert.equal(parsed.data.social[0].post_at, "2026-06-01T14:00:00Z");
  assert.equal(
    parsed.data.social[0].body,
    "New chapter notes are live!\nRead more at {{siteUrl}}"
  );
  assert.equal(parsed.data.social[1].platform, "x");
  assert.equal(parsed.data.social[1].link_url, "{{book:brass-harbor-1}}");
  assert.match(parsed.body, /^# Hello Harbor/);

  const jsonDoc = `{
  "title": "JSON Frontmatter Post",
  "publish_at": "2026-06-02T12:00:00Z",
  "featured": false
}
Body paragraph here.`;
  const jsonParsed = parseFrontmatter(jsonDoc);
  assert.equal(jsonParsed.hasFrontmatter, true);
  assert.equal(jsonParsed.data.title, "JSON Frontmatter Post");
  assert.equal(jsonParsed.data.featured, false);
  assert.equal(jsonParsed.body, "Body paragraph here.");

  const noFm = parseFrontmatter("Just a plain markdown paragraph.");
  assert.equal(noFm.hasFrontmatter, false);
  assert.deepEqual(noFm.data, {});
});

test("markdown: GFM HTML rendering, XSS/javascript: blocking, and read time", () => {
  assert.equal(escapeHtml(`<script>"x"&'y'</script>`), "&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;");

  const md = [
    "# Heading 1",
    "### Heading 3",
    "",
    "Paragraph with *em*, **strong**, `a < b && *raw*`, [safe](https://example.com?a=1&b=2), [mail](mailto:hi@example.com), and [xss](javascript:alert(1)).",
    "",
    "<script>alert('xss')</script>",
    "",
    "> Quoted thought",
    "",
    "- First bullet",
    "- Second bullet",
    "",
    "1. Step one",
    "2. Step two",
    "",
    "---",
    "",
    "```js",
    "const x = a < b ? 1 : 2;",
    "```",
  ].join("\n");

  const html = renderMarkdown(md);
  assert.match(html, /<h1>Heading 1<\/h1>/);
  assert.match(html, /<h3>Heading 3<\/h3>/);
  assert.match(html, /<em>em<\/em>/);
  assert.match(html, /<strong>strong<\/strong>/);
  assert.match(html, /<code>a &lt; b &amp;&amp; \*raw\*<\/code>/);
  assert.match(html, /<a href="https:\/\/example\.com\?a=1&amp;b=2">safe<\/a>/);
  assert.match(html, /<a href="mailto:hi@example\.com">mail<\/a>/);
  assert.equal(html.includes("javascript:"), false);
  assert.equal(html.includes("<script>"), false);
  assert.match(html, /&lt;script&gt;alert\(&#39;xss&#39;\)&lt;\/script&gt;/);
  assert.match(html, /<blockquote><p>Quoted thought<\/p><\/blockquote>/);
  assert.match(html, /<ul><li>First bullet<\/li><li>Second bullet<\/li><\/ul>/);
  assert.match(html, /<ol><li>Step one<\/li><li>Step two<\/li><\/ol>/);
  assert.match(html, /<hr>/);
  assert.match(html, /<pre><code class="language-js">const x = a &lt; b \? 1 : 2;<\/code><\/pre>/);

  assert.equal(estimateReadTime("one two three"), "1 min read");
  const fiveHundredWords = Array.from({ length: 500 }, (_, i) => `word${i}`).join(" ");
  assert.equal(estimateReadTime(fiveHundredWords), "3 min read");
});

test("crypto: SHA-256, AES-GCM round-trip, HMAC sign/verify, OAuth 1.0a, and AWS SigV4", async () => {
  const digest = await sha256Hex("hello");
  assert.equal(digest, "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824");

  const secret = "top-secret-passphrase-for-testing";
  const encrypted = await encryptValue(secret, "ses-api-key-12345");
  assert.match(encrypted, /^[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$/);
  assert.equal(await decryptValue(secret, encrypted), "ses-api-key-12345");
  assert.equal(await decryptValue("wrong-secret", encrypted), null);
  assert.equal(await decryptValue(secret, encrypted.slice(0, -2) + "AA"), null);

  const token = await hmacSign(secret, JSON.stringify({ user: "admin", exp: 9999999999 }));
  assert.match(token, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
  const verified = await hmacVerify(secret, token);
  assert.deepEqual(JSON.parse(verified), { user: "admin", exp: 9999999999 });
  const [p, s] = token.split(".");
  const tampered = `${p}.${s[0] === "A" ? "B" : "A"}${s.slice(1)}`;
  assert.equal(await hmacVerify(secret, tampered), null);
  assert.equal(await hmacVerify("other-secret", token), null);

  const oauthHdr = await oauth1Header({
    method: "POST",
    url: "https://api.twitter.com/2/tweets?expansions=attachments",
    consumerKey: "ck_123",
    consumerSecret: "cs_456",
    token: "tk_789",
    tokenSecret: "ts_abc",
  });
  assert.ok(oauthHdr.startsWith("OAuth "));
  assert.match(oauthHdr, /oauth_consumer_key="ck_123"/);
  assert.match(oauthHdr, /oauth_signature_method="HMAC-SHA1"/);
  assert.match(oauthHdr, /oauth_token="tk_789"/);
  assert.match(oauthHdr, /oauth_version="1\.0"/);
  assert.match(oauthHdr, /oauth_signature="[^"]+"/);

  const sigV4 = await awsSigV4Headers({
    method: "POST",
    url: "https://email.us-east-1.amazonaws.com/",
    region: "us-east-1",
    service: "ses",
    accessKeyId: "AKIAEXAMPLE123456",
    secretAccessKey: "secretExampleKey",
    body: "Action=SendRawEmail&Version=2010-12-01",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  assert.match(sigV4["x-amz-date"], /^\d{8}T\d{6}Z$/);
  assert.equal(sigV4["x-amz-content-sha256"].length, 64);
  assert.equal(sigV4["host"], "email.us-east-1.amazonaws.com");
  assert.match(
    sigV4.Authorization,
    /^AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE123456\/\d{8}\/us-east-1\/ses\/aws4_request, SignedHeaders=.*host.*x-amz-content-sha256.*x-amz-date.*, Signature=[0-9a-f]{64}$/
  );
});

test("bundle: importAuthorBundle ingests valid fixture, copies assets, and rejects invalid bundle", async (t) => {
  const tmp = makeTempDir();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const bundleDir = path.join(tmp, "bundle");
  const siteDir = path.join(tmp, "site");
  fs.mkdirSync(path.join(bundleDir, "assets"), { recursive: true });
  fs.mkdirSync(path.join(bundleDir, "artifacts"), { recursive: true });
  fs.writeFileSync(path.join(bundleDir, "assets", "copper-compass.png"), "PNGDATA");
  fs.writeFileSync(path.join(bundleDir, "artifacts", "copper-compass.epub"), "EPUBDATA");

  const bundle = makeSyntheticBundle();
  fs.writeFileSync(path.join(bundleDir, "bundle.json"), JSON.stringify(bundle, null, 2));

  const res = await importAuthorBundle(bundleDir, siteDir);
  assert.equal(res.ok, true);
  assert.equal(res.seriesCount, 1);
  assert.equal(res.bookCount, 2);
  assert.equal(res.postCount, 1);
  assert.equal(res.spoilerRuleCount, 2);

  // Sample excerpt extraction from .txt respects scene breaks & spoiler guard
  const { extractSampleExcerptFromTxt } = await import("../src/lib/bundle.mjs");
  const sampleExtract = extractSampleExcerptFromTxt(
    "CHAPTER ONE\nThe Harbor\n\nFog drifted over the pier.\n\nSecret line with Dr. Alistair Fenwick here.\n\n* * *\n\nScene two text.",
    { antagonist_name: "Dr. Alistair Fenwick" },
    "drafting",
  );
  assert.equal(sampleExtract.sample_title, "Chapter One · The Harbor");
  assert.deepEqual(sampleExtract.sample_excerpt, ["Fog drifted over the pier."]);

  const catalog = JSON.parse(fs.readFileSync(path.join(siteDir, "content/catalog.json"), "utf8"));
  assert.equal(catalog.books[0].series_title, "Brass Harbor Mysteries");
  assert.equal(catalog.books[0].cover_path, "/assets/brass-harbor-1/copper-compass.png");
  assert.equal(catalog.books[0].artifacts.epub_path, "/assets/brass-harbor-1/copper-compass.epub");
  assert.ok(fs.existsSync(path.join(siteDir, "public/assets/brass-harbor-1/copper-compass.png")));

  const spoilerRules = JSON.parse(
    fs.readFileSync(path.join(siteDir, "content/spoiler-rules.json"), "utf8")
  );
  assert.equal(spoilerRules.length, 2);
  assert.equal(spoilerRules[1].status, "drafting");
  assert.equal(spoilerRules[1].antagonist_name, "Dr. Alistair Fenwick");

  const postPath = path.join(siteDir, "content/posts/welcome-to-brass-harbor.md");
  assert.ok(fs.existsSync(postPath));
  const postFm = parseFrontmatter(fs.readFileSync(postPath, "utf8"));
  assert.equal(postFm.hasFrontmatter, true);
  assert.equal(postFm.data.title, "Welcome to Brass Harbor");
  assert.equal(postFm.data.publish_at, "2026-05-01T12:00:00Z");

  // Reject invalid bundle
  const badCheck = validateAuthorBundle({ schema_version: "wrong", books: [] });
  assert.equal(badCheck.ok, false);
  assert.ok(badCheck.errors.length >= 3);

  const badBundlePath = path.join(tmp, "bad-bundle.json");
  fs.writeFileSync(badBundlePath, JSON.stringify({ schema_version: "author-bundle/v1", books: "nope" }));
  await assert.rejects(() => importAuthorBundle(badBundlePath, siteDir), /Invalid author bundle/);
});

test("checker & tokens: passes clean content and catches limits, bad ISO, unknown token, and spoiler hit", async (t) => {
  const tmp = makeTempDir();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const bundleDir = path.join(tmp, "bundle");
  const siteDir = path.join(tmp, "site");
  fs.mkdirSync(bundleDir, { recursive: true });
  fs.writeFileSync(path.join(bundleDir, "bundle.json"), JSON.stringify(makeSyntheticBundle()));
  await importAuthorBundle(bundleDir, siteDir);

  // Add valid automation steps
  fs.mkdirSync(path.join(siteDir, "content/automations"), { recursive: true });
  fs.writeFileSync(
    path.join(siteDir, "content/automations/welcome-01.md"),
    `---
automation: "welcome-series"
automation_name: "Welcome Series"
trigger_tag: "reader-magnet"
step_order: 1
delay_days: 0
subject: "Welcome to {{siteUrl}}"
preheader: "Your prequel awaits"
status: "active"
---
Enjoy [The Copper Compass]({{book:brass-harbor-1}}).
`
  );

  // Add clean newsletter & promo
  fs.writeFileSync(
    path.join(siteDir, "content/newsletters/may-dispatch.md"),
    `---
subject: "May Harbor Dispatch"
preheader: "Notes from the desk"
send_at: "2026-05-15T14:00:00Z"
social:
  - platform: bluesky
    post_at: "2026-05-15T14:05:00Z"
    body: |
      Read the May dispatch at {{siteUrl}} and check out {{book:brass-harbor-1}}!
---
Hello readers! Notice that Harbor Master Quinn is mentioned safely because Book 1 is published.
`
  );

  fs.writeFileSync(
    path.join(siteDir, "content/promos/launch-promo.md"),
    `---
title: "Book 1 Promo"
social:
  - platform: x
    post_at: "2026-05-20T16:00:00Z"
    body: "Set sail with {{book:brass-harbor-1}}"
---
`
  );

  const cleanResult = checkSite(siteDir);
  assert.equal(cleanResult.ok, true, JSON.stringify(cleanResult.errors));
  assert.ok(cleanResult.filesChecked >= 5);

  // Verify token helpers directly
  const catalog = JSON.parse(fs.readFileSync(path.join(siteDir, "content/catalog.json"), "utf8"));
  assert.equal(
    resolveTokens("{{siteUrl}} -> {{book:brass-harbor-1}} & {{book:brass-harbor-2}}", catalog, "https://nadiathorne.example/"),
    "https://nadiathorne.example -> https://books.example/copper-compass & https://nadiathorne.example/books/brass-harbor-2"
  );
  assert.deepEqual(findUnknownTokens("{{siteUrl}} {{book:missing}} {{mysteryToken}}", catalog), [
    "book:missing",
    "mysteryToken",
  ]);
  assert.equal(PLATFORM_LIMITS.x, 280);
  assert.equal(PLATFORM_LIMITS.threads, 500);

  // Now introduce violations
  const tooLongX = "A".repeat(281);
  const tooLongThreads = "B".repeat(501);
  fs.writeFileSync(
    path.join(siteDir, "content/promos/bad-promo.md"),
    `---
title: "Broken Promo"
social:
  - platform: x
    post_at: "2026-05-20 16:00:00"
    body: "${tooLongX}"
  - platform: threads
    post_at: "2026-05-20T16:00:00Z"
    body: "${tooLongThreads} {{unknownVar}}"
  - platform: bluesky
    post_at: "2026-05-20T16:00:00Z"
    body: "Wait until Dr. Alistair Fenwick reveals the hollow buoy!"
---
`
  );

  const badResult = checkSite(siteDir);
  assert.equal(badResult.ok, false);
  const codes = new Set(badResult.errors.map((e) => e.code));
  assert.ok(codes.has("INVALID_TIMESTAMP"));
  assert.ok(codes.has("PLATFORM_LIMIT_EXCEEDED"));
  assert.ok(codes.has("UNKNOWN_TOKEN"));
  assert.ok(codes.has("SPOILER_WALL_HIT"));

  // Automation checker catches duplicate step_order, invalid delay_days, invalid status, and spoilers
  fs.writeFileSync(
    path.join(siteDir, "content/automations/bad-auto-1.md"),
    `---
automation: "welcome-series"
step_order: 1
delay_days: -1
subject: "Spoiler leak: Dr. Alistair Fenwick"
status: "bogus"
---
Body with {{unknownToken}}.
`
  );
  const badAutoResult = checkSite(siteDir);
  assert.equal(badAutoResult.ok, false);
  assert.ok(badAutoResult.errors.some((e) => e.code === "DUPLICATE_STEP_ORDER"));
  assert.ok(badAutoResult.errors.some((e) => e.code === "INVALID_FIELD" && e.message.includes("delay_days")));
  assert.ok(badAutoResult.errors.some((e) => e.code === "INVALID_FIELD" && e.message.includes("status")));
  assert.ok(badAutoResult.errors.some((e) => e.code === "SPOILER_WALL_HIT"));
  assert.ok(
    badResult.errors.some((e) => e.code === "PLATFORM_LIMIT_EXCEEDED" && e.message.includes("(x)"))
  );
  assert.ok(
    badResult.errors.some((e) => e.code === "PLATFORM_LIMIT_EXCEEDED" && e.message.includes("(threads)"))
  );

  // Ensure findSpoilerHits ignores published unless explicitly guarded
  assert.equal(
    findSpoilerHits("Harbor Master Quinn", [{ book_id: "b1", status: "published", antagonist_name: "Harbor Master Quinn" }]).length,
    0
  );
  assert.equal(
    findSpoilerHits("Harbor Master Quinn", [
      { book_id: "b1", status: "published", always_guard: true, antagonist_name: "Harbor Master Quinn" },
    ]).length,
    1
  );
});

test("sync & d1-memory: idempotent sync into D1Memory and preserves already-posted social rows", async (t) => {
  const tmp = makeTempDir();
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const bundleDir = path.join(tmp, "bundle");
  const siteDir = path.join(tmp, "site");
  fs.mkdirSync(bundleDir, { recursive: true });
  fs.writeFileSync(path.join(bundleDir, "bundle.json"), JSON.stringify(makeSyntheticBundle()));
  await importAuthorBundle(bundleDir, siteDir);

  fs.writeFileSync(
    path.join(siteDir, "content/newsletters/dispatch-1.md"),
    `---
subject: "Dispatch One"
preheader: "Opening note"
send_at: "2026-06-01T14:00:00Z"
social:
  - platform: bluesky
    post_at: "2026-06-01T14:05:00Z"
    body: |
      Read Dispatch One at {{siteUrl}}
      Get Book 1: {{book:brass-harbor-1}}
---
Welcome to **Dispatch One**!
`
  );

  fs.writeFileSync(
    path.join(siteDir, "content/promos/launch.md"),
    `---
title: "Launch Week"
social:
  - platform: x
    post_at: "2026-06-02T12:00:00Z"
    body: "Copper Compass: {{book:brass-harbor-1}}"
---
`
  );

  fs.mkdirSync(path.join(siteDir, "content/automations"), { recursive: true });
  fs.writeFileSync(
    path.join(siteDir, "content/automations/welcome-01.md"),
    `---
automation: "welcome-series"
automation_name: "Welcome Series"
trigger_tag: "reader-magnet"
step_order: 1
delay_days: 0
subject: "Welcome to Brass Harbor"
preheader: "Your bonus story"
status: "active"
---
Here is your link to [The Copper Compass]({{book:brass-harbor-1}}).
`
  );

  assert.equal(sqlLiteral(null), "NULL");
  assert.equal(sqlLiteral(42), "42");
  assert.equal(sqlLiteral("O'Reilly"), "'O''Reilly'");

  const plan = await buildSyncPlan(siteDir, "2026-05-01T10:00:00Z");
  assert.equal(plan.books.length, 2);
  assert.equal(plan.posts.length, 1);
  assert.equal(plan.newsletters.length, 1);
  assert.equal(plan.socialPosts.length, 2);
  assert.equal(plan.automations.length, 1);
  assert.equal(plan.automationSteps.length, 1);
  assert.equal(plan.links.length, 2);
  assert.equal(plan.settings.length, 1);
  assert.equal(plan.settings[0].key, "press_config");
  assert.equal(JSON.parse(plan.settings[0].value).author.name, "Nadia Thorne");
  assert.match(plan.sql, /INSERT INTO settings .*'press_config'/);
  assert.match(plan.sql, /INSERT INTO links /);
  assert.match(plan.sql, /INSERT INTO automations /);
  assert.match(plan.sql, /INSERT INTO automation_steps /);
  assert.match(plan.sql, /ON CONFLICT\(id\) DO UPDATE SET/);
  assert.match(plan.sql, /WHERE social_posts\.status NOT IN \('posted','sent','dismissed'\)/);

  const db = new D1Memory();
  t.after(() => db.close());

  const firstApply = await applySyncToD1(siteDir, db, "2026-05-01T10:00:00Z");
  assert.deepEqual(firstApply, {
    books: 2,
    posts: 1,
    newsletters: 1,
    socialPosts: 2,
    automations: 1,
    automationSteps: 1,
    links: 2,
    settings: 1,
  });

  // Verify auto-tracked links and preserved clicks on re-sync
  const linkRow = await db.prepare("SELECT * FROM links WHERE id = ?").bind("brass-harbor-1-primary").first();
  assert.equal(linkRow.target_url, "https://books.example/copper-compass");
  assert.equal(linkRow.book_id, "brass-harbor-1");
  await db.prepare("UPDATE links SET clicks = 7 WHERE id = ?").bind("brass-harbor-1-primary").run();

  // Verify press_config was synced into D1 settings table
  const syncedCfgRow = await db.prepare("SELECT key, value, hint FROM settings WHERE key = 'press_config'").first();
  assert.ok(syncedCfgRow);
  assert.equal(syncedCfgRow.hint, "press.config.json");
  const syncedCfg = JSON.parse(syncedCfgRow.value);
  assert.equal(syncedCfg.schema_version, 1);
  assert.equal(syncedCfg.author.name, "Nadia Thorne");

  // Verify D1Memory row prototype normalization & counts
  const bookCount = await db.prepare("SELECT COUNT(*) AS cnt FROM books_catalog").first("cnt");
  const postCount = await db.prepare("SELECT COUNT(*) AS cnt FROM posts").first("cnt");
  const nlCount = await db.prepare("SELECT COUNT(*) AS cnt FROM newsletters").first("cnt");
  const socialCount = await db.prepare("SELECT COUNT(*) AS cnt FROM social_posts").first("cnt");
  assert.equal(bookCount, 2);
  assert.equal(postCount, 1);
  assert.equal(nlCount, 1);
  assert.equal(socialCount, 2);

  const firstPost = await db.prepare("SELECT * FROM posts WHERE id = ?").bind("welcome-to-brass-harbor").first();
  assert.equal(Object.getPrototypeOf(firstPost), Object.prototype);
  assert.match(firstPost.body_html, /https:\/\/books\.example\/copper-compass/);

  // Mark one social_post as 'posted' and edit its body to simulate live dispatch
  const xRow = await db.prepare("SELECT id, body FROM social_posts WHERE platform = ?").bind("x").first();
  await db
    .prepare("UPDATE social_posts SET status = 'posted', remote_id = 'tw_999', body = 'ALREADY POSTED COPY' WHERE id = ?")
    .bind(xRow.id)
    .run();

  // Edit the markdown source for both riders and re-sync
  fs.writeFileSync(
    path.join(siteDir, "content/promos/launch.md"),
    `---
title: "Launch Week"
social:
  - platform: x
    post_at: "2026-06-02T12:00:00Z"
    body: "EDITED X COPY THAT MUST NOT OVERWRITE POSTED"
---
`
  );
  fs.writeFileSync(
    path.join(siteDir, "content/newsletters/dispatch-1.md"),
    `---
subject: "Dispatch One Updated"
preheader: "Opening note"
send_at: "2026-06-01T14:00:00Z"
social:
  - platform: bluesky
    post_at: "2026-06-01T14:05:00Z"
    body: "UPDATED BLUESKY COPY"
---
Welcome to **Dispatch One**!
`
  );

  await applySyncToD1(siteDir, db, "2026-05-02T10:00:00Z");

  // Counts stay idempotent and link clicks preserved
  assert.equal(await db.prepare("SELECT COUNT(*) AS cnt FROM social_posts").first("cnt"), 2);
  assert.equal(await db.prepare("SELECT COUNT(*) AS cnt FROM newsletters").first("cnt"), 1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS cnt FROM automations").first("cnt"), 1);
  assert.equal(await db.prepare("SELECT COUNT(*) AS cnt FROM automation_steps").first("cnt"), 1);
  assert.equal(await db.prepare("SELECT clicks FROM links WHERE id = 'brass-harbor-1-primary'").first("clicks"), 7);

  // Already-posted row was NOT overwritten
  const xAfter = await db.prepare("SELECT status, body, remote_id FROM social_posts WHERE id = ?").bind(xRow.id).first();
  assert.equal(xAfter.status, "posted");
  assert.equal(xAfter.body, "ALREADY POSTED COPY");
  assert.equal(xAfter.remote_id, "tw_999");

  // Still-queued row WAS updated
  const bskyAfter = await db.prepare("SELECT status, body FROM social_posts WHERE platform = 'bluesky'").first();
  assert.equal(bskyAfter.status, "queued");
  assert.equal(bskyAfter.body, "UPDATED BLUESKY COPY");

  // Test D1Memory exec & batch directly
  const execRes = await db.exec("INSERT INTO settings (key, value, updated_at) VALUES ('k1', 'v1', '2026-05-01T00:00:00Z');");
  assert.equal(execRes.count, 1);
  const allRes = await db.prepare("SELECT key, value FROM settings ORDER BY key ASC").all();
  assert.equal(allRes.success, true);
  assert.equal(allRes.results.length, 2);
  assert.deepEqual(
    allRes.results.find((r) => r.key === "k1"),
    { key: "k1", value: "v1" }
  );
  assert.ok(allRes.results.some((r) => r.key === "press_config"));
});

test("schemas: canonical https://plotlint.com $id and press-config theme/author_photo/reader_magnet/managed_email fields", () => {
  const bundleSchema = JSON.parse(fs.readFileSync(path.resolve("schemas/author-bundle.v1.schema.json"), "utf8"));
  const pressSchema = JSON.parse(fs.readFileSync(path.resolve("schemas/press-config.v1.schema.json"), "utf8"));
  assert.equal(bundleSchema.$id, "https://plotlint.com/schemas/author-bundle.v1.schema.json");
  assert.equal(pressSchema.$id, "https://plotlint.com/schemas/press-config.v1.schema.json");
  assert.deepEqual(pressSchema.properties.theme.enum, ["editorial-paper", "coastal-slate", "midnight-ink"]);
  assert.deepEqual(pressSchema.properties.author_photo.type, ["string", "null"]);
  assert.equal(pressSchema.properties.$schema.type, "string");
  assert.equal(pressSchema.properties.reader_magnet.type, "object");
  assert.ok(pressSchema.properties.reader_magnet.properties.asset_path);
  assert.ok(pressSchema.properties.managed_email);
});
