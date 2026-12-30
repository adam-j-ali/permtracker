"""PERM applications mailed while DOL's filing system was closed in October 2025.

FLAG was closed October 1 to 30, 2025. OFLC's announcement of November 5, 2025 said an application mailed from October 1 to
November 2 counts as filed on its postmark day, and OFLC typed those in by hand. The disclosure file prints the day each was
typed in (January to August 2026) as the received date, so about a thousand of them look decided in 100 to 200 days when
they had waited about 300. The file doesn't mark them. What gives one away is the job order: recruitment may start at most
180 days before filing (20 CFR 656.17(e)), and OFLC let recruitment that ran out in the closure be used for 33 days more, so
a later received day with an older job order can't be the day the application was filed. The file shows both limits: filings
received in the extension fall away after day 213, later ones after day 180, and 1,077 stand past them (December 30, 2026).

A mailed case keeps its received date as DOL prints it and stays in every count of outcomes, wages and names. How long it
took isn't known, so it has no day count, and nothing that measures speed may use it.
"""
from __future__ import annotations

from lib_days import days_between

# The month a mailed application was filed in, for figures by filing month.
MAILED_MONTH = "2025-10"
# Its job order had started, and not more than 180 days before the closure began.
JOB_ORDER_FROM, JOB_ORDER_TO = "2025-04-01", "2025-10-03"
# The first day after the mailing window, and the last day of OFLC's extension.
TYPED_FROM, EXTENSION_ENDS = "2025-11-03", "2025-12-05"
RECRUITMENT_DAYS = 180
EXTENSION_DAYS = 33


def is_mailed(received: str | None, job_order_start: str | None) -> bool:
    """Whether a case's received date is the day DOL typed in an application mailed in October 2025."""
    if not received or not job_order_start or received < TYPED_FROM or not JOB_ORDER_FROM <= job_order_start <= JOB_ORDER_TO:
        return False
    gap = days_between(job_order_start, received)
    allowed = RECRUITMENT_DAYS + (EXTENSION_DAYS if received <= EXTENSION_ENDS else 0)
    return gap is not None and gap > allowed


# The same rule for a statement over perm_cases, held to `is_mailed` by the test.
MAILED_SQL = (
    f"(received_date >= '{TYPED_FROM}' AND job_order_start BETWEEN '{JOB_ORDER_FROM}' AND '{JOB_ORDER_TO}' "
    f"AND julianday(received_date) - julianday(job_order_start) > "
    f"CASE WHEN received_date <= '{EXTENSION_ENDS}' THEN {RECRUITMENT_DAYS + EXTENSION_DAYS} ELSE {RECRUITMENT_DAYS} END)"
)
