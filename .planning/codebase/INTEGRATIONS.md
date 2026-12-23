# External Integrations

**Last checked:** 2026-12-23, against the code. Only the names of environment variables appear here, never values.

## At a glance

| Service | Used for | Where in the code |
|---|---|---|
| Convex | Accounts, cases, alerts, scheduled jobs | `v2/convex/` |
| libSQL (`sqld`, on our server) | Public government data | `v2/src/lib/db/client.ts`, `v2/scripts/lib_db.py` |
| Cloudflare | DNS, tunnel, page cache, firewall, Turnstile, R2 backups, the mail Worker | `v2/scripts/oracle/`, `v2/workers/mail/` |
| Google Gemini, Groq, OpenRouter | The assistant's models | `v2/src/lib/ai/providers.ts` |
| Google Gemini embeddings | Knowledge search | `v2/convex/lib/rag/index.ts` |
| Tavily, Brave | The assistant's web search | `v2/convex/webSearch.ts` |
| Resend | Outgoing email, inbound webhook | `v2/convex/lib/email.ts`, `v2/convex/http.ts` |
| Web Push | Browser notifications | `v2/convex/pushNotifications.ts` |
| Telegram | The bot and Telegram alerts | `v2/convex/telegram*.ts` |
| Google OAuth and Calendar | Sign-in, calendar sync | `v2/convex/auth.ts`, `v2/convex/googleCalendarActions.ts` |
| Sentry | Errors | `v2/sentry.*.config.ts`, `v2/convex/sentryReportAction.ts` |
| PostHog, Google Analytics, Ahrefs analytics | Usage figures | `v2/src/instrumentation-client.ts`, `v2/src/app/layout.tsx` |
| USCIS Case Status API | A receipt's status | `v2/src/lib/uscis/torchClient.ts` |
| DOL, USCIS, State, EOIR, ICE, CBP and others | Public data files and pages | `v2/scripts/ingest_*.py` |

## AI

`src/lib/ai/providers.ts` tries five models in order and moves on when one fails:

1. Gemini 2.5 Flash
2. Gemini 3.5 Flash Lite
3. Gemini 3.6 Flash
4. GPT-OSS 120B on Groq (short conversations only)
5. Nemotron 3.5 Super on OpenRouter

`src/lib/ai/summarize.ts` shortens long conversations: GPT-OSS 20B on Groq pulls out the
facts, then Gemini 3.5 Flash Lite writes the summary, with GPT-OSS 120B behind it. A turn takes at most 10 steps and 8,000 output
tokens (`src/lib/ai/limits.ts`). `scripts/check_chat_models.py` asks each model daily, because free models are retired.

- **Knowledge search:** `gemini-embedding-001`, 3,072 dimensions, over the texts in `convex/lib/rag/`
- **Web search:** Tavily first (30 a day), then Brave (60 a day), counted in the `apiUsage` table, with 15 searches a day
  for each account

## Email

- Every send goes through `sendOrQueue` in `convex/lib/email.ts`. It checks the day's budget, sends, records the count
  and queues a send that failed for a reason that can pass. Resend returns `{ error }`; it doesn't throw.
- Sign-in codes (`ResendOTP.ts`, `ResendPasswordReset.ts`) send directly and are never queued.
- Budgets live in `convex/lib/alertBudgets.ts` and `convex/lib/emailLimits.ts`.
- Templates are in `src/emails/` (React Email).
- Mail to the owner goes through the Cloudflare mail Worker (`workers/mail/`), which also receives inbound mail and posts
  it to `/inbound-email`. Resend's webhook posts to `/resend-inbound`.

## Alerts on other channels

- **Web push:** `convex/pushNotifications.ts` and the `*PushAlerts.ts` files, with VAPID keys. The service worker is
  `src/app/sw.ts`.
- **Telegram:** `telegramSetup.ts` sets the webhook and command menu once a day, `telegramLookup.ts` answers and
  `telegramSend.ts` sends.
- **Webhooks for API users:** `webhookSweeps.ts`, `webhookDelivery.ts`, `webhooks.ts`.
- **Calendar feeds:** `/cal/` on Convex (`calendarFeeds.ts`).

## Google

- **Sign-in:** the Google provider in `convex/auth.ts` (`AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`). An address Google hasn't
  verified is refused.
- **Sign-in window:** with `NEXT_PUBLIC_GOOGLE_WINDOW=on` at build, a computer signs in in a window of its own that ends at
  `/api/google/window` (`src/lib/auth/googleWindow.ts`); phones, installed apps and a blocked window keep the redirect.
- **Calendar:** a separate OAuth client. `/api/google/connect`, `/callback` and `/disconnect` handle the connection;
  tokens are encrypted before they're stored (`convex/lib/crypto.ts`).

## Public data

