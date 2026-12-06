# Contributing to PlotLint Press

Thank you for contributing to **PlotLint Press** (`G4GApps/plotlint-press`).

## Licensing

PlotLint Press is dual-licensed by **G4GApps** under the **GNU AGPL-3.0** (`AGPL-3.0-only`) for open-source and individual author self-hosting, alongside a Commercial License for closed-source or multi-tenant commercial hosting.

## Local Development

Requires Node.js 20+ (zero runtime npm dependencies):

```bash
npm test
npm pack --dry-run
```

## Guidelines

1. **Pure Web Standards Worker Code:** Files in `src/worker.js`, `src/worker/`, and `src/lib/` (excluding CLI/build utilities) must run cleanly inside Cloudflare Workers with zero `node:*` imports.
2. **Zero Personal or Third-Party IP:** Keep all fixtures and tests original and free of personal manuscripts or trademarked third-party story frameworks (enforced by `test/zero-ip.test.mjs`).
3. **Spoiler Safety:** Never weaken embargo or spoiler-guard validation across public routes, RSS feeds, or social/newsletter dispatchers.
