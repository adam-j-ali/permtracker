# Technology Stack

**Last checked:** 2026-12-23, against `v2/package.json`, the config files and the workflows. Versions are what's
installed. Everything lives in `v2/`; run commands from there.

## Languages and runtime

- TypeScript 6.0.3, strict, across the app (`src/`), the backend (`convex/`), the browser extension (`extension/`) and
  the npm SDK (`sdk/`)
- Python 3 for the data scripts (`scripts/`) and the Python SDK (`sdk-python/`)
- Node 24 (`engines.node` is `24.x`), pnpm 10.27.0 (`packageManager`), lockfile committed
- Convex functions run in Convex's own runtime; a file that needs Node opens with `"use node"`

## Core

| Package | Version | What it's for |
|---|---|---|
| `next` | 16.5.1 | The site: App Router, standalone build |
| `react`, `react-dom` | 19.3.1 | UI |
| `convex` | 1.51.2 | Backend, user database, scheduled jobs |
| `@convex-dev/auth` | 0.0.100 | Sign-in (with `@auth/core` 0.41.3) |
| `@convex-dev/rag` | 0.7.10 | The assistant's knowledge search |
| `@convex-dev/rate-limiter` | 0.5.0 | Per-account limits |
| `@libsql/client` | 0.18.0 | Reads of the public-data databases |
| `ai` | 7.1.5 | AI SDK (streaming, tools) |
| `@ai-sdk/google`, `@ai-sdk/groq`, `@openrouter/ai-sdk-provider` | 4.0.139, 4.0.95, 3.1.0 | The assistant's model providers |
| `zod` | 4.6.7 | Schemas |
| `@modelcontextprotocol/server` | 2.5.0 | The public MCP server at `/mcp` |

## UI

| Package | Version | What it's for |
|---|---|---|
| `tailwindcss` | 4.3.5 | Styling, with `tw-animate-css` 1.5.0 and `tailwind-merge` 3.7.3 |
| Radix primitives, `cmdk` 1.1.1 | | Dialogs, menus, popovers, the search palette (shadcn/ui parts in `src/components/ui/`) |
| `@phosphor-icons/react` | 2.1.10 | Every icon; server files import from `/ssr` |
| `motion` | 15.0.3 | Animation |
| `sonner` | 2.0.8 | Toasts, always through `@/lib/toast` |
| `react-hook-form` | 7.93.0 | Forms |
| `react-big-calendar` | 1.20.0 | The calendar page |
| `date-fns` | 4.4.0 | Date formatting and math |
| `next-mdx-remote` | 6.0.0 | Articles in `content/` |
| `driver.js` | 1.14.0 | The first-run tour |
| `remotion` | 4.0.550 | Video compositions (`src/remotion/`) |

## Services and infrastructure packages

| Package | Version | What it's for |
|---|---|---|
| `resend`, `react-email` | 6.45.0, 6.11.20 | Email sending and templates |
| `svix` | 2.11.2 | Webhook signatures |
| `web-push`, `serwist` | 4.0.0, 9.6.0 | Push notifications and the service worker |
| `@sentry/nextjs` | 11.14.0 | Errors |
| `posthog-js`, `posthog-node` | 1.461.0, 6.10.0 | Product analytics |
| `@marsidev/react-turnstile` | 1.7.0 | Cloudflare's human check |
| `google-auth-library` | 11.4.1 | Google Calendar sign-in |
| `pdf-lib`, `sharp` | 1.17.1, 0.35.6 | PDF output, images |
| `lucia` | 3.2.2 | Reads older Scrypt password hashes only (`convex/lib/passwordHash.ts`) |

## Development

| Package | Version | What it's for |
|---|---|---|
| `@typescript/native-preview` | 7.0.0-dev.20260707.2 | `tsgo`, the app's typechecker |
| `vitest`, `vite` | 5.1.2, 8.4.4 | Tests |
| `convex-test`, `@edge-runtime/vm` | 0.0.76, 5.0.0 | Backend tests |
| `happy-dom`, `jsdom` | 21.0.4, 31.3.0 | DOM for tests |
| `@testing-library/react` | 16.3.3 | Component tests |
| `playwright`, `@axe-core/playwright` | 1.66.0, 4.14.1 | Browser tests and accessibility |
| `eslint` | 10.17.0 | Lint |
| `storybook` | 11.0.6 | Component workbench |
| `@redocly/openapi-core` | 2.93.0 | Checks the API's OpenAPI document |

