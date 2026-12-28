# PERM Tracker for Claude

Adds the [PERM Tracker](https://permtracker.app) connector to Claude: track your US green card or visa case in one place, with PERM, USCIS, NVC and consulate records, wait times and deadlines. Free, for applicants and attorneys.

## What you can ask

- DOL cases by number, several at once: PERM, prevailing wage, H-1B LCA, H-2A, H-2B or CW-1
- Find a case without its number, by employer, job or filing day
- When a pending PERM case is likely to be decided, and where DOL's queue is
- Visa bulletins, and which chart USCIS accepts
- USCIS processing times and figures by form and office, including asylum, TPS and DACA
- Consulate interview waits, NVC and immigration courts and judges
- Employers, law firms, occupations, cities, industries, countries and states in DOL's PERM files
- H-1B wages and DOL's wage levels
- Filing dates and deadlines from your own dates: the PERM window, evidence request answers, cap-gap, I-751, N-400, work permit extension, whether a child will age out and more
- People's reported timelines, and how close our estimates have landed

Every answer names its source and day. Dates worked out from yours are estimates, not legal advice.

## Commands

- `/permtracker:case G-100-26045-123456`
- `/permtracker:when 2026-02-15`
- `/permtracker:bulletin EB-2 India`
- `/permtracker:times I-485 NBC`
- `/permtracker:employer Google`
- `/permtracker:deadline PERM window, wage determination 2026-03-10`

## Install

In Claude Code, from the folder that holds `claude-plugin`:

```text
/plugin marketplace add ./claude-plugin
/plugin install permtracker@permtracker
```

No key needed. A free key from [permtracker.app/settings](https://permtracker.app/settings) (API keys) gives you your own limits.

More: [permtracker.app/developers](https://permtracker.app/developers).
