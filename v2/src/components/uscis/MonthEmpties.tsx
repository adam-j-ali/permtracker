"use client";

import { FILED_PARAM } from "@/lib/filedMonths";
import { FinePrint } from "@/components/data/FinePrint";
import { SeriesLines } from "@/components/data/SeriesLines";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ChoiceBox } from "@/components/ui/time-frame";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { MonthOutlook } from "@/components/uscis/MonthOutlook";
import { outlookView, type FormOutlook } from "@/lib/monthAhead";
import { monthLine, openingMonth, pickMonths, type FormMonthLines } from "@/lib/monthLines";
import { longDate, monthDay, monthYear } from "@convex/lib/months";
import { IOE_NUMBERS } from "@convex/lib/receiptWords";

/** The fewest finished weeks a line is drawn from. */
const WEEKS_DRAWN = 4;

/** The fewest cases in 100 the line has to move over those weeks: a flatter line says nothing the headline doesn't. */
const MOVE_DRAWN = 5;

/** The forms whose old cases can go on showing as waiting after the green card is decided (LONG_WAIT_FORMS leaves them out for it). */
const OWN_DECISION_RARE: readonly string[] = ["I-765", "I-131"];

/**
 * How many of everyone who filed the month the reader did are still waiting, and how many will be decided in the months ahead at USCIS's newest pace (`outlook`): in words, beside the same month a year
 * earlier, with the two lines week by week once four finished weeks are drawn and the line has moved (flat, or two dots joined, says nothing). Where the page already has a month picker (`picker` false), this follows it and shows nothing until a pick.
 */
export function MonthEmpties({ lines, outlook = null, opened = null, picker = true }: { lines: FormMonthLines; outlook?: FormOutlook | null; opened?: string | null; picker?: boolean }) {
  const asked = useUrlSearchParams().get(FILED_PARAM) ?? opened;
  const picked = asked ? monthLine(lines, asked) : null;
  const shown = picked ?? (picker ? monthLine(lines, openingMonth(lines)) : null);
  if (!shown) return null;
  const filed = monthYear(shown.month)!;
  const ahead = outlook && outlookView(outlook, shown.month);
  const drawn = shown.points.filter((p) => p.now !== null);
  const stillWaiting = drawn.map((p) => p.now!);
  const moved = drawn.length >= WEEKS_DRAWN && Math.max(...stillWaiting) - Math.min(...stillWaiting) >= MOVE_DRAWN;
  return (
    <div className="mt-4 max-w-3xl">
      {picker ? (
        <ChoiceBox label="The month you filed" value={shown.month} onChange={(v) => patchAddress({ [FILED_PARAM]: v })}>
          {pickMonths(lines).map((m) => (
            <option key={m} value={m}>{`${monthYear(m)} `}</option>
          ))}
        </ChoiceBox>
      ) : null}{" "}
      <div aria-live="polite" className="mt-4">
        <p className="font-heading text-xl font-bold leading-snug sm:text-2xl">{shown.headline}</p>{" "}
        <p className="mt-2 text-base leading-relaxed">
          <KeepWhole>{[shown.before?.line, shown.basis].filter(Boolean).join(" ")}</KeepWhole>
        </p>{" "}
        {OWN_DECISION_RARE.includes(lines.form) ? (
          <p className="mt-2 text-base leading-relaxed">
            <KeepWhole>{`Some ${lines.form}s filed with a green card application never get a decision of their own, so they go on showing as waiting.`}</KeepWhole>
          </p>
        ) : null}
      </div>{" "}
      {moved ? (
        <SeriesLines
          className="mt-5"
          label={`${lines.form}s filed in ${filed} still waiting at the end of each week${shown.before ? `, beside those filed in ${monthYear(shown.before.month)}` : ""}`}
          unit="Still waiting, of every 100 filed"
          counts={["of 100", "of 100"]}
          series={[
            { key: "now", label: `Filed in ${filed}`, look: "yellow" },
            ...(shown.before ? [{ key: "before", label: `Filed in ${monthYear(shown.before.month)}`, look: "blue" as const }] : []),
          ]}
          points={drawn.map((p) => ({ key: p.week, label: longDate(p.week)!, tick: monthDay(p.week)!, values: { now: p.now, before: p.before } }))}
        />
      ) : null}{" "}
      {ahead ? <MonthOutlook view={ahead} form={lines.form} filed={filed} className="mt-8" /> : null}{" "}
      <FinePrint summary="How we count this" className="mt-3">
        <p>
          <KeepWhole>{`From our large sample of USCIS receipts, ${IOE_NUMBERS} only. A case waits until it's approved, denied, closed or withdrawn, on the day USCIS's own notice gives, and one with an evidence request is still waiting. A week is counted once we've looked at nearly every open case again. We leave out a filing month when its receipt numbers can't be placed in it closely enough.`}</KeepWhole>
        </p>
      </FinePrint>
    </div>
  );
}
