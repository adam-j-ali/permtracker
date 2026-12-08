# CLAUDE.md - PERM Tracker

**Status:** Production | **Version:** 2.0.0 | **Last Updated:** 2026-11-07

**Private notes stay on this machine** (owner, Nov 9 2026): `CLAUDE.local.md` (the private standing decisions),
`v2/docs/notes/` and `.planning/` (all but `codebase/` and `github-audit-history.md`) are gitignored, because the
repository is public. Anything about money, the company, rivals, outreach or a named person goes in one of them, never
in a tracked file, a comment or a commit message.

This file and [v2/CLAUDE.md](v2/CLAUDE.md) load into every session, so both hold only what every session needs. The
history, the evidence and every dated lesson (972 KB until Nov 7 2026) moved word for word to
[`v2/docs/notes/`](v2/docs/notes/README.md), one file per area. **Before working in an area, read its notes file, or grep
the folder for the file, table, route or word you're touching.** A pointer anywhere that says "see v2/CLAUDE.md,
section X" or "Detailed in v2/CLAUDE.md under X" means the section headed X in that folder
(`grep -rn "^## X" v2/docs/notes/`).

**Where a new note goes** (every session, so this file stays small; `v2/scripts/test_instruction_size.py` fails CI when
either CLAUDE.md passes its limit):
- a lesson, with its evidence: the end of its area's notes file, under a dated heading;
- a one-line summary of the day's work: the end of `v2/docs/notes/timeline.md`;
- a standing decision of the owner's: one line under "Standing decisions" below, dated, with the reasons in the notes;
- a rule every change must follow: one line in v2/CLAUDE.md's "Rules every change follows".

> The codebase-map table below is a dated snapshot (2026-02-21). STACK.md's versions and TESTING.md's counts were
> read again on 2026-11-29; the rest is orientation. The suite's current counts are in `v2/CLAUDE.md`'s Commands table
> (`pnpm test:run`).

## Production URLs

- **Frontend:** https://permtracker.app
- **Convex Dashboard:** https://dashboard.convex.dev

## Documentation

| Topic | File |
|-------|------|
| **Developer Guide (PRIMARY)** | [v2/CLAUDE.md](v2/CLAUDE.md) |
| **API Reference** | [v2/docs/API.md](v2/docs/API.md) |
| Design System (look, motion, gates) | [v2/docs/DESIGN_SYSTEM.md](v2/docs/DESIGN_SYSTEM.md) |
| PERM Workflow (canonical) | [perm_flow.md](perm_flow.md) |
| Testing Guide | [v2/TEST_README.md](v2/TEST_README.md) |
| **Codebase Map (7 docs)** | [.planning/codebase/](.planning/codebase/) |
| Planning & Roadmap | [.planning/](.planning/) |
| **History and lessons, by area** | [v2/docs/notes/](v2/docs/notes/README.md) |

**See [v2/CLAUDE.md](v2/CLAUDE.md) for Quick Start, commands, patterns, and all developer docs.**

---

## Codebase Map

Deep-dive documentation in `.planning/codebase/` (3,946 lines, written 2026-02-21; versions and counts 2026-11-29). **Read these before making significant changes.**

