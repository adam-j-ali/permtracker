---
description: An employer's or law firm's PERM record
argument-hint: <employer or law firm name>
---

Find the PERM record of: $ARGUMENTS

Call `search_perm_records` with `kind` set to `employer` (or `law_firm` for a law firm) and `q` as the name. If several fit, list them and ask which. Then call `get_perm_record` with the slug. Give certified and denied counts, median days to decision and pending cases, and say these are past filings: whether they sponsor now depends on the job.

Answer first with the verdict in one sentence, then a few plain details. Name the source and the day the record is true for, and the page the tool returns. If the tool has no answer, say so; don't fill the gap from memory.
