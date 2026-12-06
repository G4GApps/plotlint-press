import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PassThrough, Readable } from "node:stream";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

import { runCli, createPreviewServer, uploadMedia } from "../src/cli/index.mjs";
import { runSetupWizard } from "../src/cli/setup.mjs";

const SIBLING_PLOTLINT_BIN = path.resolve(import.meta.dirname, "../../plotlint/.venv/bin/plotlint");
const SIBLING_BRASS_LANTERN_WS = path.resolve(
  import.meta.dirname,
  "../../plotlint/tests/fixtures/brass-lantern"
);
const PRESS_BIN = path.resolve(import.meta.dirname, "../bin/plotlint-press.mjs");

function prepareTestBundle(bundleDir) {
  const plotlintBin = process.env.PLOTLINT_BIN || SIBLING_PLOTLINT_BIN;
  const workspaceDir = process.env.PLOTLINT_WORKSPACE || SIBLING_BRASS_LANTERN_WS;
  if (fs.existsSync(plotlintBin) && fs.existsSync(workspaceDir)) {
    execFileSync(plotlintBin, ["export-bundle", workspaceDir, "--out", bundleDir], {
      stdio: "pipe",
    });
    return;
  }

  fs.mkdirSync(bundleDir, { recursive: true });
  const fallbackBundle = {
    schema_version: "author-bundle/v1",
    exported_at: "2026-12-06T00:00:00Z",
    author: {
      name: "Clara Vance",
      slug: "clara-vance",
      tagline: "Coastal mysteries from Alder Bay.",
      bio: "Author of the Alder Bay Mysteries.",
      website: "https://claravance.example",
    },
    series: [
      {
        slug: "alder-bay-mysteries",
        title: "Alder Bay Mysteries",
        genre_pack: "cozy-mystery",
        blurb: "Coastal whodunits along a foggy northern harbor.",
      },
    ],
    books: [
      {
        book_id: "01-the-brass-lantern",
        series_slug: "alder-bay-mysteries",
        number: 1,
        title: "The Brass Lantern",
        subtitle: "An Alder Bay Mystery",
        status: "published",
        blurb: "A harbor watchman disappears before the winter gale.",
        cover_path: null,
        word_count: 64000,
        scene_count: 36,
        chapter_count: 16,
        store_links: {
          direct: "https://claravance.example/books/01-the-brass-lantern",
        },
        artifacts: {
          epub_path: null,
          txt_path: null,
          print_pdf_path: null,
        },
        spoiler_guard: {
          antagonist_name: "Harbor Agent Mercer",
          forbidden_terms: ["altered diesel ledger"],
        },
      },
    ],
    blog_posts: [],
  };
  fs.writeFileSync(path.join(bundleDir, "bundle.json"), JSON.stringify(fallbackBundle, null, 2));
}

