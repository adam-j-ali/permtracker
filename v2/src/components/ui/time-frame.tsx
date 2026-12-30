"use client";

import { useId } from "react";

import { LAST_MONTHS, parseTimeFrame, timeFrameDays, timeFrameKey, type LastMonths, type TimeFrame } from "@/lib/timeFrame";
import { monthFromIndex, monthIndex, monthYear } from "@convex/lib/months";
import { FIELD_BOX } from "@/lib/fieldBox";

const BOX = `w-full ${FIELD_BOX}`;
const BASE = "flex min-w-0 flex-[1_1_9.5rem] flex-col gap-1 text-sm font-semibold";
const LABEL = `${BASE} sm:max-w-64 sm:flex-[1_1_11rem]`;
const ROOMY_LABEL = `${BASE} sm:max-w-80 sm:flex-[1_1_18rem]`;

const WIDE_LABEL = "flex w-full min-w-0 flex-col items-start gap-1 text-sm font-semibold";

/** One labelled choice in a row of them, the same size and look as the time frame's own. */
export function ChoiceBox({ label, value, onChange, wide = false, roomy = false, children }: { label: string; value: string; onChange: (value: string) => void; /** Room for a choice of about thirty letters ("The newest quarter, as above"). */ roomy?: boolean; /** As wide as its longest choice: for a box that stands alone. */ wide?: boolean; children: React.ReactNode }) {
  return (
    <label className={wide ? WIDE_LABEL : roomy ? ROOMY_LABEL : LABEL}>
      {label}{" "}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={wide ? `w-full sm:w-auto ${FIELD_BOX}` : BOX}>
        {children}
      </select>
    </label>
  );
}

/** The last so many months, and any time: the choices every time frame control offers. */
function SpanOptions({ offered = LAST_MONTHS }: { offered?: readonly LastMonths[] }) {
  return (
    <>
      {offered.map((m) => (
        <option key={m} value={String(m)}>{`${m === 1 ? "Last month" : `Last ${m} months`} `}</option>
      ))}
      <option value="all">{"Any time "}</option>
    </>
  );
}

/**
 * The time frame of a figure the build stores ready-made: its months or any time, never a month or days of the reader's
 * own, because those count only listed cases and these figures count timelines the search doesn't list too.
 */
export function SpanBoxes({ value, onChange }: { value: TimeFrame; onChange: (next: TimeFrame) => void }) {
  return (
    <ChoiceBox label="Time frame" wide value={timeFrameKey(value)} onChange={(v) => onChange(parseTimeFrame(v) ?? value)}>
      <SpanOptions />
    </ChoiceBox>
  );
}

/**
 * The one control for a figure's time frame (src/lib/timeFrame.ts), for every section that has one: the last 1, 2, 3, 6
 * or 12 months, any time, one month, or the reader's own first and last day. A month and the two days open their own
 * boxes when picked. The parent holds the pick and says what it changes.
 */
export function TimeFrameBoxes<V extends TimeFrame | null = TimeFrame>({
  value,
  onChange,
  today,
  earliest,
  label = "Time frame",
  usual,
  monthsOnly = false,
  held,
  spans,
}: {
  /** Null shows the section's own standing figures, under the name `usual` gives them. */
  value: V;
  onChange: (next: V) => void;
  /** The last day the data covers. */
  today: string;
  /** The first day the data covers. */
  earliest: string;
  label?: string;
  /** What the section shows before anything is picked ("Last 7 and 30 days"), offered as its first choice. */
  usual?: string;
  /** For data held by the month: the reader's own dates are two months, never two days. */
  monthsOnly?: boolean;
  /** The months that hold a figure (`YYYY-MM`, oldest first), where not every month does: a report that ends each quarter or year. */
  held?: readonly string[];
  /** The "last so many months" choices with a figure, where not every one has; left out, all are offered. */
  spans?: readonly LastMonths[];
}) {
  const id = useId();
  const change = onChange as (next: TimeFrame | null) => void;
  const span = timeFrameDays(value ?? { kind: "all" }, today, earliest);
  const thisMonth = monthIndex(today);
  // A month an address names stays listed, so the box shows what is picked.
  const named = value?.kind === "month" ? [value.month] : value?.kind === "range" ? [span.from.slice(0, 7), span.to.slice(0, 7)] : [];
  const offered = spans && LAST_MONTHS.filter((m) => spans.includes(m) || (value?.kind === "last" && value.months === m));
  // "One month" opens on the newest month there is a figure for, where the latest month itself has none.
  const firstMonth = () => (!held || held.includes(span.to.slice(0, 7)) ? span.to.slice(0, 7) : (held[held.length - 1] ?? span.to.slice(0, 7)));
  const months = held
    ? [...new Set([...held, ...named])].sort().reverse()
    : Array.from({ length: Math.max(1, thisMonth - monthIndex(earliest) + 1) }, (_, i) => monthFromIndex(thisMonth - i));
  // Two months stay in order as two whole months: passing the other edge leaves that one month.
  const setMonth = (edge: "from" | "to", month: string) => {
    const whole = timeFrameDays({ kind: "month", month }, today, earliest);
    const next = { ...span, [edge]: whole[edge] };
    change({ kind: "range", ...(next.from > next.to ? whole : next) });
  };
  const setDay = (edge: "from" | "to", day: string) => {
    if (!day) return;
    const next = { ...span, [edge]: day };
    // The two days stay in order: moving one past the other takes it along.
    change({ kind: "range", from: next.from > next.to ? day : next.from, to: next.from > next.to ? day : next.to });
  };
  return (
    <>
      <ChoiceBox
        label={label}
        roomy={(usual?.length ?? 0) > 22}
        value={value === null ? "usual" : value.kind === "last" ? String(value.months) : value.kind}
        onChange={(v) =>
          change(v === "usual" ? null : v === "month" ? { kind: "month", month: firstMonth() } : v === "range" ? { kind: "range", ...span } : (parseTimeFrame(v) ?? value))
        }
      >
        {usual ? <option value="usual">{`${usual} `}</option> : null}
        <SpanOptions offered={offered} />
        {!held || months.length > 0 ? <option value="month">{"One month "}</option> : null}
        <option value="range">{monthsOnly ? "My own months " : "My own dates "}</option>
      </ChoiceBox>{" "}
      {value?.kind === "month" ? (
        <ChoiceBox label="Month" value={value.month} onChange={(month) => change({ kind: "month", month })}>
          {months.map((m) => (
            <option key={m} value={m}>{`${monthYear(m) ?? m} `}</option>
          ))}
        </ChoiceBox>
      ) : null}{" "}
      {value?.kind === "range" && monthsOnly
        ? (["from", "to"] as const).map((edge) => (
            <ChoiceBox key={edge} label={edge === "from" ? "From" : "To"} value={span[edge].slice(0, 7)} onChange={(month) => setMonth(edge, month)}>
              {months.map((m) => (
                <option key={m} value={m}>{`${monthYear(m) ?? m} `}</option>
              ))}
            </ChoiceBox>
          ))
        : null}{" "}
      {value?.kind === "range" && !monthsOnly
        ? (["from", "to"] as const).map((edge) => (
            <label key={edge} className={LABEL} htmlFor={`${id}-${edge}`}>
              {edge === "from" ? "From" : "To"}{" "}
              <input
                id={`${id}-${edge}`}
                type="date"
                min={earliest}
                max={today}
                value={span[edge]}
                onChange={(e) => setDay(edge, e.target.value)}
                className="min-h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base font-normal"
              />
            </label>
          ))
        : null}
    </>
  );
}
