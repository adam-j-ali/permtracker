# Changelog

## 0.13.0

- `accountUpdates({ form, office, center, category, country, code })`: how often USCIS account updates come and what came next.

## 0.12.0

- `uscisForm(step)`: which USCIS form to file, one question at a time.
- `calculateDate("asylum_clock" | "unlawful_presence" | "job_change", ...)`: the asylum work permit clock, the 3 and 10-year bars, and what a layoff or a move does to a green card case. Each is sent as a POST.
- `records("layoff-years")` and `records("layoff-employers")`: what employers answered to the PERM layoff question.

## 0.11.0

- `processingTimes` takes `zip` and `state` for the USCIS offices that serve a place, and with a form answers its edition and filing fees.
- `calculateDate("citizenship_trips", ...)`: days in the US against the N-400's rules, from trips abroad.
- `consulates()` who waits at the National Visa Center and what State told the court about refusals under the 75-country pause.

## 0.10.0

- `airportWaits({ airport, weekday })`: passport control waits at US airports, and one airport's usual wait by arrival hour.
- `programs(program?)`: where the diversity visa, refugee admissions and humanitarian parole programs stand.
- `accountNextCodes({ form, code })`: what usually came next after a USCIS account code.
- `processingTimes` takes `visa`, and with a form answers how USCIS has been deciding it.

## 0.9.0

- `borderWaits(crossing?)`: CBP's waits at the US land crossings with Canada and Mexico.
- `n400Offices({ office, filed })`: the N-400 at each USCIS field office, and when a filing month is likely decided.
- `calculateDate(calculation, dates)`: a filing date or deadline from your own dates, including a child's CSPA age (`cspa_age`), which is sent as a POST so a date of birth is never in an address.
- `groups(kind)` and `group(kind, slug)`: PERM decisions by city, industry, country of citizenship or worksite state.

## 0.8.1

- The same code as 0.8.0. From this version on, releases are built and published by GitHub from the public repository, so you can check where a release came from.

## 0.8.0

- `webhookDeliveries(id)`, `resendDelivery(id, deliveryId)` and `testWebhook(id)`, and the commands `webhooks deliveries`, `webhooks resend` and `webhooks test`.
- `cases(caseNumbers)` and the command `permtracker cases <number> ...`: up to 25 DOL cases in one request.
- `receiptStatus(receipt)` and the command `permtracker receipt <number>`: The last status we saw for one USCIS receipt number. For your own case, or one whose owner asked you to check it.
- `createWebhook()` with an address and events you already have answers that endpoint, with `existing` true and no secret, so `secret` can be undefined.
- `rotateWebhookSecret(id)` and the command `webhooks rotate`: a new signing secret, with the old one still working for 24 hours. `verifyWebhook` needs no change.

## 0.7.0

### New methods

- `uscisCharts()`: Which visa bulletin chart USCIS accepts I-485 filings by, month by month.
- `processingTimes()`: USCIS's posted processing times, by form and office.
- `monthSoFar()`: A busy form's approvals and denials this month, by day.
- `decisions()`: A form's approvals and denials over a time you pick.
- `premium()`: Premium processing's clock and fee.
- `h1bLimit()`: The day six years of H-1B status end, and the last day to file the PERM.
- `rfeRates()`: How often USCIS sent a request for evidence on an I-129.
- `i130Figures()`: USCIS's I-130 counts.
- `quarterlyFigures()`: USCIS's quarterly figures for one family, such as DACA or TPS.
- `lcaWages()`: What employers offered in certified H-1B LCAs for a job code.
- `wageLevels()`: DOL's four prevailing wage levels for a job code in a state.
- `courts()`, `court()`: Immigration courts and their backlogs.
- `judges()`, `judge()`: Immigration judges.
- `recordLists()`, `records()`: Every list of records the site's search holds, with filters, counts and sorting.
- `lookupAnswer()`: The page that answers a question in plain words. No key needed.

### Changed

- `employer(slug, time)` takes a time frame and then adds a `period` for those months.
- `timelines()` takes a step and a time (`step`, `time`, `countedBy`), and a places view (`view`, `center`).
