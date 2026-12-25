"use client";

import { BarRows } from "@/components/data/BarRows";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { useUrlPatch, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { bestLine, oddsHeadline, oddsLine, orderLine, runWords, type FormOdds, type OpenOddsDoc } from "@/lib/openOdds";
import { formatShareOf } from "@convex/lib/format";
import { formatInt } from "@/lib/format";
import { monthYear } from "@convex/lib/months";

const FORM = "form";
const FILED = "filed";

/**
 * A person's form and the month they filed, answered with what happened to everyone filed that month who was still
 * waiting: how many were approved in the last weeks. The chart sets that month beside the others, so whether USCIS is
 * going in order shows itself.
 */
export function OpenOdds({ span, forms }: { span: Pick<OpenOddsDoc, "from" | "to">; forms: readonly FormOdds[] }) {
  const params = useUrlSearchParams();
  const patch = useUrlPatch();
  const now = forms.find((f) => f.form === params.get(FORM)) ?? forms[0];
  if (!now) return null;
  const mine = now.months.find((m) => m.month === params.get(FILED));
  const order = orderLine(now);
  const first = now.months[0]!;
  const last = now.months.at(-1)!;
  const top = now.months.reduce((a, b) => (b.approved / b.waiting > a.approved / a.waiting ? b : a));
  return (
    <div className="object p-5 sm:p-6">
      <ChoiceRow
        label="Your form"
        options={forms.map((f) => ({ value: f.form, label: f.form }))}
        value={now.form}
        onChange={(form) => patch({ [FORM]: form === forms[0]!.form ? null : form })}
      />{" "}
      <label htmlFor="odds-filed" className="mt-5 block text-base font-bold">
        The month USCIS received it
      </label>{" "}
      <select
        id="odds-filed"
        value={mine?.month ?? ""}
        onChange={(e) => patch({ [FILED]: e.target.value || null })}
        className="mt-1 min-h-11 w-full min-w-0 max-w-xs border-2 border-foreground bg-card px-3 text-base"
      >
        <option value="">Pick a month</option>
        {[...now.months].reverse().map((m) => (
          <option key={m.month} value={m.month}>
            {monthYear(m.month)}
          </option>
        ))}
      </select>{" "}
      <div aria-live="polite" className="mt-6">
        {mine ? (
          <>
            <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">{oddsHeadline(span, mine)}</p>{" "}
            <p className="mt-2 max-w-2xl text-base leading-relaxed">{keepWhole(oddsLine(span, now.form, mine))}</p>
          </>
        ) : (
          <>
            <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
              <KeepWhole>{bestLine(now)}</KeepWhole>
            </p>{" "}
            <BarRows
              label={`${now.form}s approved of those waiting, the fastest filing months beside the same months a year earlier`}
              rows={[now.best, ...(now.yearOlder ? [now.yearOlder] : [])].map((r) => ({
                key: r.from,
                label: `Filed ${runWords(r)}`,
                value: (100 * r.approved) / r.waiting,
                text: r.approved ? `${formatShareOf(r.approved, r.waiting)} approved` : "none approved",
                tone: "green" as const,
              }))}
              className="mt-4 max-w-2xl"
            />{" "}
            {order ? <p className="mt-4 max-w-2xl text-base leading-relaxed">{keepWhole(order)}</p> : null}
          </>
        )}
      </div>{" "}
      <p className="mt-8 text-sm text-muted-foreground">{`Approved, by the month filed. Highest: ${formatShareOf(top.approved, top.waiting)}, ${monthYear(top.month)}.`}</p>{" "}
      <ColumnChart
        columns={now.months.map((m) => ({
          key: m.month,
          value: Math.round((1000 * m.approved) / m.waiting) / 10,
          label: monthYear(m.month) ?? m.month,
          now: m.month === mine?.month,
          tip: `Filed ${monthYear(m.month)}\n${formatInt(m.approved)} of ${formatInt(m.waiting)} waiting were approved (${formatShareOf(m.approved, m.waiting)})`,
        }))}
        tone="green"
        label={`Share of the ${now.form}s still waiting that were approved, by the month they were filed`}
        first={`Filed ${monthYear(first.month)}`}
        last={monthYear(last.month) ?? last.month}
        unit="% approved"
        showMax={false}
        className="mt-1"
      />
    </div>
  );
}
