---
description: The visa bulletin: a category and country's cutoff date, and whether USCIS takes filing dates this month
argument-hint: <category and country, like EB-2 India, and a month if not the newest>
---

Answer about the visa bulletin: $ARGUMENTS

Use `get_visa_bulletin` (pass `month` as YYYY-MM only if the person named one). Give the line for their category and country: the final action date and the date for filing. For which chart USCIS accepts for an I-485, call `get_uscis_figures` with `about` set to `filing_charts`. If they haven't said the category or country, ask.

Answer first with the verdict in one sentence, then a few plain details. Name the source and the day the record is true for, and the page the tool returns. If the tool has no answer, say so; don't fill the gap from memory.
