# Deploy PlotLint Press on Cloudflare in 5 Minutes

Host your own author website, book catalog, double opt-in newsletter, and 5-platform social scheduler on your own Cloudflare account—with zero recurring hosting bills on Cloudflare's free tier.

Learn more about PlotLint and PlotLint Press at [https://plotlint.com](https://plotlint.com).

---

## Before You Start (2 Things You Need)

1. **A free Cloudflare account** — Sign up at [dash.cloudflare.com](https://dash.cloudflare.com).
2. **Node.js 20 or newer** — Check by running `node --version` in your terminal.

No other database server or hosting provider is required.

---

## Step 1: Create Your Author Site Folder

Run the initializer in your terminal (replace the author name and domain with your own):

```bash
npx plotlint-press init ./my-author-site \
  --author "Clara Vance" \
  --site-url "https://claravance.example" \
  --newsletter-name "Alder Bay Dispatches"
cd my-author-site
```

This creates a ready-to-deploy Cloudflare Worker project containing:

- `press.config.json` — your site title, theme (`editorial-paper`, `coastal-slate`, or `midnight-ink`), author bio, and email settings (validated by `https://plotlint.com/schemas/press-config.v1.schema.json`)
- `wrangler.toml` — Cloudflare Worker, D1 database, R2 media bucket, and cron schedule (`*/15 * * * *`)
- `src/worker.js` — standalone Worker runtime serving your public site, admin `/dashboard`, and scheduled dispatches
- `package.json` — convenient `npm run` shortcuts for checking, syncing, and deploying
- `.github/workflows/deploy.yml` — optional push-to-deploy automation for GitHub Actions

---

## Step 2: Import Your Books & Upload Media

If you exported an `author-bundle/v1` folder from PlotLint ([https://plotlint.com](https://plotlint.com)), import it directly:

```bash
npx plotlint-press import ../path/to/author-bundle --site-dir .
```

This populates `content/catalog.json`, `content/spoiler-rules.json`, book cover assets under `public/assets/`, and any blog posts.

If you have extra images or downloadable media to serve from Cloudflare R2 (`/media/...`), run:

```bash
npx plotlint-press upload-media --site-dir . --dry-run
npx plotlint-press upload-media --site-dir .
```

This records every asset's `/media/<key>` URL in `content/media-manifest.json` and uploads files to your R2 bucket.

---

## Step 3: Connect Cloudflare (Guided Setup)

Log in to Cloudflare once in your browser:

```bash
npx wrangler login
```

Then run the interactive setup wizard:

```bash
npx plotlint-press setup --site-dir .
```

The wizard will:

1. Verify your Cloudflare login (`npx wrangler whoami`)
2. Ask for your live domain (`SITE_URL`) and sender email (`FROM_EMAIL`)
3. Create your Cloudflare **D1 database** and **R2 bucket** (or accept existing IDs)
4. Patch `wrangler.toml` and `press.config.json` automatically
5. Run `plotlint-press deploy-check` to confirm nothing is still using placeholder values

---

## Step 4: Set Your Private Secrets

Never commit passwords or API keys to `wrangler.toml`. Store them as encrypted Cloudflare Worker secrets:

```bash
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put SESSION_SECRET
npx wrangler secret put SETTINGS_KEY
```

Then add credentials for **either** Amazon SES or Resend (for double opt-in newsletter confirmation and issues):

- **Amazon SES**: `npx wrangler secret put SES_ACCESS_KEY_ID` and `npx wrangler secret put SES_SECRET_ACCESS_KEY`
- **Resend**: `npx wrangler secret put RESEND_API_KEY`

> **Tip:** You can also manage social tokens (Bluesky, X, Instagram, Facebook, Threads) inside your live `/dashboard` after deploying—they are encrypted in D1 using `SETTINGS_KEY`.

---

## Step 5: Sync & Go Live

Run the safety check (spoiler wall + character limits + valid timestamps), initialize your D1 tables, sync your content + `press.config.json` into D1, and deploy:

```bash
npm run check
npm run db:init
npm run sync
npm run db:sync
npm run deploy
```

Wrangler will print your live `*.workers.dev` URL! Open it to browse your site, test newsletter sign-up, and log in to `/dashboard` with your `ADMIN_PASSWORD`.

To attach your custom domain (e.g. `https://claravance.example`), open **Workers & Pages → your Worker → Settings → Domains & Routes** in the Cloudflare dashboard and click **Add Custom Domain**.

---

## Optional: Automatic Deploys on `git push`

Your initialized site includes `.github/workflows/deploy.yml`. To deploy automatically whenever you push new blog posts, newsletters, or PlotLint bundle updates to `main`:

1. Push your site folder to a GitHub repository.
2. In GitHub **Settings → Secrets and variables → Actions**, add:
   - `CLOUDFLARE_API_TOKEN` (Workers, D1, and R2 edit permissions)
   - `CLOUDFLARE_ACCOUNT_ID`
3. Every push to `main` automatically runs `plotlint-press check`, compiles `db/sync.sql`, applies it to remote D1, and runs `wrangler deploy`.

For full schema references and PlotLint documentation, visit [https://plotlint.com](https://plotlint.com).
