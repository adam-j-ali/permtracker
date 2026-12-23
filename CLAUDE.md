# CLAUDE.md - PERM Tracker

**Status:** Production | **Version:** 2.0.0 | **Last Updated:** 2026-12-23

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
- a standing decision of the owner's: one short dated line under "Standing decisions" in the private `CLAUDE.local.md`
  (held under 25 KB), its full text and reasons at the end of the private `.planning/standing-decisions-full-2026-12-09.md`
  (never in this public file);
- a rule every change must follow: one line in v2/CLAUDE.md's "Rules every change follows".

> The codebase map below was rewritten from the code on 2026-12-23; a count in it is that day's. The suite's current
> counts are in `v2/CLAUDE.md`'s Commands table (`pnpm test:run`).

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

Deep-dive documentation in `.planning/codebase/` (1,030 lines, written 2026-12-23). **Read these before making significant changes.**

| Document | Lines | What It Covers | When To Read |
|----------|-------|----------------|--------------|
| [STACK.md](.planning/codebase/STACK.md) | 134 | Every main dependency with its version, the config files, the runtimes, CI | Adding/upgrading dependencies, debugging build issues |
| [INTEGRATIONS.md](.planning/codebase/INTEGRATIONS.md) | 141 | Every outside service (AI, email, push, calendar, search, errors), what we offer other sites, the names of the environment variables | Working with external services, adding integrations, env var questions |
| [ARCHITECTURE.md](.planning/codebase/ARCHITECTURE.md) | 180 | The server and its two databases, shipping, the page groups, the data flows (a page, a case, sign-in, alerts, the assistant, search), the tables | Understanding how systems connect, planning new features, debugging data flow |
| [STRUCTURE.md](.planning/codebase/STRUCTURE.md) | 152 | What each folder holds, naming, and where new code goes | Finding files, understanding organization, adding new features |
| [CONVENTIONS.md](.planning/codebase/CONVENTIONS.md) | 174 | The patterns with examples: TypeScript, pages, Convex, public data, dates, errors, styling, copy, Python, traps | Writing new code, code review, understanding project patterns |
| [TESTING.md](.planning/codebase/TESTING.md) | 132 | The five Vitest projects, which command when, the helpers, patterns, what CI runs, common failures | Writing tests, debugging test failures, understanding test infrastructure |
| [CONCERNS.md](.planning/codebase/CONCERNS.md) | 117 | What's open (the minifier fault, large files, reads with no limit, pinned packages) and what closed since February | Before refactoring, sprint planning, addressing tech debt |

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

**Always run commands from `v2/`.**

## Standing decisions

The owner's standing decisions live in the private `CLAUDE.local.md` (loaded with this file, never in the public
repository). Read them there before changing anything they cover.

## Resources

- **Convex:** https://docs.convex.dev
- **DOL PERM:** https://flag.dol.gov/programs/perm
- **20 CFR 656.40:** https://www.ecfr.gov/current/title-20/chapter-V/part-656/subpart-D/section-656.40