| Document | Lines | What It Covers | When To Read |
|----------|-------|----------------|--------------|
| [STACK.md](.planning/codebase/STACK.md) | 317 | All dependencies with versions, config files inventory, runtime details, CI/CD, pnpm overrides, version compatibility notes | Adding/upgrading dependencies, debugging build issues |
| [INTEGRATIONS.md](.planning/codebase/INTEGRATIONS.md) | 459 | Every external API (AI, email, push, calendar, search, Sentry), env vars inventory, webhook flows, auth providers, sequence diagrams | Working with external services, adding integrations, env var questions |
| [ARCHITECTURE.md](.planning/codebase/ARCHITECTURE.md) | 595 | System architecture with Mermaid diagrams, data flows (case CRUD, auth, AI chat, notifications), state management, API layer, database tables, dependency graph | Understanding how systems connect, planning new features, debugging data flow |
| [STRUCTURE.md](.planning/codebase/STRUCTURE.md) | 720 | Every directory and file with descriptions, naming conventions, import patterns, barrel exports, module boundaries, where to add new code | Finding files, understanding organization, adding new features |
| [CONVENTIONS.md](.planning/codebase/CONVENTIONS.md) | 580 | TypeScript patterns, React patterns, Convex patterns, error handling, date protocol, form patterns, CSS/styling, naming rules, anti-patterns with examples | Writing new code, code review, understanding project patterns |
| [TESTING.md](.planning/codebase/TESTING.md) | 806 | The Feb 21 test inventory, Vitest config (5 projects), test utilities inventory, mocking patterns, coverage setup, flaky tests, factory patterns | Writing tests, debugging test failures, understanding test infrastructure |
| [CONCERNS.md](.planning/codebase/CONCERNS.md) | 423 | Risk matrix, tech debt (SWC bug, disabled React Compiler), dead code audit, security concerns, performance bottlenecks, dependency vulnerabilities, prioritized recommendations | Before refactoring, sprint planning, addressing tech debt |

---

## Deployment

The site runs on an Oracle server behind Cloudflare (since Sep 28 2026; runbook
[`v2/scripts/oracle/README.md`](v2/scripts/oracle/README.md)). Vercel is retired.

- **Site:** a push to `main` runs `Oracle build and deploy`. It builds at once, and
  goes live only in the 1 to 5 AM Eastern window (the server's 2 AM run ships main
  when the site changed; `gh workflow run oracle-deploy.yml -f when=now` for an
  urgent fix). Every deploy empties the page cache, so they're batched.
- **Convex:** `pnpm convex:deploy` from `v2/`, by hand, once GitHub's suite is green: it refuses an
  unclean, unpushed or untested commit and records the commit it deployed (`DEPLOYED_COMMIT`; rollback in
  `v2/scripts/oracle/README.md`).

### Project Names (avoid confusion)

| Service | Name | Notes |
|---------|------|-------|
| GitHub repo | `adam-j-ali/permtracker` (public) | Since Nov 7 2026 |
| Local folder | `perm-tracker/v2/` | All code lives in `v2/` |
| Oracle server | `ssh permtracker` | the site, the database (sqld), nginx, the timers |
| Cloudflare | `permtracker.app` zone | DNS, the tunnel `permtracker-oracle`, R2 backups, the mail Worker |
| Convex prod | See `.env.local` | `pnpm convex:deploy` from `v2/` |
| Convex dev | See `.env.local` | `npx convex dev` from `v2/` |

**Always run commands from `v2/` directory.** Claude is always launched from `v2/`.

---

## Standing decisions (the owner's; never re-ask)

Each was decided once and holds until the owner changes it. The reasons are in the notes (grep the words).

