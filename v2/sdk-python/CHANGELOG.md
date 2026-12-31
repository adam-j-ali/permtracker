# Changelog

## 0.13.0

- `account_updates(form, office, center, category, country, code)`: how often USCIS account updates come and what came next.

## 0.12.0

- `uscis_form(step)`: which USCIS form to file, one question at a time.
- `calculate_date("asylum_clock" | "unlawful_presence" | "job_change", ...)`: the asylum work permit clock, the 3 and 10-year bars, and what a layoff or a move does to a green card case. Each is sent as a POST.
- `records("layoff-years")` and `records("layoff-employers")`: what employers answered to the PERM layoff question.

## 0.11.0

- `processing_times` takes `zip` and `state` for the USCIS offices that serve a place, and with a form answers its edition and filing fees.
- `calculate_date("citizenship_trips", ...)`: days in the US against the N-400's rules, from trips abroad.
- `consulates()` who waits at the National Visa Center and what State told the court about refusals under the 75-country pause.

## 0.10.0

- `airport_waits(airport, weekday)`: passport control waits at US airports, and one airport's usual wait by arrival hour.
- `programs(program)`: where the diversity visa, refugee admissions and humanitarian parole programs stand.
- `account_next_codes(form, code)`: what usually came next after a USCIS account code.
- `processing_times` takes `visa`, and with a form answers how USCIS has been deciding it.

## 0.9.0

- `border_waits(crossing)`: CBP's waits at the US land crossings with Canada and Mexico.
- `n400_offices(office, filed)`: the N-400 at each USCIS field office, and when a filing month is likely decided.
- `calculate_date(calculation, **dates)`: a filing date or deadline from your own dates, including a child's CSPA age (`cspa_age`), which is sent as a POST so a date of birth is never in an address.
- `groups(kind)` and `group(kind, slug)`: PERM decisions by city, industry, country of citizenship or worksite state.

## 0.8.1

- The same code as 0.8.0. From this version on, releases are built and published by GitHub from the public repository, so you can check where a release came from.

## 0.8.0

- `webhook_deliveries(endpoint_id)`, `resend_delivery(endpoint_id, delivery_id)` and `test_webhook(endpoint_id)`, and the commands `webhooks deliveries`, `webhooks resend` and `webhooks test`.
- `cases(case_numbers)` and the command `permtracker cases <number> ...`: up to 25 DOL cases in one request.
- `receipt_status(receipt)` and the command `permtracker receipt <number>`: The last status we saw for one USCIS receipt number. For your own case, or one whose owner asked you to check it.
- `create_webhook()` with an address and events you already have answers that endpoint, with `existing` true and no secret.
- `rotate_webhook_secret(endpoint_id)` and the command `webhooks rotate`: a new signing secret, with the old one still working for 24 hours. `verify_webhook` needs no change.

## 0.7.0

### New methods

- `uscis_charts()`: Which visa bulletin chart USCIS accepts I-485 filings by, month by month.
- `processing_times()`: USCIS's posted processing times, by form and office.
- `month_so_far()`: A busy form's approvals and denials this month, by day.
- `decisions()`: A form's approvals and denials over a time you pick.
- `premium()`: Premium processing's clock and fee.
- `h1b_limit()`: The day six years of H-1B status end, and the last day to file the PERM.
- `rfe_rates()`: How often USCIS sent a request for evidence on an I-129.
- `i130_figures()`: USCIS's I-130 counts.
- `quarterly_figures()`: USCIS's quarterly figures for one family, such as DACA or TPS.
- `lca_wages()`: What employers offered in certified H-1B LCAs for a job code.
- `wage_levels()`: DOL's four prevailing wage levels for a job code in a state.
- `courts()`, `court()`: Immigration courts and their backlogs.
- `judges()`, `judge()`: Immigration judges.
- `record_lists()`, `records()`: Every list of records the site's search holds, with filters, counts and sorting.
- `lookup_answer()`: The page that answers a question in plain words. No key needed.

### Changed

- `employer(slug, time)` takes a time frame and then adds a `period` for those months.
- `timelines()` takes a step and a time (`step`, `time`, `countedBy`), and a places view (`view`, `center`).
