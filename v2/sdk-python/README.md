# permtracker

The [PERM Tracker](https://permtracker.app) immigration data API for Python and the command line: USCIS, H-1B, PERM, LCA and visa bulletin records, also served to AI assistants over MCP.

- DOL case status for PERM, wage requests, H-1B LCAs, H-2A, H-2B and CW-1
- When a pending PERM case is likely to be decided
- A case found without its number, from the employer and the filing day
- DOL's queue and the visa bulletin
- Employer, law firm and job records
- USCIS's I-140 and I-485 figures, approval shares by receipt block and month, and step times from the receipts our sample watched
- Each consulate's interview line, the timelines people reported (family-based ones apart), and how close our estimates land
- The last status we saw for one USCIS receipt number
- Watches on cases and employers, and USCIS receipt alerts and receipt block follows
- USCIS's posted processing times, this month's decisions, premium processing, request for evidence rates and quarterly figures
- Wage levels and H-1B LCA wages by job code, immigration courts and judges, and every record list the site's search holds
- The H-1B six-year limit from your dates, and the page that answers a question
- Exports, live DOL lookups and signed webhooks, receipt and block moves included

## Install

Python 3.9 or later.

```sh
pip install permtracker
```

Make a free key at [permtracker.app/settings](https://permtracker.app/settings), under API keys. Paid features are free until billing opens. A `pt_test_` key returns sample data for tests.

## Command line

```sh
permtracker login
permtracker case G-100-26045-123456
permtracker estimate --filed 2026-02-15
permtracker find "Acme Corp" --filed 2026-01-30
permtracker bulletin 2026-10
```

Add `--json` for the raw answer. Every command: `permtracker --help`.

## In code

```python
from permtracker import PermTracker

pt = PermTracker()    # reads PERMTRACKER_API_KEY
answer = pt.case("G-100-26045-123456")
many = pt.cases(["G-100-26045-123456", "P-100-26045-123456"])  # up to 25 in one request
print(answer.data["status"])

pt.wage_levels("15-1252", "TX")
pt.decisions("I-140", "3")
pt.h1b_limit("2021-10-01", days_outside=30)
pt.records("reported-steps", by="step")
```

`record_lists()` names each record list and its fields.

Check a webhook delivery with the raw request body:

```python
from permtracker import verify_webhook

ok = verify_webhook(secret, request.headers, raw_body)
```

## If it breaks

- If no key is found: the CLI reads `--key`, then `PERMTRACKER_API_KEY`, then the key `login` saved.
- A refused call raises `PermTrackerError` with the API's `code`. On a rate limit, wait `retry_after` seconds.

Full reference: [permtracker.app/developers](https://permtracker.app/developers). Terms: [permtracker.app/api-terms](https://permtracker.app/api-terms).
