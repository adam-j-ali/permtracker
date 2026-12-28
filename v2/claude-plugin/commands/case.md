---
description: Look up a DOL case number (PERM, prevailing wage, H-1B LCA, H-2A, H-2B, CW-1) or a USCIS receipt number, and say what its status means
argument-hint: <case numbers, or a receipt number>
---

Look up $ARGUMENTS.

A DOL case number (like G-100-26045-123456) goes to the permtracker `get_case` tool as `caseNumber`; several go together as `caseNumbers`, comma-separated, up to 25, and each one gets its own line, with the ones not found named. A USCIS receipt number (three letters and ten digits) goes to `get_receipt_status`, which needs a key and is only there while the lookup is open: without it, say so and send the person to USCIS's own case status page. Use only the person's own number, or one whose owner asked.

Answer first with the verdict in one sentence, then a few plain details. Name the source and the day the record is true for, and the page the tool returns. If the tool has no answer, say so; don't fill the gap from memory. For a DOL case give the program, status and what it means, the employer and job, the filing date and, once decided, the decision and its date. If it's a pending PERM case, also call `estimate_decision` and give the estimated date with its range, saying it's an estimate and not a promise.
