import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { importAuthorBundle } from "../lib/bundle.mjs";
import { checkSite, deployCheck } from "../lib/checker.mjs";
import { D1Memory } from "../lib/d1-memory.mjs";
import { applySyncToD1, buildSyncPlan } from "../lib/sync.mjs";
import worker from "../worker.js";
import { runSetupWizard } from "./setup.mjs";

export { deployCheck };

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../..");

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "author";
}

const BOOLEAN_FLAGS = new Set(["json", "dry-run", "help"]);

function parseFlags(args) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token.startsWith("--")) {
      const key = token.slice(2);
      const eq = key.indexOf("=");
      if (eq >= 0) {
        flags[key.slice(0, eq)] = key.slice(eq + 1);
      } else if (BOOLEAN_FLAGS.has(key)) {
        flags[key] = true;
      } else {
        const next = args[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          flags[key] = next;
          i++;
        } else {
          flags[key] = true;
        }
      }
    } else {
      positionals.push(token);
    }
  }
  return { positionals, flags };
}

function guessAssetMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".html") return "text/html; charset=utf-8";
  if (ext === ".css") return "text/css; charset=utf-8";
  if (ext === ".js" || ext === ".mjs") return "application/javascript; charset=utf-8";
  if (ext === ".json") return "application/json; charset=utf-8";
  if (ext === ".png") return "image/png";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  if (ext === ".webp") return "image/webp";
  if (ext === ".gif") return "image/gif";
  if (ext === ".svg") return "image/svg+xml";
  if (ext === ".avif") return "image/avif";
  if (ext === ".ico") return "image/x-icon";
  if (ext === ".mp4") return "video/mp4";
  if (ext === ".webm") return "video/webm";
  if (ext === ".mov") return "video/quicktime";
  if (ext === ".mp3") return "audio/mpeg";
  if (ext === ".m4a") return "audio/mp4";
  if (ext === ".wav") return "audio/wav";
  if (ext === ".ogg") return "audio/ogg";
  if (ext === ".pdf") return "application/pdf";
  if (ext === ".epub") return "application/epub+zip";
  if (ext === ".txt") return "text/plain; charset=utf-8";
  return "application/octet-stream";
}

function copyFileIfMissing(src, dest) {
  if (path.resolve(src) === path.resolve(dest)) return;
  if (!fs.existsSync(src) || fs.existsSync(dest)) return;
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function readTomlBucketName(wranglerPath) {
  if (!fs.existsSync(wranglerPath)) return "";
  const raw = fs.readFileSync(wranglerPath, "utf8");
  const m = /^[ \t]*bucket_name[ \t]*=[ \t]*"([^"]*)"/m.exec(raw);
  return m ? m[1] : "";
}

function readTomlDatabaseName(wranglerPath) {
  if (!fs.existsSync(wranglerPath)) return "";
  const raw = fs.readFileSync(wranglerPath, "utf8");
  const m = /^[ \t]*database_name[ \t]*=[ \t]*"([^"]*)"/m.exec(raw);
  return m ? m[1] : "";
}

