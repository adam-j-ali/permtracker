"use client";

import { useId, useState } from "react";

import { BarRows } from "@/components/data/BarRows";
import { SeriesLines } from "@/components/data/SeriesLines";
import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { approvedMonths, filedLines, filedOn, largestMonths, type FiledWeek, type FilingRecord } from "@/lib/dacaRecord";
import { formatInt, formatShareOf } from "@/lib/format";
import { longDate, monthYear } from "@convex/lib/months";

/**
 * Which filing months a week's approvals came from, drawn month by month: USCIS works recent and old filings in the
 * same week, which one median hides. The week picked is the address's `week`, the one the weekly waits read too.
 */
export function DacaApprovedMonths({ record }: { record: FilingRecord }) {
  const params = useUrlSearchParams();
  const got = approvedMonths(record, params.get("week"));
  if (!got) return null;
  const weeks = Object.keys(record.months).sort().reverse();
  return (
    <>
      <div className="mt-4">
        <ChoiceBox label="Week approved" value={got.week} onChange={(v) => patchAddress({ week: v === weeks[0] ? null : v })}>
          {weeks.map((w) => (
            <option key={w} value={w}>{`${longDate(w)} `}</option>
          ))}
        </ChoiceBox>
      </div>{" "}
      <p aria-live="polite" className="mt-4 max-w-3xl text-lg font-semibold leading-relaxed">
        <KeepWhole>{largestMonths(got)}</KeepWhole>
      </p>{" "}
      <BarRows
        inline
        className="mt-5 max-w-3xl"
        label={`I-821Ds approved in the week of ${longDate(got.week)}, by the month they were filed`}
        rows={[...got.months].reverse().map(([m, n, wait]) => ({
          key: m,
          label: `Filed ${monthYear(m)}`,
          sub: `Waited a median of ${formatInt(wait)} days`,
          value: n,
          text: `${formatShareOf(n, got.total)} (${formatInt(n)})`,
          tone: "blue",
        }))}
      />
    </>
  );
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** What became of the requests USCIS received the week the reader filed. Nothing typed here leaves the browser. */
export function DacaFiledWeek({ record }: { record: FilingRecord }) {
  const ids = { filed: useId(), hint: useId() };
  const [filed, setFiled] = useState("");
  const got = DATE_RE.test(filed) ? filedOn(record, filed) : null;
  return (
    <div className="object mt-4 max-w-3xl p-5 sm:p-8">
      <div className="max-w-sm">
        <Label htmlFor={ids.filed}>The day USCIS received your request</Label>{" "}
        <DateInput id={ids.filed} value={filed} onChange={(e) => setFiled(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
        <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
          <KeepWhole>{"The received date on your Form I-797C receipt notice. Nothing you type here leaves your browser."}</KeepWhole>
        </p>
      </div>{" "}
      <div aria-live="polite">
        {got ? (
          <div className="mt-5 space-y-2 text-base leading-relaxed">
            {filedLines(record, got).map((line) => (
              <p key={line}>
                <KeepWhole>{line}</KeepWhole>
              </p>
            ))}
          </div>
        ) : null}
      </div>{" "}
      {got?.kind === "week" && got.week[5].length > 1 ? <ApprovedByAge week={got.week} step={record.step} /> : null}
    </div>
  );
}

/** One filing week's approvals as they came: the share approved within 15 days of being received, 30, 45. */
function ApprovedByAge({ week: [monday, filed, , , , within], step }: { week: FiledWeek; step: number }) {
  return (
    <SeriesLines
      className="mt-6"
      label={`Share of the I-821Ds received in the week of ${longDate(monday)} approved, by days since they were received`}
      unit="Share approved, in %, by days since USCIS received them"
      counts={["percent", "percent"]}
      series={[{ key: "approved", label: "Approved", look: "blue" }]}
      points={within.map((n, i) => ({
        key: String((i + 1) * step),
        label: `Within ${(i + 1) * step} days`,
        tick: `${(i + 1) * step}`,
        values: { approved: Math.round((100 * n) / filed) },
      }))}
    />
  );
}
