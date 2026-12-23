# Codebase Structure

**Last checked:** 2026-12-23. Counts are of tracked files, tests included.

## Top level

| Path | Holds |
|---|---|
| `v2/` | All the code |
| `.github/` | 22 workflows, Dependabot, templates |
| `.planning/codebase/` | These seven documents |
| `perm_flow.md` | The PERM process the rules follow |
| `CLAUDE.md`, `CONTRIBUTING.md`, `SECURITY.md`, `README.md` | Guides |

## Inside `v2/`

| Path | Files | Holds |
|---|---|---|
| `src/app/` | 806 | Pages, layouts, route handlers |
| `src/components/` | 1,950 | UI, one folder per feature |
| `src/lib/` | 1,723 | Site logic |
| `src/hooks/` | 72 | Shared hooks |
| `src/emails/` | 88 | Email templates |
| `src/remotion/` | | Video compositions |
| `convex/` | 1,033 | Backend; 619 of them in `convex/lib/` |
| `scripts/` | 962 | Data jobs, audits, checks; 191 of them in `scripts/oracle/` |
| `content/` | | Articles in MDX: `blog/`, `guides/`, `changelog/` |
| `extension/` | 82 | The browser extension |
| `sdk/`, `sdk-python/` | | The API's npm and Python packages |
| `claude-plugin/` | | The API's plugin for Claude |
| `workers/mail/` | | The Cloudflare mail Worker |
| `test-utils/`, `tests/e2e/` | | Shared test helpers; Playwright tests |
| `docs/` | | API reference, design system, encryption, compliance |
| `public/` | | Images, video, fonts |

## `src/app/`

```
src/app/
  layout.tsx, providers.tsx, shared-providers.tsx, globals.css
  (site)/
    layout.tsx          header and footer for both groups below
    (public)/           168 pages
    (auth)/             login, signup, reset-password
  (authenticated)/      admin, calendar, cases, dashboard, notifications, settings, timeline
  api/                  91 handlers the site itself calls
  v1/                   the public API
  mcp/                  the MCP server
  embed/, badge/        what other sites show
  share/, start/, ~offline/, find/
  sitemap.xml/, sitemaps/, robots.ts, llms.txt/, feed.xml/
  sw.ts                 the service worker
```

The public pages by family:

- **PERM and wages:** `perm-queue`, `perm-case-status`, `perm-cases`, `perm-employers`, `perm-attorneys`, `perm-wages`,
  `perm-updates`, `pwd-cases`, `perm-rfi-audit`, `perm-by-state`
- **H-1B and seasonal:** `h1b-employers`, `lca-cases`, `lca-wages`, `seasonal-cases`, `h1b-lottery-odds`
- **USCIS:** `uscis-case-status`, `uscis-processing-times`, `uscis-receipt-blocks`, `uscis-decisions`,
  `i485-by-field-office`
- **Visas:** `visa-bulletin`, `consular-posts`, `visa-issuances`, `visa-refusals`, `visa-wait-times`, `nvc-waiting-list`
- **Courts and enforcement:** `immigration-courts`, `immigration-judges`, `ice-detention`, `border-encounters`,
  `debarments`, `wage-violations`, `layoffs`
- **Tools:** `tools/*`, 27 calculators and checkers
- **Search:** `case-search`
- **Articles and the company:** `blog`, `guides`, `changelog`, `methodology`, `privacy`, `terms`, `developers`

`src/lib/pageRecord.ts` lists every public page once, for the sitemap, `llms.txt` and `scripts/known-routes.json`.
`src/lib/siteMap.ts` holds each page's name and its place in the menus.

## `src/components/`

The largest folders:

| Folder | Holds |
|---|---|
| `tools/` | Calculators and the data pages' shell |
| `cases/`, `forms/` | The case pages and the case form |
| `uscis/`, `rfi/`, `queue/`, `bulletin/`, `consular/` | Data pages by subject |
| `entities/`, `employers/`, `board/`, `data/`, `figures/`, `numbers/` | Profiles, lists and charts |
| `ui/` | Shared parts: buttons, dialogs, tables, pagers |
| `layout/` | Header, footer, rail, search palette |
| `chat/`, `onboarding/`, `settings/`, `timeline/`, `calendar/`, `notifications/`, `dashboard/`, `admin/` | The signed-in app |
| `community/`, `reviews/` | What visitors share |

## `src/lib/`

| Folder | Holds |
|---|---|
| `db/` | Public-data reads, one file per subject; `client.ts` is the only connection |
| `search/` | The search engine and its record sets |
| `api/` | The public API and MCP tools |
| `ai/` | The assistant: models, tools, limits, compaction |
| `perm/` | Re-exports `convex/lib/perm` |
| `compare/`, `content/`, `seo/`, `sitemap/` | The comparison pages, articles, structured data, sitemaps |
| `uscis/`, `consular/`, `greenCard/`, `myCase/`, `timeline/`, `cases/` | Logic by subject |
| `net/`, `privacy/`, `auth/` | Request limits, name masking, sign-in helpers |

## `convex/`

- 165 top-level files, one per subject (`cases.ts`, `caseAlerts.ts`, `telegramSend.ts`)
- `schema.ts`, `crons.ts`, `http.ts`, `auth.ts`, `convex.config.ts`: the fixed entry points
- `lib/perm/`: the rules, in `calculators/`, `dates/`, `deadlines/`, `recruitment/`, `validators/` and `utils/`
- `lib/road/`: a person's steps from the wage request to the green card
- `lib/rag/`: the assistant's knowledge texts
- `lib/`: everything else shared (email, limits, encryption, formatting)
- `_generated/`: written by `npx convex dev`. Committed, never edited

## `scripts/`

| Pattern | Does |
|---|---|
| `ingest_*.py` (67) | Fetches a source and loads its table |
| `build_*.py` | Makes stored summaries from loaded tables |
| `lib_*.py` | Shared helpers: database, dates, fetching, slugs |
| `audit_*`, `check_*` | Gates and monitors |
| `test_*.py` | Tests, plain Python programs |
| `data/*.json` | Lists shared by the scripts and the site |
| `oracle/` | The server: `bin/`, `nginx/`, `systemd/`, `conf/`, `lib/` |

## Naming

- Components: `PascalCase.tsx`. Hooks: `useThing.ts`. Everything else in TypeScript: `camelCase.ts`
- Component folders: `camelCase` or `kebab-case`; follow the neighbours
- Python: `snake_case.py`. Articles: `kebab-case.mdx`
- Tests: `__tests__/` beside the code, or `thing.test.ts` next to it. `*.ssr.test.tsx` checks the server's HTML

## Aliases

`@/` is `src/`, and `@convex/` is `convex/`. Vitest adds `@/test-utils`.

## Where new code goes

| Adding | Put it in |
|---|---|
| A deadline or rule | `convex/lib/perm/`, exported from its `index.ts` |
| A Convex function | `convex/<subject>.ts`; `internal*` when only the server calls it |
| A scheduled job | `convex/crons.ts` |
| An app page | `src/app/(authenticated)/<name>/` |
| A public page | `src/app/(site)/(public)/<name>/`, then `src/lib/pageRecord.ts`, `src/lib/siteMap.ts` and `scripts/data/page_routes.json` |
| A read of public data | `src/lib/db/<subject>.ts` |
| A searchable list | `src/lib/search/recordSets.ts` |
| A stored table | Its ingest in `scripts/`, plus a line in `scripts/data/table_retention.json` |
| A server job | `scripts/oracle/bin/` and `scripts/oracle/systemd/`, installed on the server by hand |
| An email | `src/emails/`, sent through `sendOrQueue` |
| An article | `content/<blog, guides or changelog>/` |

## Generated or ignored

`.next/`, `node_modules/`, `coverage/` and `.vitest-cache/` aren't committed. `docs/notes/` and most of `.planning/`
stay on the maintainer's machine.