## Build configuration (`next.config.ts`)

- `output: "standalone"`; the production build uses **Webpack**, the dev server uses Turbopack
- React Compiler is off, and Webpack's module concatenation is off in the browser bundles (see
  [CONCERNS.md](CONCERNS.md), TD-02 and TD-03)
- `optimizePackageImports` holds `date-fns` only: `zod` and `motion/react` broke under it
- `inlineCss: false`, `webpackBuildWorker: true`, `staleTimes.dynamic: 300`
- `chunkLoadingGlobal` is named for each deployment, so two releases' chunks never mix in one tab
- `'unsafe-eval'` is in the Content Security Policy in development only
- `/embed/*` may be framed by any site; ordinary pages can't be framed

## Configuration files

| File | Holds |
|---|---|
| `v2/next.config.ts` | Build, security headers, redirects, rewrites |
| `v2/tsconfig.json`, `v2/convex/tsconfig.json`, `v2/tsconfig.stories.json` | The app's, Convex's and Storybook's typechecks |
| `v2/vitest.config.ts`, `v2/vitest.setup.ts`, `v2/vitest.setup.convex.ts` | Tests |
| `v2/playwright.config.ts` | Browser tests |
| `v2/eslint.config.mjs` | Lint rules |
| `v2/convex/convex.config.ts` | Convex components (RAG, rate limiter) |
| `v2/sentry.server.config.ts`, `v2/sentry.edge.config.ts` | Sentry on the server; the browser's starts in `src/components/layout/SentryClientInit.tsx` |
| `v2/components.json` | shadcn/ui |
| `v2/pnpm-workspace.yaml` | Supply-chain rules: a 7-day minimum release age, no trust downgrade, no exotic sub-dependencies |
| `.github/dependabot.yml` | Weekly dependency pull requests, Tuesdays |

`package.json` also pins safe versions of transitive packages under `pnpm.overrides`. Read that list before removing or
raising any of them.

## Commands

| Command | Does |
|---|---|
| `pnpm dev`, `npx convex dev` | The two local servers |
| `pnpm typecheck` | The app, Storybook, Convex, extension and SDK typechecks |
| `pnpm check` | The gate before a push (`scripts/check.sh`) |
| `pnpm test:run` | All five Vitest projects |
| `pnpm build` | The production build |
| `pnpm convex:deploy` | The only way Convex reaches production |
| `pnpm build:extension`, `pnpm build:sdk` | The browser extension and the npm package |

## Continuous integration

22 workflows in `.github/workflows/`:

- **Code:** `test.yml` (typecheck, data script tests, audits, eslint, the suite in four parts), `codeql-analysis.yml`,
  `semgrep.yml`, `claude.yml`
- **Shipping:** `oracle-deploy.yml`, `indexnow.yml`
- **Data:** `perm-disclosure-ingest.yml`, `perm-history-ingest.yml`, `flag-disclosure-ingest.yml`,
  `processing-times-ingest.yml`, `case-status-direct.yml`, `pwd-status-direct.yml`, `watched-cases.yml`,
  `disclosure-watch.yml`, `dol-perm-files.yml`, `firm-domains.yml`
- **Watching and backups:** `daily-monitor.yml`, `ingest-health.yml`, `newsworthy.yml`, `convex-backup.yml`,
  `backup-observations.yml`
- **Other:** `social-post.yml` (a scaffold)

Several have no schedule of their own: the server's timers start them (`permtracker-cron@dispatch-*`).

## Hosting

The site runs on an Oracle Arm server behind Cloudflare. [ARCHITECTURE.md](ARCHITECTURE.md) has the layout and
[`v2/scripts/oracle/README.md`](../../v2/scripts/oracle/README.md) is the runbook. Convex hosts the backend.
