"use client";

import Link from "next/link";
import { useId } from "react";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { formatInt } from "@/lib/format";
import { formMonthPath } from "@/lib/uscisMonthShare";
import type { WhoseTurn } from "@/lib/uscisMonthPace";
import { monthYear } from "@convex/lib/months";

/** The address's name for the reader's own filing month, and its value for "before the oldest month drawn". */
const PARAM = "filed";
const OLDER = "older";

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
  const asked = useUrlSearchParams().get(PARAM) ?? "";
  const id = useId();
  // A month from before the ones drawn lands on the bar that holds them; anything else unknown marks nothing.
  const yours = turn.months.some((m) => m.month === asked)
    ? asked
    : turn.older && (asked === OLDER || (/^\d{4}-\d{2}$/.test(asked) && asked < turn.older.before))
      ? OLDER
      : "";
  const mine = (key: string) => (key === yours ? " (yours)" : "");
  const said = monthYear(month);
  const rows: BarRow[] = turn.months.map((m) => ({
    key: m.month,
    label: (
      <>
        {linked.includes(m.month) ? (
          <Link href={formMonthPath(slug, m.month)} className="link">
            {`Filed ${monthYear(m.month)}`}
          </Link>
        ) : (
          `Filed ${monthYear(m.month)}`
        )}
        {mine(m.month)}
      </>
    ),
    value: m.approved,
    text: m.share,
    tone: m.month === yours ? "primary" : "green",
    tip: `Filed ${monthYear(m.month)}\n${formatInt(m.approved)} approved in ${said}, ${m.share} of them`,
  }));
  if (turn.older) {
    rows.push({
      key: OLDER,
      label: `Filed before ${monthYear(turn.older.before)}${mine(OLDER)}`,
      value: turn.older.approved,
      text: turn.older.share,
      tone: yours === OLDER ? "primary" : "blue",
      tip: `Filed before ${monthYear(turn.older.before)}\n${formatInt(turn.older.approved)} approved in ${said}, ${turn.older.share} of them`,
    });
  }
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
          onChange={(e) => patchAddress({ [PARAM]: e.target.value || null })}
          className="mt-1 min-h-11 w-full min-w-0 max-w-xs border-2 border-foreground bg-card px-3 text-base"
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
      <BarRows inline rows={rows} label={`${form}s approved in ${said}, by the month they were filed`} className="mt-5" />
    </>
  );
}
