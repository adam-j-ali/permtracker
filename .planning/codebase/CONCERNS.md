# Codebase Concerns

**Last checked:** 2026-12-23. Each open item was looked for in the code that day. This file is public, so a security
weakness that isn't fixed goes through [`SECURITY.md`](../../SECURITY.md), never here.

## Open

| ID | Concern | Effect | Effort |
|---|---|---|---|
| TD-01 | The production minifier can drop variables in dense `??` chains | High | Waiting on upstream |
| TD-02 | Module concatenation is off in browser bundles | Medium | Waiting on upstream |
| TD-03 | React Compiler is off | Low | Waiting on upstream |
| TD-04 | Three unused fields stay in `userProfiles` | Low | Small |
| PERF-01 | 94 `.collect()` calls in 26 Convex files | Medium | Medium |
| PERF-02 | Two functions read every profile at once | Medium | Small |
| PERF-03 | `public/` is 107 MB in git | Low | Medium |
| FRAG-01 | Very large files | Medium | Medium |
| FRAG-02 | One rule written in TypeScript and Python | Medium | Ongoing |
| DEP-01 | `lucia` is kept for old password hashes | Low | Waits on sign-ins |
| DEP-02 | Pinned transitive packages | Low | Ongoing |
| CFG-01 | `.env.example` is behind the code | Low | Small |
| CFG-02 | Development and production use different bundlers | Medium | Ongoing |
| TEST-01 | No coverage floor | Low | Small |

### TD-01: dense `??` chains

SWC's minifier has dropped variable declarations in expressions with many `??`. It shows only in a production build. Use
`||`, a ternary or separate steps, and build before trusting a file that needs many fallbacks.

### TD-02: module concatenation

`next.config.ts` turns off `concatenateModules` for the browser, because scope hoisting broke an export in Motion's
`motion-dom`. `zod` and `motion/react` are also left out of `optimizePackageImports`. Try both again after a major
release of either package.

### TD-03: React Compiler

It's commented out in `next.config.ts` with the reason and the upstream issue. Memoize by hand where a render is slow.

### TD-04: unused fields

`adminNotifyNewUser`, `adminNotifyFirstCase` and `adminNotifyAnyCase` in `convex/schema.ts` are read by nothing. One old
profile still carries values. Clear them, then drop the fields.

### PERF-01 and PERF-02: reads with no limit

Many of the 94 `.collect()` calls sit behind a narrow index and are fine. The ones to change first read the whole
`userProfiles` table: `convex/admin.ts` and `convex/reengagement.ts`. They grow with every account. Five reads also stop
at exactly 1,000 rows (`blockRequests.ts`, `countDefaultFix.ts`, `webhookDelivery.ts`, `webhooks.ts`), so check
what each does when there are more. Lists of a person's cases already go through `readUserCases`, which reports a cut.

### PERF-03: images in git

`public/images/` is 90 MB and `public/videos/` is 10 MB. Every clone and every build carries them.

### FRAG-01: large files

| File | Lines |
|---|---|
| `convex/http.ts` | 4,222 |
| `convex/cases.ts` | 3,793 |
| `convex/schema.ts` | 3,443 |
| `scripts/ingest_uscis_quarterly.py` | 3,318 |
| `src/lib/search/recordSets.ts` | 3,132 |
| `scripts/daily_monitor.py` | 2,908 |
| `src/lib/ai/tools.ts` | 2,480 |
| `convex/caseAlerts.ts` | 2,398 |
| `src/app/(authenticated)/cases/CasesPageClient.tsx` | 1,357 |

`cases.ts` matters most: creating, updating and closing a case all pass through it. Move logic to `convex/lib/` when you
touch it, and run its tests in `convex/__tests__/`.

### FRAG-02: rules in two languages

Slugs, shares, day math, status groups and database routing exist in both TypeScript and Python. Shared files in
`scripts/data/` and `scripts/fixtures/` hold the pairs together. Change both sides in one commit.

### DEP-01: `lucia`

`convex/lib/passwordHash.ts` uses its Scrypt only to read hashes made before Dec 2026. Each one is replaced when its owner
signs in. It can go when none are left.

### DEP-02: overrides

`package.json` pins 28 transitive packages, most for security fixes. Remove a pin once the parent package asks for a
safe version itself.

### CFG-01: `.env.example`

It lists `CEREBRAS_API_KEY` and `MISTRAL_API_KEY`, which the site no longer uses, and it leaves out names the code reads,
such as `DATABASE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY` and `API_SERVER_SECRET`.

### CFG-02: two bundlers

The dev server uses Turbopack and production uses Webpack. TD-01 and TD-02 can't be seen in development. The deploy's
build and its page checks are what catch them.

### TEST-01: coverage

Vitest can measure coverage, but nothing requires a level and no workflow runs it.

## Type and lint exceptions

- No `any` annotation or cast turned up outside tests in `src/`, `convex/` or `extension/` by a plain text search. Eleven
  lint exceptions for the rule remain.
- 110 `eslint-disable` lines outside tests. Most are for `security/detect-unsafe-regex` (31), plain `<img>` (22) and hook
  dependencies (17). Each should say why.

## Closed since the February 2026 review

| Was | Now |
|---|---|
| Analytics stopped by a second `instrumentation-client.ts` | One file, in `src/` |
| Unused home page components | Deleted |
| `gsap`, `@hookform/resolvers` unused | Removed |
| Archived screenshots in `public/` | Deleted |
| `unsafe-eval` allowed in production | Development only |
| Account lookup scanned the users table | Reads the `email` index |
| 21 reads capped at 1,000 rows | Five; people's cases use `readUserCases` |
| Chat had no limits | Limits per address and per account |
| No error page for public pages | `(site)/(public)/error.tsx` |
| Cases page and admin backend untested | Tests exist for both |
| Calendar sync untested | Helper, event and feed tests exist |
| No workflow ran eslint | `test.yml` runs it and a warning fails |
| `minimatch` and `bn.js` advisories | Pinned to fixed versions |
