# Architecture

**Last checked:** 2026-12-23, against the code. Counts are of tracked files on that day.

## The shape of it

PERM Tracker is one Next.js site with two kinds of data behind it, kept apart on purpose:

- **People's data** (accounts, cases, alerts, chats) lives in **Convex**, which has sign-in in front of it.
- **Public government data** (DOL, USCIS, State and others) lives in **libSQL databases on our own server**. Nothing
  about a user goes there.

```mermaid
graph TD
    Visitor --> CF["Cloudflare: DNS, firewall, page cache"]
    CF -->|tunnel| NGINX["nginx on the server"]
    NGINX --> WEB["Next.js: the live slot, two copies"]
    WEB --> MAIN["sqld: main database"]
    WEB --> LCA["sqld: LCA filings"]
    WEB --> IDX["SQLite file: case index"]
    WEB --> CONVEX["Convex: accounts, cases, alerts"]
    Visitor -->|"signed-in pages, live connection"| CONVEX
    NGINX -->|"emailed links and forms"| CONVEX
    JOBS["Server timers and GitHub workflows"] --> MAIN
    JOBS --> LCA
    CONVEX --> OUT["Email, push, Telegram, webhooks"]
```

## The server

One Oracle Arm server. The runbook is [`v2/scripts/oracle/README.md`](../../v2/scripts/oracle/README.md).

| Piece | Detail |
|---|---|
| Way in | A Cloudflare Tunnel. The server dials out and no web port is open |
| Front door | nginx on `127.0.0.1:8081`: limits per address, page cache rules, the analytics and form relays |
| Website | Two slots, `blue` (3001 and 3011) and `green` (3002 and 3012). One is live with two copies; the other is the rollback |
| Main database | `sqld` on 8080 |
| LCA database | `sqld` on 8082, holding `lca_cases`, `lca_cases_history`, `lca_cases_years` and `lca_cases_profile` |
| Case index | A SQLite file, `/srv/permtracker/db-search/search.db`, with the `case_search`, `lca_search` and `uscis_receipts` tables |
| Jobs | systemd timers: `permtracker-sweep@*` (DOL case checks), `permtracker-uscis@*` (other sources), `permtracker-cron@*` (site routes and workflow starts) |
| Watching | health every 10 minutes, a watchdog every 2, an alarm every 5 |
| Backups | a database dump and a sealed copy of the server nightly, plus disk copies |

`src/lib/db/lcaRoute.ts` decides which database a statement goes to. `scripts/lib_db.py` applies the same rule, and both
are held to `scripts/fixtures/lca_routing.json`. A statement can't join `lca_cases` to a table in the main database.

## Shipping

- **Site:** a push to `main` runs `oracle-deploy.yml`. It builds, waits for the tests, starts the release on the idle
  slot, checks it answers, then points nginx at it. It goes live in the 1 to 5 AM Eastern window unless it's started with
  `when=now`.
- **Convex:** `pnpm convex:deploy`, by hand, once GitHub's suite is green. The script refuses a commit that's unclean,
  unpushed or untested.
- When a page reads a new Convex function, Convex goes first.

## Layers

| Layer | Where | Does |
|---|---|---|
| Pages | `src/app/` | 214 pages and 172 route handlers |
| Components | `src/components/` | UI by feature |
| Site logic | `src/lib/` | Reads, search, API, formatting |
| Public-data reads | `src/lib/db/` | One client, a file per subject |
| Backend | `convex/` | Queries, mutations, actions, HTTP routes, jobs |
| Rules | `convex/lib/perm/` | Every deadline, validation and calculation |
| Data scripts | `scripts/` | Fetch, load, summarize, audit |

The immigration rules live once, in `convex/lib/perm/`. The site imports them through `@/lib/perm`.

## The page groups

- **`(site)/(public)`**, 168 pages: prerendered or cached. The header and footer come from `(site)/layout.tsx`, which
  this group shares with sign-in. These pages open no Convex connection by default.
- **`(site)/(auth)`**, 3 pages: sign in, sign up, reset.
- **`(authenticated)`**, 14 pages: dashboard, cases, calendar, timeline, notifications, settings, admin. The layout adds
  Convex, the session timeout, onboarding, the assistant and the privacy mask.
- **`embed/`**: tools other sites frame.
- **`share/`, `start/`, `~offline/`**: a shared recruitment page, the installed app's opening page and the offline page.

`src/proxy.ts` runs before pages. It sends signed-out people from the app's sections to sign-in, sends signed-in people
away from the sign-in pages, and refuses sign-in posts that fail its checks.

## Data flows

### A public page

1. Cloudflare answers from its cache when it can.
2. Otherwise nginx passes the request to a copy of the site, which answers from its page cache or renders.
3. A render reads through `rows()` in `src/lib/db/client.ts`, which limits how many reads run at once and retries what
   can pass. On the server it reads the database file directly when `DATABASE_LOCAL_PATH` is set
   (`src/lib/db/localReads.ts`), and through `sqld` otherwise. `src/lib/privacy/withheld.ts` masks withheld names on
   every read.
4. A read that fails throws, so the page keeps its last good render. A part the page can live without uses `softFail`
   (`src/lib/softRead.ts`).
5. After a data job, the job calls an `/api/revalidate-*` route, and the pages that show those figures are made again.

Pages read Convex on the server through `queryStatic` (`src/lib/convexStatic.ts`); `fetchQuery` would make the route
dynamic.

