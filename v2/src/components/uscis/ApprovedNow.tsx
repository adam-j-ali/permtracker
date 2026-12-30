"use client";

import { IntentLink } from "@/components/ui/intent-link";
import { useState } from "react";

import { ColumnChart } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { ApprovedNowForm } from "@/lib/approvedNow";
import { formatInt } from "@/lib/format";
import { monthYear } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * Under the receipt box before a number is typed: which filing months USCIS is approving now, one form at a time, so
 * someone waiting finds their own month before looking anything up. The form's page carries the same months in full.
 */
export function ApprovedNow({ month, forms, className }: { month: string; forms: readonly ApprovedNowForm[]; className?: string }) {
  const [picked, setPicked] = useState(forms[0]?.form ?? "");
  const now = forms.find((f) => f.form === picked) ?? forms[0];
  if (!now) return null;
  const said = monthYear(month);
  const first = now.months[0]!;
  const last = now.months.at(-1)!;
  return (
    <section aria-labelledby="approved-now-title" className={className}>
      <div className="object p-5 sm:p-6">
        <h2 id="approved-now-title" className={SECTION_TITLE}>
          Which filing months is USCIS approving now?
        </h2>{" "}
        <ChoiceRow
          label="Your form"
          hideLabel
          options={forms.map((f) => ({ value: f.form, label: f.form }))}
          value={now.form}
          onChange={setPicked}
          className="mt-4"
        />{" "}
        <div aria-live="polite">
          <p className="mt-5 text-lg font-semibold leading-snug sm:text-xl">
            <KeepWhole>{`Half of the ${now.form}s approved in ${said} were filed in ${monthYear(now.half)} or later.`}</KeepWhole>
          </p>{" "}
          {now.older ? <p className="mt-1 text-base text-soft">{`${now.older.share} were filed before ${monthYear(now.older.before)}, too early for the chart.`}</p> : null}
        </div>{" "}
        <ColumnChart
          columns={now.months.map(([m, approved, share]) => ({
            key: m,
            value: approved,
            label: monthYear(m) ?? m,
            tip: `Filed ${monthYear(m)}\n${formatInt(approved)} approved in ${said}, ${share} of them`,
          }))}
          tone="green"
          label={`${now.form}s approved in ${said}, by the month they were filed`}
          first={`Filed ${monthYear(first[0])}`}
          last={monthYear(last[0]) ?? last[0]}
          unit="approved"
          className="mt-4"
        />{" "}
        <p className="mt-3 text-sm text-soft">{`From ${formatInt(now.counted)} approved cases whose filing month we know.`}</p>{" "}
        <p className="mt-1 flex flex-wrap gap-x-6">
          <IntentLink href={now.href} prefetch={false} className="link inline-flex min-h-11 items-center text-base font-bold">
            <KeepWhole>{`Find your month among the ${now.form}s`}</KeepWhole>
          </IntentLink>{" "}
          <IntentLink href="/uscis-decisions" prefetch={false} className="link inline-flex min-h-11 items-center text-base">
            Every form, day by day
          </IntentLink>
        </p>
      </div>
    </section>
  );
}