export function initSite(targetDir, options = {}) {
  const absDir = path.resolve(targetDir || ".");
  const authorName = String(options.author || "Author Name").trim();
  const authorSlug = slugify(authorName);
  const siteUrl = String(options.siteUrl || "https://example.invalid").replace(/\/+$/, "");
  const newsletterName = String(options.newsletterName || `${authorName} Dispatch`);

  for (const rel of [
    "content/posts",
    "content/newsletters",
    "content/promos",
    "public/assets",
    "db",
    "src/worker",
    "src/lib",
    ".github/workflows",
  ]) {
    fs.mkdirSync(path.join(absDir, rel), { recursive: true });
  }

  const configPath = path.join(absDir, "press.config.json");
  if (!fs.existsSync(configPath)) {
    const cfg = {
      $schema: "https://plotlint.com/schemas/press-config.v1.schema.json",
      schema_version: 1,
      site_url: siteUrl,
      site_title: authorName,
      newsletter_name: newsletterName,
      tagline: "",
      accent_color: "#8b3a2b",
      theme: "editorial-paper",
      author: {
        name: authorName,
        slug: authorSlug,
        tagline: "",
        bio: "",
        website: siteUrl,
      },
      email: {
        provider: "ses",
        from_name: authorName,
        from_email: `hello@${new URL(siteUrl).hostname}`,
        reply_to: `hello@${new URL(siteUrl).hostname}`,
      },
    };
    fs.writeFileSync(configPath, JSON.stringify(cfg, null, 2) + "\n", "utf8");
  }

  const catalogPath = path.join(absDir, "content", "catalog.json");
  if (!fs.existsSync(catalogPath)) {
    fs.writeFileSync(
      catalogPath,
      JSON.stringify({ schema_version: "author-bundle/v1", author: { name: authorName, slug: authorSlug }, series: [], books: [] }, null, 2) + "\n",
      "utf8"
    );
  }

  const spoilersPath = path.join(absDir, "content", "spoiler-rules.json");
  if (!fs.existsSync(spoilersPath)) {
    fs.writeFileSync(spoilersPath, "[]\n", "utf8");
  }

  const wranglerTpl = path.join(REPO_ROOT, "wrangler.toml.template");
  const wranglerDest = path.join(absDir, "wrangler.toml");
  if (fs.existsSync(wranglerTpl) && !fs.existsSync(wranglerDest)) {
    const rendered = fs
      .readFileSync(wranglerTpl, "utf8")
      .replaceAll("{{WORKER_NAME}}", `${authorSlug}-press`)
      .replaceAll("{{D1_DATABASE_NAME}}", `${authorSlug}-press-db`)
      .replaceAll("{{D1_DATABASE_ID}}", "REPLACE_WITH_D1_ID")
      .replaceAll("{{R2_BUCKET_NAME}}", `${authorSlug}-press-media`)
      .replaceAll("{{SITE_URL}}", siteUrl)
      .replaceAll("{{AUTHOR_NAME}}", authorName)
      .replaceAll("{{FROM_EMAIL}}", `hello@${new URL(siteUrl).hostname}`)
      .replaceAll("{{REPLY_TO}}", `hello@${new URL(siteUrl).hostname}`);
    fs.writeFileSync(wranglerDest, rendered, "utf8");
  }

  const schemaSrc = path.join(REPO_ROOT, "db", "schema.sql");
  const schemaDest = path.join(absDir, "db", "schema.sql");
  copyFileIfMissing(schemaSrc, schemaDest);

  // Copy standalone Cloudflare Worker runtime
  copyFileIfMissing(path.join(REPO_ROOT, "src", "worker.js"), path.join(absDir, "src", "worker.js"));
  const workerDirSrc = path.join(REPO_ROOT, "src", "worker");
  if (fs.existsSync(workerDirSrc)) {
    for (const entry of fs.readdirSync(workerDirSrc, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".mjs")) {
        copyFileIfMissing(
          path.join(workerDirSrc, entry.name),
          path.join(absDir, "src", "worker", entry.name)
        );
      }
    }
  }
  for (const libFile of ["markdown.mjs", "crypto.mjs", "tokens.mjs"]) {
    copyFileIfMissing(path.join(REPO_ROOT, "src", "lib", libFile), path.join(absDir, "src", "lib", libFile));
  }

  // Scaffold default favicons and site.webmanifest into public/
  const publicDirSrc = path.join(REPO_ROOT, "public");
  if (fs.existsSync(publicDirSrc)) {
    for (const entry of fs.readdirSync(publicDirSrc, { withFileTypes: true })) {
      if (entry.isFile() && entry.name !== "site.webmanifest") {
        copyFileIfMissing(path.join(publicDirSrc, entry.name), path.join(absDir, "public", entry.name));
      }
    }
  }
  const manifestDest = path.join(absDir, "public", "site.webmanifest");
  if (!fs.existsSync(manifestDest)) {
    const manifestObj = {
      name: `${authorName} — Author Site`,
      short_name: authorName,
      description: `Official books, dispatches, and newsletter for ${authorName}.`,
      start_url: "/",
      display: "standalone",
      background_color: "#faf7f2",
      theme_color: "#faf7f2",
      icons: [
        { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      ],
    };
    fs.writeFileSync(manifestDest, JSON.stringify(manifestObj, null, 2) + "\n", "utf8");
  }

  const dbName = readTomlDatabaseName(wranglerDest) || `${authorSlug}-press-db`;

  // Generate site package.json
  const sitePkgPath = path.join(absDir, "package.json");
  if (!fs.existsSync(sitePkgPath)) {
    const sitePkg = {
      name: `${authorSlug}-press`,
      version: "0.1.0",
      private: true,
      type: "module",
      engines: {
        node: ">=20.0.0",
      },
      scripts: {
        dev: "npx wrangler dev",
        deploy: "npx wrangler deploy",
        "db:init": `npx wrangler d1 execute ${dbName} --remote --file=./db/schema.sql`,
        "db:sync": `npx wrangler d1 execute ${dbName} --remote --file=./db/sync.sql`,
        check: "npx plotlint-press check",
        sync: "npx plotlint-press sync",
      },
    };
    fs.writeFileSync(sitePkgPath, JSON.stringify(sitePkg, null, 2) + "\n", "utf8");
  }

  // Generate GitHub Actions deploy workflow
  const workflowPath = path.join(absDir, ".github", "workflows", "deploy.yml");
  if (!fs.existsSync(workflowPath)) {
    const workflowYml = [
      "name: Deploy PlotLint Press",
      "",
      "on:",
      "  push:",
      "    branches: [main]",
      "  workflow_dispatch:",
      "",
      "jobs:",
      "  deploy:",
      "    runs-on: ubuntu-latest",
      "    env:",
      "      CLOUDFLARE_API_TOKEN: ${{ secrets.CLOUDFLARE_API_TOKEN }}",
      "      CLOUDFLARE_ACCOUNT_ID: ${{ secrets.CLOUDFLARE_ACCOUNT_ID }}",
      '      npm_config_yes: "true"',
      "    steps:",
      "      - name: Check out site repository",
      "        uses: actions/checkout@v4",
      "",
      "      - name: Set up Node.js",
      "        uses: actions/setup-node@v4",
      "        with:",
      '          node-version: "20"',
      "",
      "      - name: Check site content and spoiler rules",
      "        run: npx plotlint-press check --site-dir .",
      "",
      "      - name: Compile D1 sync SQL",
      "        run: npx plotlint-press sync --site-dir .",
      "",
      "      - name: Apply D1 schema and sync",
      "        run: |",
      `          npx wrangler d1 execute ${dbName} --remote --file=./db/schema.sql`,
      `          npx wrangler d1 execute ${dbName} --remote --file=./db/sync.sql`,
      "",
      "      - name: Deploy Cloudflare Worker",
      "        run: npx wrangler deploy",
      "",
    ].join("\n");
    fs.writeFileSync(workflowPath, workflowYml, "utf8");
  }

  return { ok: true, siteDir: absDir, author: authorName, slug: authorSlug };
}

