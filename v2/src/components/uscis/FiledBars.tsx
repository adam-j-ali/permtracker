"use client";

import { FILED_PARAM } from "@/lib/filedMonths";
import { Fragment, useId } from "react";
import { IntentLink } from "@/components/ui/intent-link";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatInt } from "@/lib/format";
import { formMonthPath } from "@/lib/uscisMonthShare";
import { cn } from "@/lib/utils";
import type { WhoseTurn } from "@/lib/uscisMonthPace";
import { monthYear } from "@convex/lib/months";
import { FIELD_BOX } from "@/lib/fieldBox";

/** The address's value for "before the oldest month drawn". */
const OLDER = "older";
const PHONE_LINKS = 6;

/**
 * Which filing months a month's approvals came from, with the reader's own marked in lime and said in words. The pick
 * lives only in the address, so a view can be kept or passed on; nothing is saved or sent.
 */
export function FiledBars({
  form,
  slug,
  month,
  turn,
  linked,
}: {
  form: string;
  slug: string;
  month: string;
  turn: Pick<WhoseTurn, "months" | "older">;
  /** The filing months that have their own page. */
  linked: readonly string[];
}) {
  const asked = useUrlSearchParams().get(FILED_PARAM) ?? "";
  const id = useId();
  // A month from before the ones drawn lands on the bar that holds them; anything else unknown marks nothing.
  const yours = turn.months.some((m) => m.month === asked)
    ? asked
    : turn.older && (asked === OLDER || (/^\d{4}-\d{2}$/.test(asked) && asked < turn.older.before))
      ? OLDER
      : "";
  const mine = (key: string) => (key === yours ? " (yours)" : "");
  const said = monthYear(month);
  // Oldest on the left, so the months read as time.
  const columns: Column[] = [...turn.months]
    .sort((x, y) => x.month.localeCompare(y.month))
    .map((m) => ({
      key: m.month,
      value: m.approved,
      label: `Filed ${monthYear(m.month)}${mine(m.month)}`,
      now: m.month === yours,
      tip: `Filed ${monthYear(m.month)}${mine(m.month)}\n${formatInt(m.approved)} approved in ${said}, ${m.share} of them`,
      href: linked.includes(m.month) ? formMonthPath(slug, m.month) : undefined,
    }));
  if (turn.older) {
    columns.unshift({
      key: OLDER,
      value: turn.older.approved,
      label: `Filed before ${monthYear(turn.older.before)}${mine(OLDER)}`,
      now: yours === OLDER,
      tone: "blue",
      tip: `Filed before ${monthYear(turn.older.before)}${mine(OLDER)}\n${formatInt(turn.older.approved)} approved in ${said}, ${turn.older.share} of them`,
    });
  }
  const newest = columns.at(-1);
  const pages = turn.months.filter((m) => linked.includes(m.month)).sort((x, y) => y.month.localeCompare(x.month));
  const picked = turn.months.find((m) => m.month === yours);
  const sentence = picked
    ? `${picked.share} of the approved cases we can date were filed in ${monthYear(picked.month)}, the month you picked.`
    : yours === OLDER && turn.older
      ? `${turn.older.share} of the approved cases we can date were filed before ${monthYear(turn.older.before)}, where your month is.`
      : "";
  return (
    <>
      <p className="mt-4">
        <label htmlFor={id} className="block text-base font-bold">
          The month you filed
        </label>{" "}
        <select
          id={id}
          value={yours}
          onChange={(e) => patchAddress({ [FILED_PARAM]: e.target.value || null })}
          className={`mt-1 w-full max-w-xs ${FIELD_BOX}`}
        >
          <option value="">Pick a month</option>
          {turn.months.map((m) => (
            <option key={m.month} value={m.month}>
              {monthYear(m.month)}
            </option>
          ))}
          {turn.older ? <option value={OLDER}>{`Before ${monthYear(turn.older.before)}`}</option> : null}
        </select>
      </p>{" "}
      <p aria-live="polite" className="mt-2 text-base font-semibold">
        {sentence ? sentence.charAt(0).toUpperCase() + sentence.slice(1) : ""}
      </p>{" "}
      <ColumnChart
        columns={columns}
        tone="green"
        label={`${form}s approved in ${said}, by the month they were filed`}
        first={columns[0]?.label.replace(" (yours)", "") ?? ""}
        last={newest?.label.replace(" (yours)", "") ?? ""}
        unit="approved"
        className="mt-5"
      />{" "}
      {pages.length ? (
        <p className="mt-2 flex flex-wrap items-center gap-x-4 text-base">
          <span className="font-semibold">Open a month:</span>{" "}
          {pages.map((m, i) => (
            <Fragment key={m.month}>
              {/* A phone lists the newest few; the rest stay in the page. */}
              <IntentLink href={formMonthPath(slug, m.month)} className={cn("link inline-flex min-h-11 items-center", i >= PHONE_LINKS && "max-sm:hidden")}>
                {monthYear(m.month)}
              </IntentLink>{" "}
            </Fragment>
          ))}
        </p>
      ) : null}
    </>
  );
}
