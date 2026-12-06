# PlotLint Press

**Zero-dependency BYO-Cloudflare author website, newsletter engine, and multi-platform social autopilot consuming PlotLint `author-bundle/v1`.**

## Features

- **One-Command Author Bundle Ingestion**: Run `plotlint-press import <bundle>` to turn a PlotLint `author-bundle/v1` export into your catalog, spoiler rules, book pages, and blog content.
- **Single Unified Cloudflare Worker**: Serves the public author site (`/`, `/books`, `/books/:slug`, `/blog`, `/newsletter`, `/feed.xml`, `/sitemap.xml`), double opt-in subscriptions, click/open analytics, admin dashboard (`/dashboard`), and cron social/newsletter scheduler in one Worker + D1 + R2 template.
- **Pre-Flight Slate & Spoiler Wall**: Validates editorial frontmatter, ISO timestamps, social character limits, template tokens, and book spoiler embargoes both locally (`plotlint-press check`) and at cron dispatch time.
- **Local Preview**: Run `plotlint-press preview` backed by an in-memory D1 runtime with zero external binaries required.

## Quick Start

```bash
plotlint-press init ./my-author-site --author "Clara Vance" --site-url "https://example.invalid"
plotlint-press import ./path/to/author-bundle --site-dir ./my-author-site
plotlint-press check --site-dir ./my-author-site
plotlint-press sync --site-dir ./my-author-site
plotlint-press preview --site-dir ./my-author-site
```

## License & Commercial Use

PlotLint Press is dual-licensed by **G4GApps**:

- **GNU AGPL-3.0** (`AGPL-3.0-only`): Free for individual authors to self-host on their own Cloudflare account, and for open-source contributors complying with the terms of the GNU Affero General Public License v3.0. See [LICENSE](LICENSE).
- **Commercial License**: Required for closed-source or multi-tenant commercial hosting without AGPL-3.0 obligations. Managed hosting is also available via PlotLint Cloud at [https://app.plotlint.com](https://app.plotlint.com).
