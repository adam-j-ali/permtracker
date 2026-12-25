# PERM Tracker

Free PERM case status and DOL data for people waiting on a green card, and case tracking for the attorneys who file them.

**Live at [permtracker.app](https://permtracker.app)**

[![Tests](https://github.com/adam-j-ali/permtracker/actions/workflows/test.yml/badge.svg)](https://github.com/adam-j-ali/permtracker/actions/workflows/test.yml)

![The PERM Tracker homepage on November 29, 2026: DOL is deciding PERM cases filed in March 2026, beside the case box](docs/images/homepage-2026-11.jpg)

## For people waiting on a case

- Case status for PERM, wage requests, H-1B LCAs, H-2A, H-2B and CW-1
- Search by employer, law firm, state, job or city
- A page for each employer and law firm, and a sponsor finder
- H-1B and OPT employers, cap-exempt employers and H-1B lottery odds
- Immigration courts, judges, appeals and court decisions, with a court case explorer
- TPS, DACA and an asylum clock
- ICE detention and border encounters
- Visa wait times by consulate, the National Visa Center's dates and wait list, CEAC statuses and 221(g)
- EB-1 and national interest waiver pages
- Policy changes and layoff notices
- Open data files to download ([permtracker.app/open-data](https://permtracker.app/open-data))
- Updates in Telegram
- DOL's queue and processing times
- Visa bulletin history
- A USCIS receipt's last status from our daily sample of USCIS's case pages, with an email when it changes
- USCIS processing times, I-140 and I-485 figures, and approvals by receipt block, with blocks you can follow by email
- Each consulate's interview line and the visas it issued
- Green card timelines people reported, each person counted once
- An estimate scorecard: how close our dates land
- Free calculators, and a job change and layoff check
- Email alerts, no account needed
- A free API and MCP server ([permtracker.app/developers](https://permtracker.app/developers))
- Badges and embeds for your own site ([permtracker.app/badges](https://permtracker.app/badges))
- A Chrome extension for every lookup and a job posting's sponsor record, not in the Chrome Web Store yet
- Installs on a phone's home screen or a computer ([permtracker.app/app](https://permtracker.app/app))

## In the app, for attorneys and for your own case

- Case tracking with every PERM deadline worked out
- Family-based cases, from the I-130 to the card
- Each case's USCIS receipts, with a one-click alert
- RFI and RFE tracking
- Reminders by email, browser push and in the app
- Google Calendar sync, biometrics and interview appointments included
- An AI assistant for your cases

Figures come from the Department of Labor, USCIS, the State Department, immigration courts (EOIR), ICE and Customs and Border Protection, federal courts, other federal records and state layoff notices. Every figure names its source: the agency that publishes it, our own daily sample of USCIS's case pages, or people's own reports. Sources: [permtracker.app/methodology](https://permtracker.app/methodology).

## Run it locally

You need Node 24 and pnpm.

```bash
cd v2
cp .env.example .env.local    # then fill it in
pnpm install
npx convex dev                # terminal 1
pnpm dev                      # terminal 2
```

Then open http://localhost:3000.

Before you push:

```bash
pnpm check
```

## More

- [v2/CLAUDE.md](v2/CLAUDE.md): the developer guide
- [perm_flow.md](perm_flow.md): how the PERM process works
- [v2/TEST_README.md](v2/TEST_README.md): tests
- [v2/docs/API.md](v2/docs/API.md): the Convex API
- [v2/docs/CRYPTO.md](v2/docs/CRYPTO.md): keys, tokens and encryption

## License

All rights reserved. See [LICENSE](LICENSE). The source is published for reference only.