### A case

1. The form checks dates with `@/lib/perm` as they're typed, and `applyCascade` fills in the dates that follow.
2. `cases.create` or `cases.update` in `convex/cases.ts` checks the account, the limits, the text lengths and the same
   rules again.
3. The change is written, logged to `auditLogs` and, when it applies, sent to Google Calendar.
4. Open pages update by themselves through `useQuery`.

### Sign-in

Convex Auth with Google, or an email and password. New accounts and password resets need a Turnstile pass
(`convex/turnstile.ts`) and an emailed code. Google and password sign-ins with one address share one account. New
passwords are hashed with PBKDF2; an older Scrypt hash is upgraded when its owner signs in
(`convex/lib/passwordHash.ts`). A session signs out after 30 minutes without activity, with a warning 2 minutes before.

### Alerts

1. A sweep on the server records what changed in the main database.
2. Convex jobs read those changes and match them to the people following each case, employer, block, month or form.
3. A message goes out by email, push, Telegram or webhook. `alertOutbox` bundles the emails that can wait, and
   `sendOrQueue` holds the day's budget.

### The assistant

1. `POST /api/chat` checks the address's limit, the session and the account's quota (`convex/chatQuota.ts`).
2. `src/lib/ai/providers.ts` tries five models in order.
3. Tools are defined in `src/lib/ai/tools.ts` and run by `src/app/api/chat/create-tools.ts`. Each is `autonomous`,
   `confirm` or `destructive` (`src/lib/ai/tool-permissions.ts`); a destructive one always asks first.
4. Long conversations are compacted (`compaction.ts`, `summarize.ts`).

### Search

`/case-search` and `src/lib/search/` cover cases and 67 record sets (`src/lib/search/recordSets.ts`). A record set names
its table, columns, filters and sorts, and one engine serves the page, the API and the MCP server.

## Convex

- 103 tables in `convex/schema.ts`, plus Convex Auth's own and two components (RAG and the rate limiter)
- 58 scheduled jobs in `convex/crons.ts`
- 89 fixed HTTP paths in `convex/http.ts`, plus `/cal/`

| Tables | Hold |
|---|---|
| `users`, `userProfiles`, `policyConsents` | Accounts, settings, what each person accepted |
| `cases`, `userCaseOrder`, `timelinePreferences`, `jobDescriptionTemplates`, `clientCaseLinks` | Cases and how they're shown or shared |
| `recruitmentApplicants`, `recruitmentShares`, `reminderRecipients` | Recruitment and extra people reminded |
| `conversations`, `conversationMessages`, `chatConfirmations`, `toolCache` | The assistant |
| `notifications`, `auditLogs`, `systemErrors` | Notices, the change log, errors |
| `caseStatusAlerts`, `employerAlerts`, `bulletinAlerts`, `dolQueueAlerts`, `blockAlerts`, `monthAlerts`, `postedAlerts`, `policyAlerts`, `uscisWatches` | Email alerts |
| `*PushAlerts`, `telegram*` | The same alerts on other channels |
| `alertOutbox`, `emailDays`, `emailRetries`, `confirmationQueue`, `alertRecipients` | Sending and its budgets |
| `uscisReceipts`, `uscisReceiptSteps`, `uscisTypedReceipts`, `uscisAccountReads` | USCIS receipts people gave us |
| `communityTimelines`, `consularReports`, `siteReviews` | What visitors share |
| `apiAccounts`, `apiKeys`, `webhookEndpoints`, `webhookDeliveries` | The public API |
| `rateLimits`, `abuseBlocklist`, `turnstilePasses`, `authOutcomes` | Protection |

## Public data

`scripts/data/table_retention.json` is the list of stored tables, with 150 entries. The main families:

- **DOL:** `perm_cases`, `perm_case_status`, `perm_case_events`, `pwd_cases`, `pwd_case_status`, `seasonal_cases`,
  `lca_cases`
- **Employers and firms:** `perm_entities`, `sponsor_index`, `firm_ranks`, `h1b_employer_ranks`
- **USCIS:** `uscis_quarterly_figures`, `uscis_posted_times`, `uscis_sample_cases`, `uscis_chart_months`
- **State:** `visa_bulletins`, `visa_issuances`, `visa_refusals`, `visa_wait_times`
- **Enforcement and labor:** `warn_notices`, `whd_cases`, `debarments`, `osha_inspections`
- **People's reports, combined:** `reported_cases`, `reported_steps`, `reported_summary`
- **Ready-made answers:** `perm_docs`, a table of stored documents that pages read whole

## Cross-cutting rules

- **Authorization:** `getCurrentUserId`, `getCurrentUserIdOrNull` and `verifyOwnership` in `convex/lib/auth.ts`; admin
  checks in `convex/lib/admin.ts`. Routes the server calls check a shared secret.
- **Limits:** nginx per address, `convex/rateLimitConfig.ts` per account, `convex/lib/rateLimit.ts` for sign-in,
  `convex/lib/alertBudgets.ts` for email.
- **Errors:** `handleOperationError` in the browser and `recordError` in Convex. Both reach Sentry.
- **Change log:** `logCreate`, `logUpdate` and `logDelete` in `convex/lib/audit.ts`.
- **Encryption:** `convex/lib/crypto.ts` encrypts Google tokens and FEINs before they're stored.
- **State in the browser:** Convex queries for server data, the address bar for filters, React state and context for the
  rest. There's no state library.
