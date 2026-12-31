# CLAUDE.md — PERM Tracker v2

> **Stack:** Next.js 16.5 + Convex 1.51 + React 19.3 + AI SDK 7 + libSQL (self-hosted sqld) + TypeScript 6 (strict)
> **Status:** Production | **Last Updated:** 2026-12-22

**Convex rules:** read [`convex/_generated/ai/guidelines.md`](convex/_generated/ai/guidelines.md) before writing Convex code.
**Codebase deep-dives:** [`.planning/codebase/`](../.planning/codebase/) — STACK, INTEGRATIONS, ARCHITECTURE, STRUCTURE, CONVENTIONS, TESTING, CONCERNS.
**API reference:** [`docs/API.md`](docs/API.md). **PERM flow:** [`../perm_flow.md`](../perm_flow.md).
**Docs (`docs/`):** [API](docs/API.md) · [DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md) (look, parts, motion and the gates that hold them) · [CRYPTO](docs/CRYPTO.md) · [compliance/](docs/compliance/) (SOC 2 evidence) · [notes/](docs/notes/README.md) (every lesson and its history, by area). Feature behaviour lives in the code + codebase deep-dives, not standalone docs.

## Quick Start

```bash
pnpm install
npx convex dev      # Terminal 1
pnpm dev            # Terminal 2
```

http://localhost:3000 · [Convex Dashboard](https://dashboard.convex.dev)

## Commands