test("end-to-end Part 1 -> Part 2 bundle export, import, check, sync, and live HTTP preview", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "plotlint-e2e-"));
  const bundleDir = path.join(tmpRoot, "bundle");
  const siteDir = path.join(tmpRoot, "site");

  try {
    // 1. Export real author-bundle/v1 from sibling Part 1 PlotLint when available,
    // or use a self-contained fallback fixture on standalone CI runners.
    prepareTestBundle(bundleDir);
    assert.equal(fs.existsSync(path.join(bundleDir, "bundle.json")), true);

    // 2. Initialize PlotLint Press site and import the bundle
    assert.equal(await runCli(["init", siteDir, "--author", "Clara Vance", "--site-url", "https://claravance.example"]), 0);

    // Verify canonical schema/theme in press.config.json
    const initCfg = JSON.parse(fs.readFileSync(path.join(siteDir, "press.config.json"), "utf8"));
    assert.equal(initCfg.$schema, "https://plotlint.com/schemas/press-config.v1.schema.json");
    assert.equal(initCfg.theme, "editorial-paper");

    // Verify standalone Worker runtime + package.json + GitHub deploy workflow were generated
    for (const rel of [
      "src/worker.js",
      "src/worker/public-routes.mjs",
      "src/worker/dashboard-routes.mjs",
      "src/worker/platforms.mjs",
      "src/worker/scheduler.mjs",
      "src/worker/templates.mjs",
      "src/lib/markdown.mjs",
      "src/lib/crypto.mjs",
      "src/lib/tokens.mjs",
      "package.json",
      ".github/workflows/deploy.yml",
    ]) {
      assert.equal(fs.existsSync(path.join(siteDir, rel)), true, `Expected ${rel} in initialized site`);
    }

    execFileSync(process.execPath, ["--check", path.join(siteDir, "src", "worker.js")], { stdio: "pipe" });
    const copiedWorker = await import(pathToFileURL(path.join(siteDir, "src", "worker.js")).href);
    assert.equal(typeof copiedWorker.default?.fetch, "function");

    const sitePkg = JSON.parse(fs.readFileSync(path.join(siteDir, "package.json"), "utf8"));
    assert.equal(sitePkg.scripts.dev, "npx wrangler dev");
    assert.equal(sitePkg.scripts.deploy, "npx wrangler deploy");
    assert.match(sitePkg.scripts["db:init"], /npx wrangler d1 execute clara-vance-press-db --remote --file=\.\/db\/schema\.sql/);
    assert.match(sitePkg.scripts["db:sync"], /npx wrangler d1 execute clara-vance-press-db --remote --file=\.\/db\/sync\.sql/);
    assert.equal(sitePkg.scripts.check, "npx plotlint-press check");
    assert.equal(sitePkg.scripts.sync, "npx plotlint-press sync");

    const deployYml = fs.readFileSync(path.join(siteDir, ".github", "workflows", "deploy.yml"), "utf8");
    assert.match(deployYml, /CLOUDFLARE_API_TOKEN/);
    assert.match(deployYml, /CLOUDFLARE_ACCOUNT_ID/);
    assert.match(deployYml, /plotlint-press check/);
    assert.match(deployYml, /plotlint-press sync/);
    assert.match(deployYml, /wrangler d1 execute clara-vance-press-db --remote --file=\.\/db\/sync\.sql/);
    assert.match(deployYml, /wrangler deploy/);

    assert.equal(await runCli(["import", bundleDir, "--site-dir", siteDir]), 0);

    // Add a clean launch announcement post and valid promo rider
    fs.writeFileSync(
      path.join(siteDir, "content", "posts", "launch-note.md"),
      [
        "---",
        'title: "Welcome to Alder Bay"',
        'publish_at: "2026-01-10T15:00:00Z"',
        'status: "published"',
        "featured: true",
        "---",
        "",
        "Harbor lights guide readers into *The Brass Lantern*. Order at {{book:01-the-brass-lantern}}.",
        "",
      ].join("\n"),
      "utf8"
    );

    // 3. Validate site content and compile deterministic D1 sync SQL
    assert.equal(await runCli(["check", "--site-dir", siteDir]), 0);
    assert.equal(await runCli(["sync", "--site-dir", siteDir]), 0);
    assert.equal(fs.existsSync(path.join(siteDir, "db", "sync.sql")), true);

    // Verify executable bin works cleanly on subprocess check
    const stdout = execFileSync(process.execPath, [PRESS_BIN, "check", "--site-dir", siteDir], {
      encoding: "utf8",
    });
    assert.match(stdout, /^PASS/m);

    // 4. Boot live preview server and verify all core author site endpoints over HTTP
    const preview = await createPreviewServer(siteDir, { host: "127.0.0.1", port: 0 });
    try {
      const homeRes = await fetch(`${preview.url}/`);
      assert.equal(homeRes.status, 200);
      const homeHtml = await homeRes.text();
      assert.match(homeHtml, /Clara Vance/);
      assert.match(homeHtml, /The Brass Lantern/);

      const booksRes = await fetch(`${preview.url}/books`);
      assert.equal(booksRes.status, 200);
      assert.match(await booksRes.text(), /Alder Bay Mysteries/);

      const detailRes = await fetch(`${preview.url}/books/01-the-brass-lantern`);
      assert.equal(detailRes.status, 200);
      assert.match(await detailRes.text(), /The Brass Lantern/);

      const blogRes = await fetch(`${preview.url}/blog/launch-note`);
      assert.equal(blogRes.status, 200);
      assert.match(await blogRes.text(), /Welcome to Alder Bay/);

      const feedRes = await fetch(`${preview.url}/feed.xml`);
      assert.equal(feedRes.status, 200);
      assert.match(await feedRes.text(), /<rss version="2.0">/);

      const mapRes = await fetch(`${preview.url}/sitemap.xml`);
      assert.equal(mapRes.status, 200);
      assert.match(await mapRes.text(), /<urlset/);
    } finally {
      await preview.close();
    }
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test("CLI upload-media and setup wizard work end-to-end with dry-run and mocked wrangler runner", async (t) => {
  const siteDir = fs.mkdtempSync(path.join(os.tmpdir(), "plotlint-media-setup-"));
  t.after(() => fs.rmSync(siteDir, { recursive: true, force: true }));

  assert.equal(
    await runCli(["init", siteDir, "--author", "Clara Vance", "--site-url", "https://claravance.example"]),
    0
  );

  // Add sample media files under public/assets
  fs.mkdirSync(path.join(siteDir, "public", "assets", "covers"), { recursive: true });
  fs.writeFileSync(path.join(siteDir, "public", "assets", "covers", "brass-lantern.png"), "PNGDATA");
  fs.writeFileSync(path.join(siteDir, "public", "assets", "author-portrait.jpg"), "JPGDATA");

  // 1. Subprocess upload-media --dry-run --json
  const dryJson = execFileSync(
    process.execPath,
    [PRESS_BIN, "upload-media", "--site-dir", siteDir, "--prefix", "media", "--dry-run", "--json"],
    { encoding: "utf8" }
  );
  const dryRes = JSON.parse(dryJson);
  assert.equal(dryRes.ok, true);
  assert.equal(dryRes.dryRun, true);
  assert.equal(dryRes.count, 2);
  assert.deepEqual(dryRes.urls, ["/media/media/author-portrait.jpg", "/media/media/covers/brass-lantern.png"]);

  const manifestAfterDry = JSON.parse(
    fs.readFileSync(path.join(siteDir, "content", "media-manifest.json"), "utf8")
  );
  assert.equal(manifestAfterDry.files["author-portrait.jpg"].url, "/media/media/author-portrait.jpg");
  assert.equal(manifestAfterDry.files["author-portrait.jpg"].uploaded, false);

  // 2. Non-dry-run uploadMedia calls wrangler r2 object put --remote
  const putCalls = [];
  const liveRes = await uploadMedia({
    siteDir,
    prefix: "media",
    dryRun: false,
    quiet: true,
    runner(cmd, args) {
      putCalls.push([cmd, ...args]);
      return "";
    },
  });
  assert.equal(liveRes.ok, true);
  assert.equal(putCalls.length, 2);
  assert.equal(putCalls[0][0], "npx");
  assert.equal(putCalls[0][1], "wrangler");
  assert.equal(putCalls[0][2], "r2");
  assert.equal(putCalls[0][3], "object");
  assert.equal(putCalls[0][4], "put");
  assert.equal(putCalls[0][5], "clara-vance-press-media/media/author-portrait.jpg");
  assert.equal(putCalls[0][7], "--remote");

  const manifestAfterLive = JSON.parse(
    fs.readFileSync(path.join(siteDir, "content", "media-manifest.json"), "utf8")
  );
  assert.equal(manifestAfterLive.files["covers/brass-lantern.png"].uploaded, true);

  // 3. Subprocess setup --dry-run succeeds cleanly without Wrangler auth
  const drySetupOut = execFileSync(
    process.execPath,
    [PRESS_BIN, "setup", "--site-dir", siteDir, "--dry-run"],
    { encoding: "utf8", input: "\n\n\n\n\n\n\n" }
  );
  assert.match(drySetupOut, /\[dry-run\] Would verify Wrangler auth/);
  assert.match(drySetupOut, /Deploy check: BLOCKED/);

  // 4. Interactive runSetupWizard with mocked Wrangler runner patches wrangler.toml and passes deployCheck
  const wranglerCalls = [];
  const outStream = new PassThrough();
  const setupRes = await runSetupWizard(siteDir, {
    dryRun: false,
    input: Readable.from([
      "https://claravance.example\n",
      "hello@claravance.example\n",
      "clara-vance-press-db\n",
      "y\n",
      "clara-vance-press-media\n",
      "y\n",
    ]),
    output: outStream,
    runner(cmd, args) {
      wranglerCalls.push([cmd, ...args]);
      if (args.includes("whoami")) return "You are logged in as clara@claravance.example";
      if (args.includes("d1") && args.includes("create")) {
        return 'database_name = "clara-vance-press-db"\ndatabase_id = "11111111-2222-4333-8444-555555555555"\n';
      }
      if (args.includes("r2") && args.includes("create")) {
        return "Created bucket clara-vance-press-media";
      }
      return "";
    },
  });

  assert.equal(setupRes.ok, true, JSON.stringify(setupRes.deployCheck));
  assert.equal(setupRes.authenticated, true);
  assert.equal(setupRes.d1DatabaseId, "11111111-2222-4333-8444-555555555555");
  assert.equal(setupRes.deployCheck.ok, true);
  assert.equal(wranglerCalls.length, 3);

  const patchedToml = fs.readFileSync(path.join(siteDir, "wrangler.toml"), "utf8");
  assert.match(patchedToml, /database_id = "11111111-2222-4333-8444-555555555555"/);
  assert.equal(patchedToml.includes("REPLACE_WITH_D1_ID"), false);
});
