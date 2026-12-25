#!/usr/bin/env python3
"""Run the receipt-alert check by hand against USCIS's test system, and print what it decided. Nothing is sent.

On the server, one command:

  sudo -u permtracker permtracker-uscis uscis-receipt-check
  sudo -u permtracker permtracker-uscis uscis-receipt-check "Case Was Received"

The second form gives the status the person was last told, so a different answer shows what an alert run would do.

It asks the site's own /api/uscis-receipt-check, which asks USCIS about two fixed test numbers: one it holds (a success)
and one it doesn't (an error). The site decides with the alerts' own rules and hands the decisions back; there is no
address, no saved alert and no message anywhere in it (src/lib/uscis/receiptCheck.ts).

Exit 0 when both the success and the error came back as they should, 1 when either didn't, 2 when it couldn't run.
REVALIDATE_SECRET and REVALIDATE_BASE come from the runner and are never printed.
"""
from __future__ import annotations

import datetime
import json
import os
import sys
import urllib.error
import urllib.request

from lib_days import ET

ANSWERS = {
    "ok": "Success: USCIS returned the case (200)",
    "not_found": "Error, handled: USCIS has no case under this number (404)",
    "invalid": "Error: USCIS refused the number's shape (422)",
    "unauthorized": "Error: USCIS refused our credentials (401)",
    "rate_limited": "Error: too many calls at once (429)",
    "budget": "Error: today's test calls are used up",
    "unavailable": "Error: USCIS's test system didn't answer (it opens weekdays, 7 AM to 8 PM Eastern)",
    "not_staging": "Refused here: not one of USCIS's test numbers",
    "disabled": "Not run: the test system's keys aren't set",
}
DECISIONS = {
    "baseline": "First status found. It becomes the starting point, and nobody is told.",
    "unchanged": "The same status as last time. Nobody is told.",
    "alert": "A new status. A scheduled run would queue an alert.",
    "no-case": "The last status stays as it was. Nobody is told.",
    "retry": "Nothing changes. The next run asks again.",
}


def report(body: dict, now: datetime.datetime) -> tuple[str, bool]:
    """The printed report, and whether both the success and the error came back."""
    lines = body["lines"]
    stamp = now.astimezone(ET).strftime("%A %b %-d %Y, %-I:%M:%S %p %Z")
    out = ["Receipt-alert check, run by hand on USCIS's test system", stamp, ""]
    for n, line in enumerate(lines, 1):
        got = line.get("result") or {}
        out.append(f"{n}. {line['receipt']}")
        out.append(f"   {ANSWERS.get(line['answer'], line['answer'])}")
        if got.get("status"):
            out.append(f"   Form: {got.get('form') or 'not given'}")
            out.append(f"   Status: {got['status']}")
        if line.get("told"):
            out.append(f"   Last told: {line['told']}")
        out.append(f"   Decision: {DECISIONS.get(line['decision'], line['decision'])}")
        out.append("")
    good = sum(1 for x in lines if x["answer"] == "ok")
    refused = sum(1 for x in lines if x["answer"] == "not_found")
    out.append(f"{len(lines)} checked: {good} success, {len(lines) - good} error. Messages sent: {body['sent']}.")
    return "\n".join(out), good == 1 and refused == 1


def ask(base: str, secret: str, told: str | None) -> dict:
    req = urllib.request.Request(
        f"{base}/api/uscis-receipt-check",
        data=json.dumps({"told": told} if told else {}).encode(),
        method="POST",
        headers={"Host": "permtracker.app", "Content-Type": "application/json", "x-pt-uscis-sandbox": secret},
    )
    with urllib.request.urlopen(req, timeout=60) as res:
        return json.load(res)


def main(argv: list[str]) -> int:
    base, secret = os.environ.get("REVALIDATE_BASE", ""), os.environ.get("REVALIDATE_SECRET", "")
    if not base or not secret:
        print("Not run: start it with permtracker-uscis uscis-receipt-check, which knows the site's address and secret.")
        return 2
    try:
        body = ask(base, secret, argv[0].strip() if argv and argv[0].strip() else None)
    except urllib.error.HTTPError as e:
        print("Not run: the demo is closed (USCIS_DEMO_OPEN isn't on)." if e.code == 404 else f"Not run: the site answered {e.code}.")
        return 2
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as e:
        print(f"Not run: the site couldn't be asked ({type(e).__name__}).")
        return 2
    text, both = report(body, datetime.datetime.now(datetime.timezone.utc))
    print(text)
    return 0 if both else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