| Script | Purpose |
|---|---|
| `pnpm dev` | Dev server (Turbopack, :3000) |
| `pnpm build` | Production build (Webpack — SWC bugs only appear here, see [CONCERNS.md](../.planning/codebase/CONCERNS.md) TD-01) |
| `pnpm typecheck` | **All five** typecheckers: app, stories, Convex, extension, SDK. Always use this one. |
| `pnpm typecheck:app` | `tsgo --noEmit` (app tsconfig) |
| `pnpm typecheck:convex` | `tsc -p convex --noEmit` (Convex's own tsconfig) |
| `pnpm test` | Vitest watch |
| `pnpm test:fast` | ~1300 tests, **2 of 5 projects only** (~40s). Not a pre-push gate |
| `pnpm test:run` | All 5 projects. Baseline 2,054 files / 23,200 tests (2026-12-22; about 1 min on the new MacBook Pro under Vitest 5). GitHub runs it on every push and the deploy waits for it; not run on the owner's Mac (Dec 23 2026) |
| `pnpm check` | **The pre-push gate (owner, Oct 8 2026; Dec 23 2026: the whole suite runs on GitHub alone)**: typecheckers, pyflakes, every data script test (14 at a time), the source audits, eslint on the changed files, and the vitest files that read the tree or belong to a changed file (`scripts/check.sh`; `FULL=1` runs the whole suite here). CI runs the whole suite and the deploy waits for it, and the site goes live with `-f when=now`, at most once an hour (a push nobody releases goes with the 2 AM run); deploy Convex only once that suite is green |
| `pnpm test:e2e` | Playwright E2E |
| `pnpm storybook` | Component dev (:6006) |

Full test docs: [`TEST_README.md`](TEST_README.md).

**Two things that make a local run look worse or better than it is.**
`vitest.config.ts` sets **`bail: process.env.CI ? 5 : 1`**, so locally the suite
stops at the FIRST failure: a run reporting "78 passed of 305 files" is a bail,
not pool poisoning. And a count meaningfully BELOW the baseline on a run that
did not bail is a broken run, not a pass.

**eslint runs in CI since Oct 25 2026** (the `eslint` job in `test.yml`, `--max-warnings 0`: a
warning fails it too) and on the changed files in `pnpm check`. Before that no workflow ran it, and errors
piled up unseen twice (8 by Sep 1, 8 again by Oct 24). Note `--format unix` and `--format
compact` were REMOVED from ESLint core: passing one exits 2, and a careless `2>/dev/null` turns
that into a silent "0 errors".

**Every check is run by something, or says why not** (`scripts/test_check_registry.py`, in CI).
A new `scripts/audit_*`, `scripts/check_*`, browser flow or server script that no workflow,
`pnpm check`, `scripts/page_checks.py`, server unit or cron table names fails CI, and so does a
workflow that starts only by hand with nothing dispatching it, unless it's listed with its
reason. `scripts/every_test_file_runs.mjs` fails on a test file no vitest project includes.
**The rendered-page checks run against the live site each morning** (`scripts/page_checks.py`,
the first step of `daily-monitor.yml`; the report's "The live pages, checked"): glued words,
content hidden until scripts run, headings, titles and canonicals, internal links, figures typed
into the copy with no date, a deadline still written as ahead after its day (`audit_passed_deadlines.py`,
in `pnpm check` too: write "a comment deadline of" or "comments closed", never "comments close"),
axe, phone widths, and the Playwright flows. `pnpm qa` runs them by
hand. Cloudflare's lookup check stands in front of `/perm-case-status?case=` for every scripted
browser, so on the live site the flow checks the same lookup through `/embed/case-status`.

---

## Rules every change follows

One line each. The reasons, and the incident behind each, are in the notes file named in brackets; most are also held by a test.

**Shipping**
- `pnpm check` before every push. After the push, read the Oracle run's Build step (`gh run list --workflow oracle-deploy.yml`): only a build prerenders pages, and a held push still builds ([ops](docs/notes/ops.md)).
- Before the first gate of a change to anything shared: `vitest run --bail=0`, one page using it loaded on the dev server (a server-only import passes every check), and the deploy's page checks on the changed pages: glued (`audit_glued_text.glued_pairs`), first screen (`node scripts/audit_first_screen.mjs <base> <paths>`), axe light and dark (`node scripts/audit_axe.mjs <base> <paths>`) and headings (`audit_headings.py --base <base> --also <paths>`) ([testing](docs/notes/testing.md)).
- In the day, cancel the push's held Oracle run once a `when=now` run is queued for the same commit ([ops](docs/notes/ops.md)).
- Deploy Convex before the site whenever a page starts reading a new Convex function; when Convex needs the new site first, deploy it once that release is live.
- A public Convex function the live site calls is never removed in the deploy that stops calling it: it stays as a thin alias until that site has been live a day (tabs opened before keep calling it) ([ops](docs/notes/ops.md), Dec 14).
- Run the suite under nvm's Node 24.22.1, the Mac's default (`PATH="$HOME/.nvm/versions/node/v24.22.1/bin:$PATH"` in a script): jsdom 30 needs it, and the server and CI run Node 24 too (the server 24.22.3).
- Check a rendered change on the dev server against production data, never by bulk-capturing production (795 page loads set off Under Attack Mode, Oct 11). The tunnel, both databases: `ssh -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -o ServerAliveCountMax=4 -fN -L 127.0.0.1:18081:127.0.0.1:8080 -L 127.0.0.1:18082:127.0.0.1:8082 permtracker`, then `DATABASE_URL=http://127.0.0.1:18081 DATABASE_LCA_URL=http://127.0.0.1:18082` and the server's read-only token as `DATABASE_AUTH_TOKEN`, read into a variable and never printed ([testing](docs/notes/testing.md)).
- A dev server can serve old modules: restart it before believing a render that contradicts the source. Its Turbopack cache fills the disk: stop it and `rm -rf .next/dev/cache` between long runs.
- A change under `scripts/oracle/` (nginx, `bin/`) reaches the server only by hand after the push: install the repo copy, `nginx -t` before a reload, sha1 equal to the repo ([ops](docs/notes/ops.md)).
- Every push builds against the live database, held for the night or not: batch daytime pushes (a 7:34 AM build stalled the site's reads beside a crawl, Dec 1) ([ops](docs/notes/ops.md)).
- A consent version bump ships its policy text on the site first, then Convex: the banner reads Convex, so the reverse asks people to accept wording /privacy doesn't carry yet ([app](docs/notes/app.md)).

**Data**
- A failed read is never "no record": throw so the page keeps its last good render, or name what couldn't be read (`softFail` in `src/lib/softRead.ts` for reads a page can live without) ([ops](docs/notes/ops.md)).
- A read a page can live without (chip counts) gets its own short deadline (`rows(sql, args, { deadlineMs })`) and answers uncounted past it ([ops](docs/notes/ops.md)).
- A case field whose Privacy Policy line names only the person's own use stays out of the assistant (`withoutPersonalOnlyDetails`), the client view (`clientCaseLinks.test.ts`) and the public figures (`caseFigures.ts`) ([app](docs/notes/app.md)).
- DOL's figures (its average, its months, the wage-request wait) are never typed into prose: `<DolNow />` and `src/lib/dolNow.ts`. Any figure typed into copy carries its date, or the staleness audit fails it.
- Each FLAG program has two sources and needs both: DOL's live service (pending cases, no wage) and the quarterly file (decided only, with the wage) ([data](docs/notes/data.md)).
- Discover a government file's address from the agency's own page, never build it. Respect robots.txt (`lib_gov_data.fetch` checks it) and never defeat a challenge: pages that refuse scripts are read in the owner's Chrome by the session timers.
- Freshness stamps and day keys are Eastern days (`lib_days.today_et()`, `et_date()`): the server's clock is UTC, so never `date.today()` or `time.localtime` in any script (`test_eastern_dates.py` reads them all; "Updated November 24" on the evening of the 23rd). A run that stops on its own cap or budget records `ok` and names it; a run that fails and carries on ends red ([ops](docs/notes/ops.md)).
- A case row's stored stamp is the day its status last changed: show it as "since", and "checked" only from the newest sweep (`src/lib/statusDates.ts`). A pass that re-asks DOL asks every open case in its band, never one status ([data](docs/notes/data.md)).
- Nothing may follow a script's `__main__` guard (`scripts/test_main_guard.py`).
- libSQL returns integers as strings: one normaliser on both sides of any diff.
- A statement naming `lca_cases` goes to the LCA database; never join it to a main-database table ([ops](docs/notes/ops.md)).
- Big reads through the tunnel go in bounded slug slices (`SLUG_WINDOWS` in `scripts/lib_db.py`).
- Time a query on the live database one statement at a time, the smallest window first, and stop at the first one over a second: a batch of year-wide scans stalled page reads for 22 seconds (Nov 10) ([ops](docs/notes/ops.md)).
- One rule per thing, never a copy: PERM deadlines `convex/lib/perm`, months `convex/lib/months.ts`, shares `formatShareOf` (`convex/lib/format.ts`), entity links `entityHref`, LIKE `src/lib/db/like.ts`, job codes `socGroup`, yearly wages `comparableWage` and `scripts/data/pay_periods.json`, slugs `entitySlug.ts` and `lib_slugs.py`, PERM wage requests waiting `permPending` and PERM-only counts `permScope` (`src/lib/db/pwdCases.ts`), Wilson intervals `convex/lib/wilson.ts` and `lib_wilson.py`, approval and denial rates `convex/lib/approval.ts` and `lib_shares.py` (over decisions, or over every outcome, named), day differences `daysBetween` and `lib_days.py`, every figure over people's reported timelines and consulate reports `scripts/lib_reported_summary.py` (Convex and pages read what it stores; `one-community-engine.test.ts`).

**Pages**
- A page answers its question on its first screen in 25 words or fewer, then offers one next step (an alert or a saved case), then everything else; its title is the phrase people search, and every figure names its source and day ([site](docs/notes/site.md)).
- JSX glues adjacent element text: `{" "}` between text siblings and inside every mapped item, table cell and `<th>`. The rendered audit (`scripts/audit_glued_text.py`) is the authority ([site](docs/notes/site.md)).
- A program or form name (H-1B, CW-1, I-140) never splits at its hyphen: typed page text sits in `<KeepWhole>` (`scripts/keep_whole_codemod.mjs` writes it, `program-names-kept-whole.test.ts` holds it), and a part printing text from data passes it through `keepWhole()`.
- Server files import icons from `@phosphor-icons/react/ssr`. Arrows and sort marks are Phosphor icons, never typed glyphs.
- Never `fetchQuery` from `convex/nextjs` on a public page: use `queryStatic` (`src/lib/convexStatic.ts`), or the route turns dynamic.
- No `AbortSignal.any` in browser code (Chrome 109).
- Motion's `initial` is written into the server's HTML: nothing above the fold may start hidden (the `ssr` vitest project and `audit_ssr_visibility.py` check it).
- A `loading.tsx` renders the page's own loading component, and prerendered pages have none. A public `[param]` route needs `generateStaticParams`,
  except a page that reads `searchParams`: it declares nothing static (a 500 on every request in production; `query-pages-render-per-request.test.ts`).
- A `route.ts` exports handler names only. `robots: undefined` drops the root's robots tag.
- WCAG 2.1 AA, public text 14px or more, 44px tap targets, sentence case. Lime is the action and the picked option; a figure card's lime fill marks only where DOL is now or the reader's own figure, a total takes the ink card (`lime-figures-mark-now-or-you.test.ts`); text on paper uses the `-ink` tokens ([DESIGN_SYSTEM](docs/DESIGN_SYSTEM.md)).
- A signed-in part that shows a client detail (a name, an employer on a client's case, a case or receipt number, an email) marks it `data-private`, so the screen-sharing mask blurs it (`privacy-mask-surfaces.test.ts`).
- A grid holding form controls needs `grid-cols-1 [&>*]:min-w-0`; `sr-only` goes on a wrapper, never a `<table>`; a table that scrolls sideways is a `ScrollBox`.
- A social card never carries a live figure (`"mask": "figures"` in `scripts/page-cards.json`), and every public page names its card through `withSocialCard`.
- A client component's props are page weight: they travel whole in the page's data. Pack big arrays and round floats (the receipt blocks chart's points were 181 KB; the 1.5 MB budget counts them) ([ops](docs/notes/ops.md)).
- A route that changes its answer keeps answering tabs opened before the change, in a form they can show: a 410 that says reload (`olderPageRefusal`, `src/lib/lists/serveList.ts`) ([ops](docs/notes/ops.md)).
- A change to a box many pages share (the case box, the header, the footer, a list's header) gets `node scripts/phone_sweep.mjs <dev server> <a page carrying it>` through `solo-headless.sh` before the push: the deploy runs that sweep and `pnpm check` can't ([testing](docs/notes/testing.md)).
- "Searchable" is the whole list, and anything people clearly want gets it unasked: the results page (SERP, SEO), a title and description worth the click and true, the searched phrase in the title, H1 and first sentence, an answer an assistant can quote (AEO, GEO), local SEO where a place has its own data, structured data and metadata, the sitemap, llms.txt and robots, the site's own search and question list, internal links both ways, and a next step that brings the reader back. An item that doesn't fit is named with why ([seo](docs/notes/seo.md), Dec 28 and 30).
- A new public page goes in the page record (`src/lib/pageRecord.ts`: the sitemap, llms.txt and `scripts/known-routes.json`, then `-u` on `page-lists-unchanged.test.ts`), the search palette, `scripts/data/page_routes.json` (with the question only it answers) and the rail or menus, with one name in `src/lib/siteMap.ts` that its H1 holds (`audit_headings.py`); a page reached only from its parent goes in `scripts/data/child_pages.json` (`every-page-reachable.test.ts`). It needs its sitemap date (`node scripts/page_dates.mjs`, once the page is committed), and a page that prints the sweep's figures joins `src/app/api/revalidate-sweep/paths.ts`. A new sitemap family needs `sitemap.xml` resubmitted in Search Console the same day ([seo](docs/notes/seo.md)).

**Email and alerts**
- Every send goes through `sendOrQueue` (Resend returns `{error}`, it never throws). A new sending path claims its line in the ledger in `convex/caseAlerts.ts`; limits live once in `convex/lib/alertBudgets.ts` ([email](docs/notes/email.md)).
- Every rating box counts on one tap (the alert link, `POST /review/tap`, `tapFromApp`), and a review written after replaces that entry (`supersedeRatings`) ([email](docs/notes/email.md)).
- Charge a budget before the side effect it guards: a refusal leaves no trace of a success.
- Mail to the owner's inboxes goes through the Cloudflare mail Worker; sign-in codes stay on Resend.
- Every email has its way out (one-click and `/prefs` for subscriber mail, Settings for account mail). Times in emails are Eastern; `email-voice.test.ts` holds the words.
- A new alert kind: the typecheck names most surfaces, but not the emailed-link relay in nginx, next.config's rewrite or permtracker-defend's SECTION_NEVER ([email](docs/notes/email.md), Nov 26).
- A reserved value in a shared table (`blockAlerts`' `DAILY`): every reader of the table names it or leaves it out, each with a test (the API listed it as a block, Dec 1) ([email](docs/notes/email.md)).

**Words**
- Other trackers are named only on `/compare`; everywhere else they're "a third party" ([business](docs/notes/business.md)).
- No possessive on a name DOL prints ("cases at", "the page for", never `${name}'s`; `no-possessive-on-names.test.ts`). A program name in hand-typed copy goes through `<KeepWhole>` (`src/lib/programNames.ts`); the phone sweep's `split=` names a missed one.
- No comment names the owner or quotes a chat; a comment states the rule.
- Nothing to say, say nothing: no volunteered "no change", "nothing new", "all clear" lines in emails, pages, cards or bot messages; a direct answer (a lookup, /today) and an empty state that invites an action stay.

## The notes: where the history lives, and where a lesson goes

`docs/notes/` holds everything that used to be in this file (753 KB until Nov 7 2026), word for word, one file per area.
It's gitignored since Nov 9 2026 (the repository is public), so it lives on the owner's machine only.
**Before working in an area, read the part of its notes file that names what you're touching**: grep the folder for the
file, table, route or function first (`grep -rn "queryStatic" docs/notes/`). A pointer anywhere that says "see
v2/CLAUDE.md, section X" means the section headed X in that folder.

| area | file |
|---|---|
| DOL, USCIS and State sources, the ingests, the corpus | [data.md](docs/notes/data.md) |
| estimates, backtests, the scorecard | [estimates.md](docs/notes/estimates.md) |
| the server, deploys, the front door, monitoring, costs | [ops.md](docs/notes/ops.md) |
| public pages, layout, pictures, copy | [site.md](docs/notes/site.md) |
| sitemaps, Search Console, titles, structured data | [seo.md](docs/notes/seo.md) |
| email, alerts, the digest, reviews | [email.md](docs/notes/email.md) |
| the signed-in app, the chat, the API, the extension | [app.md](docs/notes/app.md) |
| tests, CI, gates, tools | [testing.md](docs/notes/testing.md) |
| security, legal, rivals | [business.md](docs/notes/business.md) |
| what changed, day by day | [timeline.md](docs/notes/timeline.md) |

**Recording a lesson:** the detail goes at the end of its area's notes file under a dated heading
(`## Nov 7 2026: <what happened>`), and one short entry for the day goes in `timeline.md`. Only a rule every change must
follow gets a line in "Rules every change follows" above. Nothing else goes in this file: `scripts/test_instruction_size.py`
fails CI when it passes 40 KB.

## Reference (moved word for word to [dev-reference](docs/notes/dev-reference.md), Dec 20 2026)

Read the part you touch first. The rules that bite most often, in one line each:
- All PERM deadline, validation and cascade logic lives in `convex/lib/perm` (the app imports `@/lib/perm`); never
  recreate it. Derive expected values in tests by reading the calculator.
- Dates are ISO strings (`YYYY-MM-DD`); never store `Date` objects. Patching a field to `undefined` deletes it.
- `pnpm typecheck` runs all five typecheckers; anything under `convex/` must pass Convex's own config (ES2021).
- Resend returns `{error}` and never throws: send only through `sendEmailWithRetry` / `sendOrQueue`.
- A public endpoint's mutation is an `internalMutation`, with a global budget and cheap guards first; GET never mutates.
- `ctx.scheduler.runAfter` discards return values: batched work reschedules itself.
- No dense `??` chains (the SWC minifier drops them in production); `toast` from `@/lib/toast`; PostHog only via
  `@/lib/analytics`, initialised in `src/instrumentation-client.ts`.
- Convex code: read `convex/_generated/ai/guidelines.md` first.

<!-- BEGIN:convex-agent-rules -->

## This is NOT the Convex you know

<!-- prettier-ignore -->
This version of Convex may differ from your training data: APIs, conventions and
recommended components may all have changed. Before writing any Convex code,
read `node_modules/convex/docs/what-to-use-when.md` first, then the relevant
guide in `node_modules/convex/docs/`. They match the installed version.

`node_modules/convex/docs/index.md` lists every page.

`npx convex dev` adds this block back if it's removed, so commit it with your
work.

<!-- To turn this off, run npx convex ai-files disable. -->
<!-- END:convex-agent-rules -->