**Shipping and the server**
- Push to `main` once `pnpm check` passes; the site ships only in the 1 to 5 AM ET night run, `-f when=now` for an urgent fix; Convex deploys once GitHub's suite is green (Oct 8, Oct 18).
- Off-site backups stay inside R2's free 10 GB: the newest 8 copies (4 of the LCA database) and the newest month's first (Dec 7; 8 and 2 months from Nov 23, 15 and 3 before).
- The disk is 150 GB of Oracle's free 200 on purpose: the other 50 GB is a second free server (Sep 28; built Nov 25 as an AMD micro, since the account's Arm limit is 2 cores in total). The server's Oracle identity holds `manage all-resources in tenancy` (Oct 13).
- The server's alarms go by email and to the owner's phone, never by phone alone; the Mac's go to the phone (Oct 10; the phone added Nov 23). The database RAM lock is retired (Oct 29).
- Limits are lax and broad, set from measurements: performance, experience and SEO first (Sep 29).
- Where every alert goes is one list, `scripts/data/alert_routes.json`, read by every sender and shown at /admin#monitor: phone and email for what needs the owner, the morning report for a one-off failure the next run fixes, the admin page only for the defense acting on a scraper (Nov 23).
- Search Console's page requests go with each release, the morning after it's live, never held to the end of a plan; a new sitemap family is still resubmitted the same day (Nov 23).
- The automatic defense acts at 5 people shown the busy page in 10 minutes, and a full app 3 minutes running still acts with nobody refused (Oct 3, Oct 5).
- Meta's AI crawler, Perplexity, ClaudeBot and Applebot read at 30 pages a minute; people's AI assistants have their own room at the front door (Oct 2 to Oct 22).
- Sign-in has no Cloudflare check; sign-up and password reset keep one (Oct 23).
- Cloudflare Web Analytics stays off; never ask again (Oct 25, Oct 26).
- Analytics: PostHog sends fewer events rather than paying (Nov 4): clicks, web vitals and the two came-into-view events from one page load in four, no automatic field-change or form-submit events (Nov 5, Dec 1); click text masked in the app (Oct 12).
- The chat stays on Gemini's free tier, as the Privacy Policy discloses, with OpenRouter as its last fallback (Oct 29, Nov 5).

**What the site says and shows**
- English only: translated pages answer 308 to their English pages (Oct 29, Oct 31). No DACA section (Oct 24).
- `/compare` is the one page that names other trackers; everywhere else they're "a third party" (Oct 27).
- The company's legal name appears only where the law needs a party (the Terms, the Privacy Policy, the API terms, the Organization's `legalName`); everywhere else it's PERM Tracker (Oct 31).
- Official data stays available with caveats: a wage that can't be pay for its unit is shown as DOL printed it, with a note, and left out of every average (Oct 3).
- Every employer with filings gets an indexable page, the live-only and no-PERM ones too (Sep 17, Oct 3). Sponsor profiles are ranked part by part, never one score (Oct 4).
- A removal masks the name and keeps every row ("Law firm 1", a noindex neutral page); each request is the owner's decision (Nov 5, reversing Oct 17).
- The ETA 9089 expiration is certification + 179 (Sep 29). The PERM range is never wider than 60 days, and the newest measurement is always used, with no fallback on age (Oct 8).
- Recruitment may begin on the wage determination's own day, but the app keeps the day after on purpose (Nov 9). A denial's 30-day request moves to the next business day off a weekend or holiday, but the app keeps the 30th day on purpose, so it's never later than the real one (Nov 9).
- A case alert keeps watching for a year after DOL decides (Oct 7). The green card line prints years by default (Sep 26).
- The API and the MCP server are free: `PAYWALL_ENFORCED` stays unset until billing exists (Oct 8); exports count rows, 20,000 a day on Plus (Oct 10).
- The site says it's free, and only that: no "forever", no promise and no timeline about later (Nov 12).
- Nothing is posted or replied to on X or elsewhere for the site without the owner's yes for that post (Oct 11).

**Email**
- On Resend's paid plan since Nov 18 2026 (no daily cap): `EMAIL_DAILY_LIMIT` is 1600 on prod, so every saving is back (Oct 12) and each ceiling is the same share of it as the free plan's 70 and 85 of 100 (Oct 10, Oct 13).
- One alert email per person per day, with a status change always sent at once (Sep 26, Oct 7), and on the paid plan an employer's move too, after each of the day's two checks (Nov 18).
- The weekly case summary stays on Monday for every account: on the paid plan (`EMAIL_DAILY_LIMIT` above 100) it goes every week to everyone with an active case, on the free plan only in a week something changed; the sample case sends nothing (Oct 12).
- A box opened in an alert email saves its rating at once (Oct 12, Oct 24). A congratulations note goes two business days after a good decision, read by a person, one per address, never twice (Oct 22, Oct 23).
- Reviews are the site's own: the owner approves each, declining only spam and abuse; a review needs no name (Oct 23, Nov 2). Visitor reports on consulate pages post at once and are moderated after (Nov 5).
- A shared green card timeline waits for the owner's review before it counts (Nov 12).
- A saved case's dates count in the public figures only by its account's own switch in Settings, off by default: dates and the I-140's kind only, never listed (Nov 19); the later dates (I-485, work permit, consulate, card) too, for accounts that accepted the Dec 2 policy (on Dec 1).
- A law firm's own words wait for the admin's review before they show (Oct 5).

