# Technology Stack

**Analysis Date:** 2026-02-21
**Last Updated:** 2026-11-29 (dependency versions read from the installed packages)

## Languages

**Primary:**
- TypeScript 6.0.3 (strict mode) — All frontend and backend code
  - Config: `v2/tsconfig.json` — `"strict": true`, `"noUncheckedIndexedAccess": true`, `"noImplicitOverride": true`
  - Target: ES2022, Module: ESNext, JSX: react-jsx
  - Path alias: `@/*` maps to `./src/*`

**Secondary:**
- JavaScript (ESM) — Config files only (`v2/eslint.config.mjs`, `v2/postcss.config.mjs`)
- MDX — Content hub articles in `v2/content/{type}/*.mdx`

## Runtime

**Environment:**
- Node.js 24 (nvm's 24.22.1 on the Macs; the server runs 24.22.3 and CI runs Node 24)
- Convex V8 Isolates — Backend functions run in Convex's serverless runtime (not Node.js), with `"use node"` directive for Node-dependent actions
- Browser — React 19 SPA with service worker (Serwist PWA)

**Package Manager:**
- pnpm 10.27.0 (pinned via `packageManager` in `v2/package.json`)
- Lockfile: `v2/pnpm-lock.yaml` (present, committed)
- Workspace: `v2/pnpm-workspace.yaml` (monorepo root at `v2/`)
- Config: `v2/.npmrc` — `shamefully-hoist=true`, `side-effects-cache=false`

**Type Checker:**
- `tsgo` (native TypeScript preview) — `v2/convex.json` sets `"typescriptCompiler": "tsgo"` for Convex
- `@typescript/native-preview` 7.0.0-dev.20260707.2 — dev dependency, used via `pnpm typecheck` (runs `tsgo --noEmit`)
- Standard `tsc` available as fallback via `pnpm typecheck:tsc` (`typescript` 6.0.3)

## Frameworks

**Core:**
- Next.js 16.4.6 — Full-stack React framework (App Router)
  - Config: `v2/next.config.ts`
  - Dev: Turbopack (`pnpm dev` runs `next dev --turbopack`)
  - Build: Webpack (`pnpm build` runs `next build --webpack`)
  - Experimental: `inlineCss`, `optimizePackageImports` (lucide-react, date-fns only)
  - React Compiler: DISABLED (causes ReferenceError with both Turbopack and Webpack)
  - `concatenateModules: false` on client bundles (prevents motion-dom export mangling)
- React 19.3.1 — UI library (with react-dom 19.3.1)
- Convex 1.51.0 — Serverless backend (real-time database, functions, scheduling)
  - Config: `v2/convex.json`
  - Schema: `v2/convex/schema.ts`
  - Auth: `v2/convex/auth.ts`

**Testing:**
- Vitest 5.1.1 — Unit and integration tests in 5 projects (the current file and test counts are in `v2/CLAUDE.md`'s Commands table)
  - Config: `v2/vitest.config.ts`
  - Four project tiers: `unit` (happy-dom), `unit-isolated` (happy-dom, isolated for mock-stateful files), `components` (happy-dom), `convex` (edge-runtime)
  - Pool: threads (shared memory for speed)
  - `process.env.TZ = "America/New_York"` pinned at config module scope (threads-pool workers snapshot env at creation, so TZ must be set before workers spawn) — keeps date-sensitive PERM tests TZ-stable on UTC CI runners
  - Setup: `v2/vitest.setup.ts`, `v2/vitest.setup.convex.ts`
- Playwright 1.65.1 — E2E tests
  - Config: `v2/playwright.config.ts`
  - Runner: `v2/run-e2e-tests.sh`
- Testing Library — React testing utilities
  - `@testing-library/react` 16.3.3
  - `@testing-library/jest-dom` 7.0.1
  - `@testing-library/user-event` 14.6.12
- convex-test 0.0.72 — Convex function testing
- vitest-axe 0.1.0 — Accessibility testing in Vitest
- axe-core 4.11.4 + @axe-core/react 4.11.3 — Accessibility auditing

**Build/Dev:**
- Vite 8.0.14 — Dev server and build tooling for Vitest
- Storybook 10.6.7 — Component development and documentation
  - Config: `v2/.storybook/main.ts`
  - Framework: `@storybook/nextjs-vite`
  - Addons: a11y, docs, onboarding, themes
- ESLint 10.15.0 — Linting
  - Config: `v2/eslint.config.mjs` (flat config)
  - Plugins: eslint-config-next 16.4.6 (core-web-vitals + typescript), eslint-plugin-security, eslint-plugin-storybook
- PostCSS — CSS processing (`v2/postcss.config.mjs`)
- @next/bundle-analyzer 16.4.6 — Bundle size analysis (`ANALYZE=true pnpm build`)

## Key Dependencies

**Critical (production functionality depends on these):**
- `convex` 1.51.0 — Database, real-time sync, serverless functions, file storage
- `@convex-dev/auth` 0.0.98 — Authentication layer (Google OAuth + Email/Password)
- `@auth/core` 0.41.3 — Auth.js core (used by Convex Auth for Google provider)
- `next` 16.4.6 — Full-stack framework, routing, SSR
- `react` / `react-dom` 19.3.1 — UI rendering

**AI/Chat:**
- `ai` 7.0.176 — Vercel AI SDK 7 (streaming, tool calling, UI message streams)
- `@ai-sdk/react` 4.0.180 — React hooks for AI SDK (`useChat`)
- `@ai-sdk/google` 4.0.122 — Google Gemini provider (PRIMARY model)
- `@ai-sdk/groq` 4.0.85 — Groq provider (Tier 2 fallback)
- `@ai-sdk/mistral` 3.0.37 — Mistral provider (Tier 2 fallback)
- `@ai-sdk/cerebras` 2.0.54 — Cerebras provider (Tier 3 emergency)
- `@openrouter/ai-sdk-provider` 3.1.0 — OpenRouter provider (Tier 3 free)

**UI Components:**
- `@radix-ui/react-*` — Headless UI primitives (alert-dialog, checkbox, dialog, dropdown-menu, label, popover, scroll-area, slot, switch, tooltip)
- `class-variance-authority` 0.7.1 — Variant-based component styling (shadcn/ui)
- `clsx` 2.1.1 — Conditional className utility
- `tailwind-merge` 3.7.0 — Tailwind class deduplication
- `cmdk` 1.1.1 — Command palette component
- `sonner` 2.0.8 — Toast notifications
- `lucide-react` 1.16.0 — Icon library
- `next-themes` 0.4.6 — Dark mode support

**Animation:**
- `motion` 14.14.0 — Framer Motion (animation library)
- `gsap` 3.15.0 — GreenSock Animation Platform (scroll-triggered animations)
- `lottie-react` 2.4.1 — Lottie animation player

**Forms & Validation:**
- `react-hook-form` 7.92.0 — Form state management
- `zod` 4.6.7 — Schema validation (v4)

**Date/Time:**
- `date-fns` 4.4.0 — Date manipulation and formatting

**Calendar:**
- `react-big-calendar` 1.20.0 — Full calendar component
- `google-auth-library` 11.3.4 — Google Calendar OAuth client

**Drag & Drop:**
- `@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/modifiers` 9.0.0, `@dnd-kit/utilities` 3.2.2 — Case card reordering

**Content/MDX:**
- `next-mdx-remote` 6.0.0 — MDX rendering
- `gray-matter` 4.0.3 — Frontmatter parsing
- `reading-time` 1.5.0 — Article read time estimation
- `rehype-autolink-headings` 7.1.0 — Auto-link headings
- `rehype-pretty-code` 0.14.3 — Code syntax highlighting
- `rehype-slug` 6.0.0 — Heading ID slugs
- `remark-gfm` 4.0.1 — GitHub-flavored markdown
- `shiki` 3.22.0 — Syntax highlighter
- `react-markdown` 10.1.0 — Markdown rendering (chat)

**Email:**
- `resend` 6.38.1 — Email sending API client
- `@react-email/components` 1.0.12 — Email template components
- `@react-email/render` 2.0.8 — Email template rendering

**Push Notifications:**
- `web-push` 4.0.0 — VAPID push notifications

**Observability:**
- `@sentry/nextjs` 11.14.0 — Error tracking and performance monitoring

**Video:**
- `remotion` 4.0.545 — Programmatic video compositions
- `@remotion/cli` 4.0.465, `@remotion/player` 4.0.545, `@remotion/tailwind` 4.0.465, `@remotion/transitions` 4.0.545

**Onboarding:**
- `driver.js` 1.14.0 — Guided product tours

**Tooltips:**
- `@tippyjs/react` 4.2.6 + `tippy.js` 6.3.7 — Tooltip library

**Webhooks:**
- `svix` 2.10.0 — Webhook signature verification (Resend inbound)

**Security:**
- `@oslojs/crypto` 1.0.1 — Cryptographic utilities (OTP generation)
- `lucia` 3.2.2 — Auth utilities (legacy, used alongside Convex Auth)

**PWA:**
- `@serwist/next` 9.5.15 + `serwist` 9.5.15 — Service worker / PWA support
  - Config: `v2/src/app/sw.ts`
  - Generated: `public/sw.js` (gitignored)

**Knowledge/RAG:**
- `@convex-dev/rag` 0.7.9 — RAG (Retrieval Augmented Generation) for chatbot knowledge

**Infrastructure (dev):**
- `happy-dom` 21.0.4 — DOM environment for tests (faster than jsdom)
- `jsdom` 31.0.1 — DOM environment (available but secondary)
- `@edge-runtime/vm` 5.0.0 — Edge runtime simulation for Convex tests
- `@vitejs/plugin-react` 6.3.0 — React support for Vite/Vitest
- `@vitest/coverage-v8` 5.1.1 — Code coverage via V8
- (`@vitest/browser-playwright` is no longer a dependency: not in package.json on Dec 2 2026)
- `babel-plugin-react-compiler` 1.0.0 — React Compiler babel plugin (available but compiler disabled)
- `tw-animate-css` 1.4.0 — Tailwind animation utilities

## Configuration Files Inventory

| File | Purpose |
|------|---------|
| `v2/package.json` | Dependencies, scripts, browserslist, pnpm overrides |
| `v2/pnpm-lock.yaml` | Dependency lockfile |
| `v2/pnpm-workspace.yaml` | Monorepo workspace config |
| `v2/.npmrc` | pnpm config (shamefully-hoist, side-effects-cache) |
| `v2/tsconfig.json` | TypeScript compiler config |
| `v2/next.config.ts` | Next.js config (Serwist, Sentry, CSP, redirects, headers) |
| `v2/postcss.config.mjs` | PostCSS with Tailwind CSS v4 plugin |
| `v2/eslint.config.mjs` | ESLint flat config (Next.js + security + Storybook) |
| `v2/vitest.config.ts` | Vitest test config (3 project tiers, coverage) |
| `v2/playwright.config.ts` | Playwright E2E config (Chromium only) |
| `v2/convex.json` | Convex project config (tsgo compiler) |
| `v2/convex/schema.ts` | Database schema definition (89 tables, Dec 8 2026) |
| `v2/convex/auth.ts` | Authentication provider config |
| `v2/convex/crons.ts` | Scheduled jobs (6 cron jobs) |
| `v2/convex/http.ts` | HTTP router (webhook endpoints) |
| `v2/components.json` | shadcn/ui config (new-york style, Tailwind CSS vars) |
| `v2/sentry.client.config.ts` | Sentry client (intentionally empty — lazy init) |
| `v2/sentry.server.config.ts` | Sentry server config |
| `v2/sentry.edge.config.ts` | Sentry edge runtime config |
| `v2/src/instrumentation.ts` | Next.js instrumentation hook (Sentry init) |
| `v2/src/app/sw.ts` | Service worker config (Serwist) |
| `v2/serwist.d.ts` | Service worker type declarations |
| `v2/.storybook/main.ts` | Storybook config |
| `v2/.env.example` | Environment variable template (public) |
| `v2/.env.local.example` | Full env template with descriptions |
| `v2/.env.sentry.example` | Sentry-specific env template |
| `v2/.env.local` | Active environment variables (gitignored) |
| `v2/.gitignore` | Git ignore rules |
| `v2/run-e2e-tests.sh` | E2E test runner script |

## CSS Framework

**Tailwind CSS v4:**
- PostCSS plugin: `@tailwindcss/postcss` 4.x
- CSS entry: `v2/src/app/globals.css`
- Animation utilities: `tw-animate-css` 1.4.0
- Custom prose styles: `.prose-article` (no @tailwindcss/typography)

## Platform Requirements

**Development:**
- macOS (the owner's MacBook Pro, Apple silicon) or Linux
- Node.js 24 through nvm (24.22.1)
- pnpm 10.27.0
- Two terminal sessions: `npx convex dev` + `pnpm dev`

**Production:**
- An Oracle server behind Cloudflare — the site since Sep 28 2026 (Vercel is retired; runbook `v2/scripts/oracle/README.md`).
  A push to `main` builds at once and goes live in the 1 to 5 AM Eastern night run; the site's databases are
  self-hosted libSQL (sqld) on the same server
- Convex Cloud — Backend hosting (serverless functions, database)
  - Production: `giant-dragon-464`
  - Development: `giddy-peccary-484`

**Browser Support:**
```json
["last 2 Chrome versions", "last 2 Firefox versions", "last 2 Safari versions", "last 2 Edge versions"]
```

## CI/CD

**GitHub Actions Workflows** (22, read 2026-11-29; Dependabot is configured in `.github/dependabot.yml`):
- `backup-observations.yml`: Backup observations
- `case-status-direct.yml`: Case status (direct from DOL)
- `claude.yml`: Claude Code
- `codeql-analysis.yml`: CodeQL Security Analysis
- `convex-backup.yml`: Convex backup (sealed, to R2)
- `daily-monitor.yml`: Daily monitor
- `disclosure-watch.yml`: DOL disclosure watch
- `dol-perm-files.yml`: DOL PERM files for the owner
- `firm-domains.yml`: Firm email domains
- `flag-disclosure-ingest.yml`: FLAG disclosure ingest
- `indexnow.yml`: IndexNow
- `ingest-health.yml`: Ingest health
- `newsworthy.yml`: Newsworthy check
- `oracle-deploy.yml`: Oracle build and deploy
- `perm-disclosure-ingest.yml`: Federal data ingest
- `perm-history-ingest.yml`: PERM history ingest (FY2008 to FY2023)
- `processing-times-ingest.yml`: DOL processing times
- `pwd-status-direct.yml`: PWD case status (direct from DOL)
- `semgrep.yml`: Semgrep
- `social-post.yml`: Social post (scaffold, dispatch only)
- `test.yml`: Tests
- `watched-cases.yml`: Watched cases (by hand)

## pnpm Overrides (Security/Compatibility)

| Package | Override | Reason |
|---------|----------|--------|
| `lodash` | `^4.18.1` | Security or compatibility pin |
| `lodash-es` | `^4.18.1` | Security or compatibility pin |
| `esbuild` | `>=0.28.1` | Security or compatibility pin |
| `webpack` | `^5.104.1` | Security or compatibility pin |
| `minimatch` | `>=11.0.1 <12` | Security or compatibility pin |
| `glob` | `>=14.0.2 <15` | Security or compatibility pin |
| `rollup` | `>=4.59.0` | Security or compatibility pin |
| `serialize-javascript` | `>=7.0.5` | Security or compatibility pin |
| `bn.js` | `>=5.2.3` | Security or compatibility pin |
| `flatted` | `>=3.4.2` | Security or compatibility pin |
| `brace-expansion` | `>=5.0.12 <6` | Security or compatibility pin |
| `moment` | `>=2.31.0 <3` | Security or compatibility pin |
| `picomatch` | `>=4.0.4` | Security or compatibility pin |
| `dompurify` | `>=3.4.17 <4` | Security or compatibility pin |
| `source-map-js` | `>=1.2.2 <2` | Security or compatibility pin |
| `yaml` | `>=2.8.3` | Security or compatibility pin |
| `postcss` | `>=8.5.18` | Security or compatibility pin |
| `ws` | `>=8.20.1` | Security or compatibility pin |
| `fast-uri` | `>=3.1.9 <4` | Security or compatibility pin |
| `undici@<8` | `>=7.30.1 <8` | Security or compatibility pin |
| `undici@>=8` | `>=8.12.2 <9` | Security or compatibility pin |
| `zod` | `>=4.6.7 <5` | Security or compatibility pin |
| `nanoid` | `>=3.3.18 <4` | Security or compatibility pin |
| `browserslist` | `>=4.28.7 <5` | Security or compatibility pin |

## Version Compatibility Notes

- **Next.js 16.2.6 security update:** This release bundled the May 2026 security fixes — 13 advisories including the SSRF CVE-2026-44578. Upgraded from 16.1.5; keep on 16.2.6+ to stay patched.
- **SWC Minifier Bug:** SWC drops `var` declarations in functions with ~20+ `??`/`?.` operators. Workaround: use `||` instead of `??`. Tracked: swc#760, #7953, #9468.
- **React Compiler:** Disabled due to ReferenceError in both Turbopack and Webpack builds.
- **Zod v4:** Cannot be in `optimizePackageImports` — tree-shaking breaks `ZodNumber.int()`.
- **motion/react:** Cannot be in `optimizePackageImports` or use `concatenateModules` — ESM export mangling.
- **Gemini 3 Flash Preview:** Broken with `@ai-sdk/google` v3 for tool calls (thought_signature issues).
- **AI SDK v6:** `CoreMessage` renamed to `ModelMessage`; `wrapLanguageModel` needs `specificationVersion: 'v3' as const`.
- **@ai-sdk/openai v3:** Defaults to Responses API (`/responses`) — non-OpenAI providers return 404. Use native SDKs instead.

---

*Stack analysis: 2026-02-21 · Version refresh: 2026-11-29*
