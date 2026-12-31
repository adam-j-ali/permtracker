"""The PERM Tracker API from Python: a thin client over https://permtracker.app/v1.

    from permtracker import PermTracker
    pt = PermTracker(api_key="pt_live_...")      # or PERMTRACKER_API_KEY
    pt.case("G-100-26045-123456").data["status"]

Every method returns an Answer (data, meta, usage). A refusal raises
PermTrackerError with the API's code, message and retry_after. Standard
library only. Keys go in the Authorization header, never the address.

verify_webhook checks a webhook delivery's signature (Standard Webhooks:
HMAC-SHA256 over "id.timestamp.body", keyed by the whsec_ secret).
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, field
from typing import Any, Callable, Optional, Sequence

__all__ = ["PermTracker", "PermTrackerError", "Answer", "CsvExport", "Usage", "verify_webhook", "WEBHOOK_EVENTS",
           "EXPORT_KINDS", "DEFAULT_BASE_URL", "__version__"]
__version__ = "0.13.0"

# The calculations that describe one person: sent by POST, so what they take is never in an address.
_POSTED_DATES = ("/dates/cspa_age", "/dates/asylum_clock", "/dates/unlawful_presence", "/dates/job_change")
WEBHOOK_EVENTS = ("case.status_changed", "employer.moved", "bulletin.published", "queue.moved", "processing_times.updated",
                  "receipt.status_changed", "receipt_block.updated")
EXPORT_KINDS = ("cases", "employers", "law-firms", "occupations")
DEFAULT_BASE_URL = "https://permtracker.app/v1"
CASE_RE = re.compile(r"^[A-Z]{1,2}(-[A-Z])?-\d{3}-\d{5}-\d{6}$")


class PermTrackerError(Exception):
    """The API refused, or couldn't be reached. `code` is the API's own."""

    def __init__(self, status: int, code: str, message: str, retry_after: Optional[int] = None, url: Optional[str] = None):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message
        self.retry_after = retry_after
        self.url = url


@dataclass
class Usage:
    per_minute: Optional[int] = None
    remaining_this_minute: Optional[int] = None
    today: Optional[int] = None
    per_day: Optional[int] = None
    month: Optional[int] = None
    per_month: Optional[int] = None


@dataclass
class Answer:
    data: Any
    meta: dict = field(default_factory=dict)
    usage: Usage = field(default_factory=Usage)


@dataclass
class CsvExport:
    csv: str
    rows: Optional[int] = None
    cap: Optional[int] = None
    truncated: bool = False
    usage: Usage = field(default_factory=Usage)


def _num(headers, name: str, part: int = 0) -> Optional[int]:
    raw = headers.get(name) if headers is not None else None
    if not raw:
        return None
    try:
        return int(str(raw).split("/")[part])
    except (ValueError, IndexError):
        return None


def usage_from(headers) -> Usage:
    return Usage(
        per_minute=_num(headers, "RateLimit-Limit"),
        remaining_this_minute=_num(headers, "RateLimit-Remaining"),
        today=_num(headers, "X-Calls-Today", 0),
        per_day=_num(headers, "X-Calls-Today", 1),
        month=_num(headers, "X-Calls-Month", 0),
        per_month=_num(headers, "X-Calls-Month", 1),
    )


# (status, headers, body bytes) for a request of `method` to `url` with
# `headers` and `data` (JSON bytes or None), or an exception.
Transport = Callable[[str, dict, float, str, Optional[bytes]], "tuple[int, Any, bytes]"]


def _urllib_transport(url: str, headers: dict, timeout: float, method: str = "GET", data: Optional[bytes] = None):
    req = urllib.request.Request(url, headers=headers, method=method, data=data)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as res:  # noqa: S310 - our own https endpoint
            return res.status, res.headers, res.read()
    except urllib.error.HTTPError as err:
        return err.code, err.headers, err.read()


def _refusal(status: int, res_headers, parsed) -> PermTrackerError:
    err = ((parsed or {}).get("error") or {}) if isinstance(parsed, dict) else {}
    retry = err.get("retryAfter")
    if retry is None:
        retry = _num(res_headers, "Retry-After")
    return PermTrackerError(status, err.get("code") or f"http_{status}", err.get("message") or f"The API answered {status}.",
                            retry, err.get("url"))


def _parse(body: bytes):
    try:
        return json.loads(body.decode("utf-8")) if body else None
    except ValueError:
        return None


class PermTracker:
    def __init__(self, api_key: Optional[str] = None, base_url: str = DEFAULT_BASE_URL, timeout: float = 20.0,
                 transport: Optional[Transport] = None):
        key = api_key if api_key is not None else os.environ.get("PERMTRACKER_API_KEY")
        self.api_key = key.strip() if key and key.strip() else None
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout
        self._transport = transport or _urllib_transport

    def _send(self, path: str, query: Optional[dict], needs_key: bool, method: str, payload: Any, accept: str):
        if needs_key and not self.api_key:
            raise PermTrackerError(401, "missing_key", "This call needs an API key. Make one free at permtracker.app, in Settings, under API keys.")
        q = {k: v for k, v in (query or {}).items() if v is not None and v != ""}
        url = self.base_url + path + (("?" + urllib.parse.urlencode(q)) if q else "")
        headers = {"Accept": accept, "User-Agent": f"permtracker-python/{__version__}"}
        if self.api_key:
            headers["Authorization"] = f"Bearer {self.api_key}"
        data = None
        if payload is not None:
            headers["Content-Type"] = "application/json"
            data = json.dumps(payload).encode("utf-8")
        try:
            return self._transport(url, headers, self.timeout, method, data)
        except Exception as exc:  # noqa: BLE001 - a network failure is the caller's to see
            raise PermTrackerError(0, "network_error", f"Couldn't reach {urllib.parse.urlparse(url).netloc}: {exc}") from exc

    def request(self, path: str, query: Optional[dict] = None, needs_key: bool = True, method: str = "GET",
                payload: Any = None) -> Answer:
        """Any /v1 call that answers JSON: GET, POST with a JSON body, or DELETE."""
        status, res_headers, body = self._send(path, query, needs_key, method, payload, "application/json")
        parsed = _parse(body)
        if status >= 400:
            raise _refusal(status, res_headers, parsed)
        if not isinstance(parsed, dict) or "data" not in parsed:
            raise PermTrackerError(status, "bad_response", "The API's answer wasn't the expected JSON.")
        return Answer(data=parsed["data"], meta=parsed.get("meta") or {}, usage=usage_from(res_headers))

    def get(self, path: str, query: Optional[dict] = None, needs_key: bool = True) -> Answer:
        """GET a /v1 path. Exposed for endpoints this version doesn't wrap yet."""
        return self.request(path, query, needs_key)

    def case(self, case_number: str, live: bool = False) -> Answer:
        """One case by number: PERM, prevailing wage, H-1B LCA, or H-2A, H-2B and CW-1.

        live=True asks DOL now for a number our records don't hold yet (needs the
        live_lookup scope; the plan sets how many a day).
        """
        n = case_number.strip().upper()
        if not CASE_RE.match(n):
            raise PermTrackerError(400, "bad_case_number", f'"{case_number}" isn\'t a DOL case number (like G-100-26045-123456).')
        return self.get("/cases/" + urllib.parse.quote(n), {"live": 1} if live else None)

    def cases(self, case_numbers: Sequence[str]) -> Answer:
        """Up to 25 DOL cases in one request, any mix of programs: data["cases"] has one entry a number, in the order
        sent, each with the case or its own error. A number sent twice is answered once (repeatOf). Each different
        number counts as one call against the day and the month. DOL is never asked live."""
        return self.request("/cases/batch", method="POST", payload={"caseNumbers": list(case_numbers)})

    def estimate(self, case: Optional[str] = None, filed: Optional[str] = None) -> Answer:
        """When a pending PERM case is likely to be decided: by case number or filing date (YYYY-MM-DD)."""
        if not case and not filed:
            raise PermTrackerError(400, "missing_argument", "Give a case number or a filing date.")
        return self.get("/estimate", {"case": case} if case else {"filed": filed})

    def find_cases(
        self,
        employer: Optional[str] = None,
        filed: Optional[str] = None,
        program: Optional[str] = None,
        job: Optional[str] = None,
        firm: Optional[str] = None,
        date_from: Optional[str] = None,
        date_to: Optional[str] = None,
    ) -> Answer:
        """A case without its number, from what you know about it.

        Any of employer, job (words of the job title) and firm (the law firm), with one
        filing day (filed, YYYY-MM-DD), a range (date_from, date_to) or no date. One of
        them is enough. program is perm (the default), pwd, lca or seasonal. A firm finds
        decided cases only, and a range longer than three months needs an employer or a
        firm. With no employer fitting in a month or less, the answer's closeNames are the
        employers that filed in those days under a close spelling.
        """
        if not any((employer, filed, job, firm, date_from, date_to)):
            raise PermTrackerError(400, "missing_argument", "Give at least one of employer, job, firm, filed, or date_from and date_to.")
        return self.get(
            "/cases",
            {"employer": employer, "job": job, "firm": firm, "filed": filed, "from": date_from, "to": date_to, "program": program},
        )

    def queue(self) -> Answer:
        return self.get("/queue")

    def visa_bulletin(self, month: Optional[str] = None) -> Answer:
        return self.get("/visa-bulletin", {"month": month})

    def border_waits(self, crossing: Optional[str] = None) -> Answer:
        """CBP's waits at the land crossings; with a crossing, every lane, the usual wait today and those nearby."""
        return self.get("/border-waits", {"crossing": crossing})

    def airport_waits(self, airport: Optional[str] = None, weekday: Optional[str] = None) -> Answer:
        """CBP's passport control waits: every airport, or one with its usual wait by arrival hour."""
        return self.get("/airport-waits", {"airport": airport, "weekday": weekday})

    def programs(self, program: Optional[str] = None) -> Answer:
        """Where the diversity visa, refugee admissions and humanitarian parole programs stand."""
        return self.get("/programs", {"program": program})

    def account_next_codes(self, form: Optional[str] = None, code: Optional[str] = None) -> Answer:
        """What usually came next in other people's USCIS accounts after a code."""
        return self.get("/uscis/next-codes", {"form": form, "code": code})

    def account_updates(self, form: Optional[str] = None, office: Optional[str] = None, center: Optional[str] = None,
                        category: Optional[str] = None, country: Optional[str] = None, code: Optional[str] = None) -> Answer:
        """How often USCIS account updates come and what came next, for one group (office may add category)."""
        return self.get("/uscis/account-updates", {"form": form, "office": office, "center": center, "category": category, "country": country, "code": code})

    def uscis_charts(self) -> Answer:
        """Which visa bulletin chart USCIS accepts I-485 filings by, employment and family, for each month its notice
        states."""
        return self.get("/visa-bulletin/uscis-charts")

    def groups(self, kind: str, q: Optional[str] = None, limit: Optional[int] = None) -> Answer:
        """PERM decisions by worksite city, industry, country of citizenship or state, busiest first. kind is city,
        industry, country or state."""
        return self.get("/groups/" + urllib.parse.quote(kind, safe=""), {"q": q, "limit": limit})

    def group(self, kind: str, slug: str) -> Answer:
        """One city's, industry's, country's or state's PERM record, by the slug groups returns."""
        return self.get("/groups/" + urllib.parse.quote(kind, safe="") + "/" + urllib.parse.quote(slug, safe=""))

    def employers(self, q: str, limit: Optional[int] = None) -> Answer:
        return self.get("/employers", {"q": q, "limit": limit})

    def employer(self, slug: str, time: Optional[str] = None) -> Answer:
        """With time ("3" months, "2026-11", "2026-07-01..2026-09-30" or "all"), adds period, by whole months."""
        return self.get("/employers/" + urllib.parse.quote(slug), {"time": time})

    def law_firms(self, q: str, limit: Optional[int] = None) -> Answer:
        return self.get("/law-firms", {"q": q, "limit": limit})

    def law_firm(self, slug: str) -> Answer:
        return self.get("/law-firms/" + urllib.parse.quote(slug))

    def occupations(self, q: str, limit: Optional[int] = None) -> Answer:
        return self.get("/occupations", {"q": q, "limit": limit})

    def occupation(self, slug: str) -> Answer:
        return self.get("/occupations/" + urllib.parse.quote(slug))

    def lookup_employer(self, name: str) -> Answer:
        """The employer page a printed name belongs to. No key needed."""
        return self.get("/lookup/employer", {"name": name}, needs_key=False)

    def lookup_soc(self, q: str) -> Answer:
        """A job title's SOC codes, with each code's share of the title's filings; or, for a code
        (15-1252, 15-1252.00 or 151252), its title, description, core tasks, the titles filed under it
        and its PERM approval rate and median wage. No key needed."""
        return self.get("/lookup/soc", {"q": q}, needs_key=False)

    def lookup_answer(self, q: str) -> Answer:
        """The PERM Tracker page, and its section, that answers a question in plain words. Leave out names and case
        numbers. No key needed."""
        return self.get("/lookup/answer", {"q": q}, needs_key=False)

    def uscis_form(self, step: str = "goal") -> Answer:
        """Which USCIS form to file, one question at a time: "goal" to start, then the step of the option that's
        theirs. No key needed."""
        return self.get("/lookup/form", {"step": step}, needs_key=False)

    def receipt_blocks(self, form: Optional[str] = None, near: Optional[str] = None) -> Answer:
        """One USCIS form's approval shares in every online receipt block (IOE and five digits) that
        PERM Tracker's sample counts, each with a 95% margin. I-485 unless form says. near (a block)
        keeps the 10 blocks either side of it. Counts and shares only: never a receipt number."""
        return self.get("/uscis/receipt-blocks", {"form": form, "near": near})

    def receipt_block(self, block: str) -> Answer:
        """One receipt block, online (IOE09366) or paper (EAC359021, SRC25304): the estimate's shares where it covers
        the block, every case checked there by status, the employment-based I-485s, the blocks either side and the
        newest moves, as counts. A paper lockbox block has the estimate once the sample's random draw reaches it;
        before that, counts, and countsNote says so."""
        return self.get("/uscis/receipt-blocks/" + urllib.parse.quote(block.strip().upper(), safe=""))

    def step_times(self, form: Optional[str] = None, office: Optional[str] = None) -> Answer:
        """How long each USCIS step takes, from the receipts the sample watched move: every form unless form, every
        office unless office."""
        return self.get("/uscis/step-times", {"form": form, "office": office})

    def processing_times(
        self,
        form: Optional[str] = None,
        office: Optional[str] = None,
        visa: Optional[str] = None,
        zip: Optional[str] = None,
        state: Optional[str] = None,
    ) -> Answer:
        """USCIS's posted processing times: every form unless form, every office unless office (with one, each time's
        history). With visa (l1, tn, o1 and the like), one visa class's rows alone. With a form, filing gives its edition and
        fees. zip or state adds the field offices that serve it."""
        return self.get("/uscis/processing-times", {"form": form, "office": office, "visa": visa, "zip": zip, "state": state})

    def n400_offices(self, office: Optional[str] = None, filed: Optional[str] = None) -> Answer:
        """The N-400 at each field office, or one; with a filing month (YYYY-MM), when everyone who filed then is likely
        decided."""
        return self.get("/uscis/n400", {"office": office, "filed": filed})

    def lca_wages(self, soc: str, state: Optional[str] = None, fiscal_year: Optional[int] = None) -> Answer:
        """What employers offered in certified H-1B LCAs for one SOC code, in one state or fiscal year if asked."""
        return self.get("/wages/lca", {"soc": soc, "state": state, "fiscalYear": fiscal_year})

    def wage_levels(self, soc: str, state: str, area: Optional[str] = None) -> Answer:
        """DOL's four prevailing wage levels for one SOC code in each wage area of a state, or in one area."""
        return self.get("/wages/levels", {"soc": soc, "state": state, "area": area})

    def month_so_far(self, form: Optional[str] = None) -> Answer:
        """One busy form's approvals and denials this month by day, its pace, and the filing months being approved.
        I-485 unless form says."""
        return self.get("/uscis/month-so-far", {"form": form})

    def decisions(self, form: Optional[str] = None, time: Optional[str] = None) -> Answer:
        """A form's approvals and denials over a time ("3" months, "2026-11", "2026-12-01..2026-12-15" or "all"; the
        last three months unless time says): the count on each day and USCIS's own monthly report, never to be added."""
        return self.get("/uscis/decisions", {"form": form, "time": time})

    def i130_figures(self) -> Answer:
        """USCIS's I-130 counts: where the waiting petitions are held, by quarter end, and each office's newest quarter."""
        return self.get("/uscis/i130")

    def asylum_figures(self) -> Answer:
        """Asylum at USCIS (Form I-589): each asylum office's counts to December 2024, and the waits people shared, as
        totals."""
        return self.get("/uscis/asylum")

    def premium(self, form: Optional[str] = None) -> Answer:
        """Premium processing's clock, fee and what starts it, with how often USCIS met it in our sample: every form
        unless form says."""
        return self.get("/uscis/premium", {"form": form})

    def h1b_limit(self, start: str, days_outside: Optional[int] = None, perm_filed: Optional[str] = None) -> Answer:
        """The day six years of H-1B status end and the last day to file the PERM, from your dates: start (the first
        day in H-1B, or earlier L-1, status), days abroad to add back, and a PERM filing day to check against the 365 days."""
        return self.get("/uscis/h1b-limit", {"start": start, "daysOutside": days_outside, "permFiled": perm_filed})

    def calculate_date(self, calculation: str, **dates: object) -> Answer:
        """A filing date or deadline from your own dates, by the site's calculator rules: perm_filing, pwd_validity,
        perm_audit, uscis_rfe, cap_gap, i751_window, green_card_renewal, citizenship_early_filing, citizenship_trips,
        work_permit_extension, annual_asylum_fee, asylum_clock, unlawful_presence, job_change or cspa_age. dates takes that calculation's parameters, such as
        determined="2026-03-10". asylum_clock, unlawful_presence, job_change and cspa_age describe one person, so theirs
        go in a POST's body, never the address.
        A calculated estimate, not legal advice."""
        path = "/dates/" + urllib.parse.quote(calculation, safe="")
        if path in _POSTED_DATES:
            body = {name: str(value) for name, value in dates.items() if value is not None and value != ""}
            return self.request(path, method="POST", payload=body)
        return self.get(path, dates)

    def rfe_rates(self, visa: Optional[str] = None, time: Optional[str] = None) -> Answer:
        """How often USCIS sent a request for evidence on an I-129, by visa and fiscal year; one visa's months too with
        visa, like h1b. time adds sums over the months picked."""
        return self.get("/uscis/rfe-rates", {"visa": visa, "time": time})

    def quarterly_figures(self, family: str) -> Answer:
        """USCIS's quarterly figures, one family: daca_active, daca_requests, tps, u_visa, t_visa, vawa, sij, sij_timing,
        waivers, eb5_i526 or eb5_i526e."""
        return self.get("/uscis/figures", {"family": family})

    def receipt_status(self, receipt: str) -> Answer:
        """The last status PERM Tracker saw for one USCIS receipt number, for your own case or one whose owner asked
        you to check it. The number goes in the request's body, never the address. Counts against its own daily limit
        too. checked is False when the number hasn't been checked, which says nothing about whether the case exists."""
        return self.request("/uscis/receipt-status", method="POST", payload={"receipt": receipt})

    def receipt_months(self, form: Optional[str] = None) -> Answer:
        """One USCIS form's approval shares by the month USCIS received the cases, newest first. I-485 unless form says."""
        return self.get("/uscis/receipt-months", {"form": form})

    def i140_figures(self) -> Answer:
        """USCIS's own I-140 figures: the newest quarter, eight quarters by category, processing times, petitions awaiting a visa."""
        return self.get("/uscis/i140")

    def i485_figures(self) -> Answer:
        """USCIS's own I-485 figures: the newest quarter by office, the employment-based inventory, processing times."""
        return self.get("/uscis/i485")

    def consulates(self) -> Answer:
        """Every consulate's immigrant visa interview line, and the visas it issued in the newest 12 months."""
        return self.get("/consulates")

    def consulate(self, slug: str) -> Answer:
        """One consulate by its slug: its line over time and its issuances each month."""
        return self.get("/consulates/" + urllib.parse.quote(slug, safe=""))

    def courts(self) -> Answer:
        """Every immigration court with cases: the backlog, the newest year's decisions and the median wait."""
        return self.get("/courts")

    def court(self, slug: str) -> Answer:
        """One immigration court by its slug, beside every court's figures."""
        return self.get("/courts/" + urllib.parse.quote(slug, safe=""))

    def judges(self, court: Optional[str] = None) -> Answer:
        """The immigration judges, or one court's (its slug)."""
        return self.get("/judges", {"court": court})

    def judge(self, slug: str) -> Answer:
        """One immigration judge by their slug."""
        return self.get("/judges/" + urllib.parse.quote(slug, safe=""))

    def timelines(self, office: Optional[str] = None, consulate: Optional[str] = None, basis: Optional[str] = None,
                  step: Optional[str] = None, time: Optional[str] = None, countedBy: Optional[str] = None,
                  view: Optional[str] = None, center: Optional[str] = None) -> Answer:
        """The timelines people reported, for everyone or for one USCIS office (three letters) or consulate (its slug).
        An office's figures are employment-based; basis="family" gives its family-based cases instead. Self-reported.
        step with time ("3" months, "2026-10", "2026-07-01..2026-09-30" or "all") adds timeFrame, that step over that time,
        by the day it finished (the default) or started. view="places" gives places: one step at every place, or every step
        at one office, center or consulate."""
        return self.get("/timelines", {"office": office, "consulate": consulate, "basis": basis, "step": step, "time": time, "countedBy": countedBy, "view": view, "center": center})

    def record_lists(self) -> Answer:
        """Every list of records the search holds, each with its fields."""
        return self.get("/records")

    def records(self, list: str, **filters: Any) -> Answer:
        """One list's rows, or its counts: each field's key filters, by counts (four fields at most), sort
        (field-asc or field-desc), q finds words in the names, page and per turn the pages."""
        return self.get("/records/" + urllib.parse.quote(list, safe=""), filters)

    def accuracy(self) -> Answer:
        """How close PERM Tracker's own estimates land, graded against what DOL and the State Department did."""
        return self.get("/accuracy")

    def me(self) -> Answer:
        """Your key's scopes, the plan that applies, the paywall and what you've used. Not counted."""
        return self.get("/me")

    def health(self) -> dict:
        """Whether the API is up, with its description's version. No key needed, never counted."""
        status, res_headers, body = self._send("/health", None, False, "GET", None, "application/json")
        parsed = _parse(body)
        if status >= 400:
            raise _refusal(status, res_headers, parsed)
        return parsed if isinstance(parsed, dict) else {}

    def export(self, kind: str, params: Optional[dict] = None) -> Answer:
        """A search's whole answer, up to the plan's export rows, as JSON. One call.

        kind is cases (the case search's parameters), employers, law-firms or occupations (q).
        """
        return self.get(f"/exports/{_export_kind(kind)}", {**(params or {}), "format": "json"})

    def export_csv(self, kind: str, params: Optional[dict] = None) -> CsvExport:
        """The same export as CSV text, with its row count and whether it was cut at the cap."""
        status, res_headers, body = self._send(f"/exports/{_export_kind(kind)}", {**(params or {}), "format": "csv"}, True,
                                               "GET", None, "text/csv")
        if status >= 400:
            raise _refusal(status, res_headers, _parse(body))
        return CsvExport(csv=body.decode("utf-8"), rows=_num(res_headers, "X-Export-Rows"), cap=_num(res_headers, "X-Export-Cap"),
                         truncated=str(res_headers.get("X-Export-Truncated") or "") == "true", usage=usage_from(res_headers))

    def webhooks(self) -> Answer:
        """The account's webhook endpoints and watches, with its receipt alerts and block follows. Needs the webhooks scope."""
        return self.get("/webhooks")

    def create_webhook(self, url: str, events: "list[str]") -> Answer:
        """A new endpoint. Its signing secret is in the answer, once: keep it. The same address and events again answer the
        endpoint that's there, with existing true and no secret."""
        return self.request("/webhooks", method="POST", payload={"url": url, "events": list(events)})

    def delete_webhook(self, endpoint_id: str) -> Answer:
        return self.request("/webhooks/" + urllib.parse.quote(endpoint_id, safe=""), method="DELETE")

    def webhook_deliveries(self, endpoint_id: str, limit: Optional[int] = None, before: Optional[str] = None) -> Answer:
        """An endpoint's deliveries over the last 30 days, newest first. Send next as before for the page after."""
        return self.get("/webhooks/" + urllib.parse.quote(endpoint_id, safe="") + "/deliveries", {"limit": limit, "before": before})

    def resend_delivery(self, endpoint_id: str, delivery_id: str) -> Answer:
        """Send a delivered or failed delivery's event again. An account may ask for 20 test events, resends and new secrets an hour."""
        q = urllib.parse.quote
        return self.request(f"/webhooks/{q(endpoint_id, safe='')}/deliveries/{q(delivery_id, safe='')}/resend", method="POST")

    def test_webhook(self, endpoint_id: str) -> Answer:
        """Send a signed "ping" event to an endpoint, on the same 20 an hour."""
        return self.request("/webhooks/" + urllib.parse.quote(endpoint_id, safe="") + "/test", method="POST")

    def rotate_webhook_secret(self, endpoint_id: str) -> Answer:
        """A new signing secret for an endpoint, in the answer once: keep it. Until previousSecretUntil (24 hours,
        epoch milliseconds) deliveries are signed with the old one too, and verify_webhook accepts either."""
        return self.request("/webhooks/" + urllib.parse.quote(endpoint_id, safe="") + "/rotate-secret", method="POST")

    def watches(self) -> Answer:
        """The account's watches, receipt alerts and block follows (the same list webhooks() returns)."""
        return self.get("/watches")

    def watch(
        self,
        case_number: Optional[str] = None,
        employer: Optional[str] = None,
        receipt: Optional[str] = None,
        block: Optional[str] = None,
        form: Optional[str] = None,
    ) -> Answer:
        """Watch a case number or an employer's slug for case.status_changed and employer.moved. Or ask for a USCIS
        receipt alert (receipt) or a block follow (block, and form for one form's cases): emails to the account's own
        address, which we first ask to confirm, so the answer's state is "pending" until that email's link is clicked.
        Once on, they reach the account's endpoints that ask for receipt.status_changed or receipt_block.updated too."""
        named = {k: v for k, v in (("caseNumber", case_number), ("employer", employer), ("receipt", receipt), ("block", block)) if v is not None}
        if len(named) != 1:
            raise PermTrackerError(400, "missing_argument", "Give one of a case number, an employer, a receipt or a block.")
        if form is not None and block is None:
            raise PermTrackerError(400, "bad_argument", "form goes with a block follow only.")
        return self.request("/watches", method="POST", payload={**named, **({"form": form} if form is not None else {})})

    def unwatch(self, target: str, kind: str = "case") -> Answer:
        """Stop a watch (kind case or employer), a receipt alert (kind receipt) or a block follow (kind block). For an
        alert, the id from watches() keeps the receipt number out of the address."""
        return self.request("/watches/" + urllib.parse.quote(target, safe=""), {"kind": kind}, method="DELETE")