const MEDIA_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".avif",
  ".ico",
  ".mp4",
  ".webm",
  ".mov",
  ".mp3",
  ".m4a",
  ".wav",
  ".ogg",
  ".pdf",
  ".epub",
]);

function collectMediaFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    if (entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectMediaFiles(full, out);
    } else if (entry.isFile() && MEDIA_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Scan media files under `dir` (or `<siteDir>/public/assets`), update `content/media-manifest.json`,
 * and upload each object to Cloudflare R2 unless `dryRun` is true.
 *
 * @param {object} [options]
 * @returns {Promise<object>}
 */
export async function uploadMedia({
  siteDir = ".",
  dir,
  prefix = "media",
  bucket,
  dryRun = false,
  runner,
  quiet = false,
} = {}) {
  const absSiteDir = path.resolve(siteDir || ".");
  const scanDir = dir ? path.resolve(dir) : path.join(absSiteDir, "public", "assets");
  if (dir && !fs.existsSync(scanDir)) {
    throw new Error(`Media directory does not exist: ${scanDir}`);
  }

  const resolvedBucket =
    (typeof bucket === "string" && bucket.trim()) ||
    readTomlBucketName(path.join(absSiteDir, "wrangler.toml")) ||
    (dryRun ? "press-media" : "");

  if (!resolvedBucket) {
    throw new Error("R2 bucket name required: pass --bucket <name> or configure bucket_name in wrangler.toml");
  }

  const cleanPrefix =
    prefix === undefined || prefix === null ? "media" : String(prefix).replace(/^\/+|\/+$/g, "");
  const files = collectMediaFiles(scanDir);
  const nowIso = new Date().toISOString().replace(/\.\d{3}Z$/, "Z");

  const manifestPath = path.join(absSiteDir, "content", "media-manifest.json");
  let existingManifest = { schema_version: 1, files: {} };
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (parsed && typeof parsed === "object") {
        existingManifest = {
          ...parsed,
          files: parsed.files && typeof parsed.files === "object" ? { ...parsed.files } : {},
        };
      }
    } catch {
      existingManifest = { schema_version: 1, files: {} };
    }
  }

  const items = [];
  for (const fullPath of files) {
    const relPosix = path.relative(scanDir, fullPath).split(path.sep).join("/");
    const key = cleanPrefix ? `${cleanPrefix}/${relPosix}` : relPosix;
    const url = `/media/${key}`;
    const stat = fs.statSync(fullPath);

    if (!dryRun) {
      const args = ["wrangler", "r2", "object", "put", `${resolvedBucket}/${key}`, `--file=${fullPath}`, "--remote"];
      if (runner) {
        runner("npx", args, absSiteDir);
      } else {
        execFileSync("npx", args, {
          cwd: absSiteDir,
          stdio: quiet ? "pipe" : "inherit",
        });
      }
    }

    const prev = existingManifest.files[relPosix];
    const entry = {
      source: path.relative(absSiteDir, fullPath).split(path.sep).join("/"),
      key,
      url,
      content_type: guessAssetMime(fullPath),
      bytes: stat.size,
      uploaded: dryRun ? Boolean(prev?.uploaded) : true,
      updated_at: nowIso,
    };
    existingManifest.files[relPosix] = entry;
    items.push(entry);
  }

  const nextManifest = {
    schema_version: 1,
    updated_at: nowIso,
    bucket: resolvedBucket,
    prefix: cleanPrefix,
    files: existingManifest.files,
  };
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(nextManifest, null, 2) + "\n", "utf8");

  return {
    ok: true,
    dryRun,
    bucket: resolvedBucket,
    prefix: cleanPrefix,
    scanDir,
    manifestPath,
    count: items.length,
    urls: items.map((i) => i.url),
    items,
  };
}