**Look and feel**
- Lime is the action and the picked option, every time; blue is a light second accent for information, never a selected state (Oct 28).
- One status colour code everywhere: certified green, denied red, filed or waiting yellow, withdrawn purple (Oct 27).
- Pictures before words; a short looping clip beats a still where something happens (Oct 26, Oct 27). Article pictures: a relevant photo first, then something colourful, a pale screenshot last (Nov 2).
- First things first on every page: the search box, then the overview (the answer or the summary figures), then the list in short pages, then the rest (Nov 11).
- Every question a visitor asks has one page that answers it on its first screen, within two taps of the homepage on a phone, named the same in the header, menu, title, heading and search; two pages for one question get merged, renamed or given distinct jobs, a merge being the owner's call with pictures; the site map registry and the phone task walk hold it (Nov 24, after asking since Nov 23: "NEVER AGAIN").
- One page per question, the three overlaps (Nov 30, 3:36 PM: "i agree with ur pics for all"; 5:06 PM: "A"): the guide check-perm-case-status folds into /guides/find-your-dol-case-number (its case number, alert and queue parts kept there, its status words on /perm-case-statuses, its address forwarding), and so do find-a-dol-case-number-by-employer and look-up-a-perm-case-by-number (5:57 PM: "yes for ur picks"); the guide what-perm-case-statuses-mean folds into /perm-case-statuses (its text kept, its address forwarding); /case-search and /perm-employers keep their own jobs.
- The phone menu keeps its Data list folded: a data page is Menu, Data, then the page; the header carries the top tasks (Nov 24, 5:35 PM).
- The left sidebar carries every page; header links in the road's order; the menu fits one phone screen (Dec 2).
- Nothing a reader sees or uses is removed, hidden or unpinned to fix a flaw in it: the flaw is fixed and the thing stays. A repeat stays where it's relevant and important to that page. A real removal is the owner's call, asked with the picture (Nov 12).
- Every search box, the site-wide one included, offers the visitor's recent searches, kept only in their browser (Nov 23).
- Every employer page says near the top that its filings are past filings, and that sponsorship now depends on the job and the employer (Nov 23).
- Pages, not endless lists (Oct 21): every list shows a short page sized for the screen (fewer rows on a phone), with a pager and a rows-per-page choice (Nov 11). Loading screens sweep (Oct 6). Summary cards say which way a figure moved and whether that's good (Nov 1).
- A moving drawing sits beside the text with no box; the sideways scroll stage is the attorney page's alone (Oct 21). A new one no longer waits for the owner's yes: it's drawn with the anatomy skill, colour that answers the pointer where it fits, and the design rules (Nov 23).
- `/press` and the firm's-site section stay as they were built (Oct 11). The homepage opens with the answer, and the header offers Sign in only (Oct 27). Its first screen holds the answer and the case box at every width; the steps after PERM are links under the box, never a switch, and the figures and the approval rate sit below (Nov 10).
- Sign-up is minimal: a heading, Google, email, an optional name, a password and one line of small print (Oct 26). Nobody is sent out of the app for their role (Oct 26).
- Phones with a notch run edge to edge; Chrome on iPhone's light side strips stay (Oct 24).
- The caution-tape banner and the hero's grain stay (Nov 4). A deleted account's reviews, support mail, contact messages and ratings are kept (Nov 4).

## Resources

- **Convex:** https://docs.convex.dev
- **DOL PERM:** https://flag.dol.gov/programs/perm
- **20 CFR 656.40:** https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-D/section-656.40