def _export_kind(kind: str) -> str:
    if kind not in EXPORT_KINDS:
        raise PermTrackerError(400, "bad_argument", f"Exports: {', '.join(EXPORT_KINDS)}.")
    return kind


def verify_webhook(secret: str, headers, raw_body, tolerance_seconds: int = 300, now: Optional[float] = None) -> bool:
    """True when a delivery's signature matches `secret` (the whsec_ value shown when
    the endpoint was made) and its timestamp is within `tolerance_seconds` of now.

    Pass the RAW body, exactly as it arrived (str or bytes): parsing and
    re-serialising JSON changes the bytes. `headers` is any mapping; names are
    matched without regard to case.
    """
    lower = {str(k).lower(): v for k, v in dict(headers).items()}
    msg_id, ts, sig = lower.get("webhook-id"), lower.get("webhook-timestamp"), lower.get("webhook-signature")
    if not msg_id or not ts or not sig or not secret.startswith("whsec_"):
        return False
    try:
        seconds = int(ts)
    except ValueError:
        return False
    if abs((time.time() if now is None else now) - seconds) > tolerance_seconds:
        return False
    try:
        key = base64.b64decode(secret[len("whsec_"):], validate=True)
    except ValueError:
        return False
    body = raw_body.decode("utf-8") if isinstance(raw_body, (bytes, bytearray)) else str(raw_body)
    want = base64.b64encode(hmac.new(key, f"{msg_id}.{ts}.{body}".encode("utf-8"), hashlib.sha256).digest()).decode("ascii")
    # Several space-separated signatures may arrive while a secret is rotated.
    for part in str(sig).split(" "):
        version, _, value = part.partition(",")
        if version == "v1" and hmac.compare_digest(value, want):
            return True
    return False