The site's government figures come from the agencies' own files, pages and services. `scripts/` holds 67 `ingest_*.py`
files. `scripts/data/table_retention.json` names every stored table and how long its rows are kept (150 entries).
`scripts/lib_gov_data.py` does the fetching and respects robots.txt.

They run in three places:

- the server's timers (`permtracker-sweep@*`, `permtracker-uscis@*`)
- GitHub workflows
- by hand, for pages that refuse scripts

Each run is recorded in `ingest_runs`, and `scripts/check_ingest_health.py` flags a source that stops arriving.

## What we offer other sites

| Surface | Address | Code |
|---|---|---|
| Public API | `/v1/*`, described at `/v1/openapi.json` | `src/app/v1/`, `src/lib/api/` |
| MCP server | `/mcp` (17 tools) | `src/app/mcp/route.ts`, `src/lib/api/mcpTools.ts` |
| Embeds | `/embed/*` | `src/lib/embeds.ts` |
| Badges | `/badge/*` | `src/app/badge/` |
| Open data files | `/open-data/*` | `src/app/(site)/(public)/open-data/` |
| Feeds | `/feed.xml`, `/policy-changes/feed.xml` | `src/app/` |
| SDKs | npm and Python packages | `sdk/`, `sdk-python/` |
| Browser extension | | `extension/` |

The API works without a key at 60 calls a minute for each address (`src/lib/api/keyless.ts`). A key belongs to an
account (`convex/apiKeys.ts`). [`v2/docs/API.md`](../../v2/docs/API.md) is the reference.

## Convex HTTP routes

`convex/http.ts` answers 89 fixed paths plus `/cal/`: confirming and stopping each kind of alert, `/prefs`, the timeline
and consulate report forms, reviews, the contact form, inbound mail, and the routes the server's jobs call with a
secret. On permtracker.app nginx relays the emailed links and the forms (`/c/*`); `next.config.ts` holds the same
rewrites as a fallback and for local work.

## Watching and analytics

- **Sentry:** the server and edge configs sample 10% of traces in production. `src/lib/sentryBudget.ts` caps what one
  process sends in an hour, and `sentryRedact.ts` removes private values. Convex reports through
  `convex/sentryReportAction.ts`.
- **PostHog:** started only in `src/instrumentation-client.ts` and called only through `@/lib/analytics`. Some events are
  sampled and carry `sampled_one_in` (`src/lib/analyticsSample.ts`), so multiply before reading a count.
- **Server health:** `permtracker-health` writes `perm_docs['server_health']`. Convex's `server-watch` job reads it from
  outside the server.

## Environment variables

**Convex** (`npx convex env list` shows what's set):

- Sign-in and security: `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `OAUTH_ENCRYPTION_KEY`, `TURNSTILE_SECRET_KEY`,
  `IP_HASH_SECRET`, `UNSUBSCRIBE_SECRET`, `API_SERVER_SECRET`
- Email: `AUTH_RESEND_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `INBOUND_EMAIL_SECRET`, `EMAIL_DAILY_LIMIT`,
  `OWNER_MAIL_URL`, `OWNER_MAIL_KEY`, `ADMIN_EMAIL`, `SECURITY_ALERT_EMAIL`
- Channels: `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`,
  `NTFY_TOPIC`
- Services: `GOOGLE_CALENDAR_CLIENT_ID`, `GOOGLE_CALENDAR_CLIENT_SECRET`, `TAVILY_API_KEY`, `BRAVE_API_KEY`,
  `SENTRY_DSN`, `DATABASE_URL`, `DATABASE_AUTH_TOKEN`
- Feature switches: names ending in `_OPEN` or `_ROAD`, and a few others. Each is off until it's set.

**The site** (the server's env file, `.env.local` on a developer's machine):

- Convex: `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`
- Data: `DATABASE_URL`, `DATABASE_LCA_URL`, `DATABASE_SEARCH_URL`, `DATABASE_AUTH_TOKEN`, and the `_LOCAL_PATH` forms that
  read a file directly
- AI: `GOOGLE_GENERATIVE_AI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`
- Watching: `NEXT_PUBLIC_SENTRY_DSN`, `SENTRY_DSN`, `NEXT_PUBLIC_POSTHOG_KEY`, `NEXT_PUBLIC_POSTHOG_HOST`,
  `NEXT_PUBLIC_GA4_ID`
- Shared with other parts: `API_SERVER_SECRET`, `REVALIDATE_SECRET`, `CRON_SECRET`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`,
  `NEXT_PUBLIC_VAPID_PUBLIC_KEY`
- USCIS: `USCIS_ENV`, `USCIS_CLIENT_ID`, `USCIS_CLIENT_SECRET`

`v2/.env.example` lists every name the site and Convex read, with what each is for. A new `process.env` name goes there too.