export async function createPreviewServer(siteDir, { host = "127.0.0.1", port = 8787 } = {}) {
  const absDir = path.resolve(siteDir || ".");
  const db = new D1Memory();
  const configPath = path.join(absDir, "press.config.json");
  const config = fs.existsSync(configPath) ? JSON.parse(fs.readFileSync(configPath, "utf8")) : {};

  await applySyncToD1(absDir, db);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", `http://${req.headers.host || `${host}:${port}`}`);
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyBuffer = Buffer.concat(chunks);

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (Array.isArray(v)) headers.set(k, v.join(", "));
        else if (typeof v === "string") headers.set(k, v);
      }

      const init = {
        method: req.method || "GET",
        headers,
      };
      if (bodyBuffer.length > 0 && !["GET", "HEAD"].includes(init.method.toUpperCase())) {
        init.body = bodyBuffer;
      }

      const request = new Request(url.toString(), init);
      const env = {
        DB: db,
        PRESS_CONFIG: config,
        SITE_URL: config.site_url || url.origin,
        FROM_NAME: config.author?.name || "Author",
        ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "preview-admin",
        SESSION_SECRET: process.env.SESSION_SECRET || "preview-session-secret",
        SETTINGS_KEY: process.env.SETTINGS_KEY || "preview-settings-key",
        AUTO_CONFIRM: "true",
        ASSETS: {
          async fetch(assetReq) {
            const rel = decodeURIComponent(new URL(assetReq.url).pathname).replace(/^\/+/, "");
            const target = path.resolve(absDir, "public", rel);
            const publicRoot = path.resolve(absDir, "public");
            if (!target.startsWith(publicRoot + path.sep) || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
              return new Response("Not Found", { status: 404 });
            }
            return new Response(fs.readFileSync(target), {
              status: 200,
              headers: { "content-type": guessAssetMime(target) },
            });
          },
        },
      };

      const response = await worker.fetch(request, env, {});
      const respBuf = Buffer.from(await response.arrayBuffer());
      const outHeaders = {};
      response.headers.forEach((val, key) => {
        outHeaders[key] = val;
      });
      res.writeHead(response.status, outHeaders);
      res.end(respBuf);
    } catch (err) {
      res.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      res.end(`Preview Error: ${err?.message || String(err)}`);
    }
  });

  await new Promise((resolve) => server.listen(port, host, resolve));
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;

  return {
    server,
    db,
    host,
    port: actualPort,
    url: `http://${host}:${actualPort}`,
    close: () => new Promise((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

function usageText() {
  return [
    "PlotLint Press CLI",
    "",
    "Usage:",
    "  plotlint-press init <dir> [--author NAME] [--site-url URL] [--newsletter-name TITLE]",
    "  plotlint-press import <bundle> [--site-dir DIR]",
    "  plotlint-press check [--site-dir DIR] [--json]",
    "  plotlint-press sync [--site-dir DIR] [--out FILE]",
    "  plotlint-press upload-media [dir] [--site-dir DIR] [--prefix media] [--bucket BUCKET] [--dry-run] [--json]",
    "  plotlint-press setup [--site-dir DIR] [--dry-run]",
    "  plotlint-press deploy-check [--site-dir DIR] [--json]",
    "  plotlint-press preview [--site-dir DIR] [--host 127.0.0.1] [--port 8787]",
  ].join("\n");
}

export async function runCli(argv = process.argv.slice(2)) {
  const [cmd, ...rest] = argv;
  if (!cmd || cmd === "--help" || cmd === "-h" || cmd === "help") {
    console.log(usageText());
    return 0;
  }

  const { positionals, flags } = parseFlags(rest);
  const siteDir = path.resolve(String(flags["site-dir"] || "."));

  try {
    if (cmd === "init") {
      const target = positionals[0] || ".";
      const res = initSite(target, {
        author: flags.author,
        siteUrl: flags["site-url"],
        newsletterName: flags["newsletter-name"],
      });
      console.log(`Initialized PlotLint Press site in ${res.siteDir} (${res.author})`);
      return 0;
    }

    if (cmd === "import") {
      const bundle = positionals[0];
      if (!bundle) {
        console.error("Usage: plotlint-press import <bundle> [--site-dir DIR]");
        return 2;
      }
      const res = await importAuthorBundle(bundle, siteDir);
      console.log(
        `Imported bundle for ${res.author.name}: ${res.seriesCount} series, ${res.bookCount} book(s), ${res.postCount} post(s), ${res.spoilerRuleCount} spoiler rule(s)`
      );
      return 0;
    }

    if (cmd === "check") {
      const target = positionals[0] ? path.resolve(positionals[0]) : siteDir;
      const res = checkSite(target);
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`${res.ok ? "PASS" : "FAIL"} — checked ${res.filesChecked} file(s), ${res.errors.length} error(s)`);
        for (const err of res.errors) {
          console.error(`  [${err.code}] ${err.file}: ${err.message}`);
        }
      }
      return res.ok ? 0 : 1;
    }

    if (cmd === "sync") {
      const target = positionals[0] ? path.resolve(positionals[0]) : siteDir;
      const plan = await buildSyncPlan(target);
      const outPath = flags.out ? path.resolve(String(flags.out)) : path.join(target, "db", "sync.sql");
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, plan.sql, "utf8");
      console.log(
        `Wrote sync SQL (${plan.books.length} books, ${plan.posts.length} posts, ${plan.newsletters.length} newsletters, ${plan.socialPosts.length} social posts, ${plan.settings.length} settings) -> ${outPath}`
      );
      return 0;
    }

    if (cmd === "upload-media") {
      const res = await uploadMedia({
        siteDir,
        dir: positionals[0],
        prefix: flags.prefix !== undefined ? String(flags.prefix) : "media",
        bucket: flags.bucket !== undefined ? String(flags.bucket) : undefined,
        dryRun: Boolean(flags["dry-run"]),
        quiet: Boolean(flags.json),
      });
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        const mode = res.dryRun ? " (dry-run)" : "";
        console.log(`Processed ${res.count} media file(s)${mode} -> ${res.manifestPath}`);
        for (const item of res.items) {
          console.log(`  ${item.source} -> ${item.url}`);
        }
      }
      return 0;
    }

    if (cmd === "setup") {
      const target = positionals[0] ? path.resolve(positionals[0]) : siteDir;
      const dryRun = Boolean(flags["dry-run"]);
      const res = await runSetupWizard(target, { dryRun });
      return dryRun ? 0 : res.ok ? 0 : 1;
    }

    if (cmd === "deploy-check") {
      const target = positionals[0] ? path.resolve(positionals[0]) : siteDir;
      const res = deployCheck(target);
      if (flags.json) {
        console.log(JSON.stringify(res, null, 2));
      } else {
        console.log(`${res.ok ? "READY" : "BLOCKED"} — ${res.errors.length} deploy issue(s)`);
        for (const err of res.errors) {
          console.error(`  [${err.code}] ${err.file}: ${err.message}`);
        }
      }
      return res.ok ? 0 : 1;
    }

    if (cmd === "preview") {
      const target = positionals[0] ? path.resolve(positionals[0]) : siteDir;
      const host = String(flags.host || "127.0.0.1");
      const port = Number(flags.port || 8787);
      const preview = await createPreviewServer(target, { host, port });
      console.log(`PlotLint Press preview running at ${preview.url} (Ctrl+C to stop)`);
      await new Promise((resolve) => {
        const stop = async () => {
          await preview.close();
          resolve();
        };
        process.once("SIGINT", stop);
        process.once("SIGTERM", stop);
      });
      return 0;
    }

    console.error(`Unknown command: ${cmd}\n\n${usageText()}`);
    return 2;
  } catch (err) {
    console.error(`ERROR: ${err?.message || String(err)}`);
    return 1;
  }
}
