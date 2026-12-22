"use client";

import { EnvelopeSimpleIcon, HourglassMediumIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import type { SavedReceiptUpdates } from "@/lib/uscis/accountUpdates";
import { shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

const count = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;
const on = (d: string): string => shortDate(d) ?? d;

/** Where the newest estimate stands against the one before it: a later day is worse news, an earlier one better. */
function movedLine(moved: { days: number; since: string }): string {
  if (moved.days === 0) return `The same day its estimate gave on ${on(moved.since)}.`;
  return `${count(Math.abs(moved.days))} ${moved.days > 0 ? "later" : "earlier"} than its estimate on ${on(moved.since)}.`;
}

/**
 * What the person saved from their own USCIS account about one receipt, beside its updates: a request for evidence that
 * was open, and USCIS's own estimate with the day it comes to, which way that day moved, and the step it says is next.
 * Each says the day it was read, since both go out of date until the next save. Nothing when neither was saved.
 */
export function SavedEstimate({
  thing,
  saved,
  today,
  whose = "your",
}: {
  thing: string;
  saved: Pick<SavedReceiptUpdates, "estimate" | "evidence">;
  today: string;
  /** Whose case and account it is, to the reader: their own, or a client's. */
  whose?: "your" | "the";
}) {
  const { estimate: e, evidence } = saved;
  if (!e && !evidence) return null;
  // A form's name keeps its capital; "Work permit" reads as words after "your".
  const its = /^[A-Z]-?\d/.test(thing) ? thing : thing.charAt(0).toLowerCase() + thing.slice(1);
  const left = e?.decisionOn ? daysBetween(today, e.decisionOn) : null;
  const account = `${whose === "your" ? "Your" : "The"} USCIS account`;
  const answerIn = evidence?.dueOn ? daysBetween(today, evidence.dueOn) : null;
  return (
    <div className="mt-3 space-y-3" data-private="">
      {evidence ? (
        <div className="flex gap-3 border-2 border-border border-l-[6px] border-l-data-warn bg-card p-3 text-base">
          <EnvelopeSimpleIcon className="mt-0.5 size-5 shrink-0" weight="bold" aria-hidden="true" />{" "}
          <div className="min-w-0">
            <p className="font-semibold">
              <KeepWhole>
                {answerIn === null
                  ? `USCIS asked for evidence on ${whose} ${its}`
                  : answerIn < 0
                    ? `USCIS asked for evidence on ${whose} ${its}, and the date it gave has passed`
                    : `USCIS asked for evidence on ${whose} ${its}: answer by ${on(evidence.dueOn!)}`}
              </KeepWhole>
            </p>{" "}
            <ul className="text-soft">
              {answerIn !== null && answerIn >= 0 ? <li>{answerIn === 0 ? "That's today." : `${count(answerIn)} from today.`}</li> : null}{" "}
              <li>
                {answerIn !== null && answerIn < 0
                  ? `${account} gave ${on(evidence.dueOn!)}. Add newer updates to see where it stands.`
                  : "The date printed on the letter is the one that counts."}
              </li>{" "}
              <li className="text-sm">{`It was open when ${whose} USCIS account was read on ${on(evidence.on)}.`}</li>
            </ul>
          </div>
        </div>
      ) : null}{" "}
      {e ? (
        <div className="flex gap-3 border-2 border-border bg-card p-3 text-base">
          <HourglassMediumIcon className="mt-0.5 size-5 shrink-0" weight="bold" aria-hidden="true" />{" "}
          <div className="min-w-0">
            <p className="font-semibold">
              <KeepWhole>
                {left === null
                  ? `USCIS's own estimate for ${whose} ${its}`
                  : e.days === 0
                    ? `USCIS's own estimate for ${whose} ${its} had reached zero on ${on(e.on)}`
                    : left < 0
                      ? `USCIS's own estimate for ${whose} ${its} ran out on ${on(e.decisionOn!)}`
                      : `USCIS's own estimate for ${whose} ${its}: a decision around ${on(e.decisionOn!)}`}
              </KeepWhole>
            </p>{" "}
            <ul className="text-soft">
              {left !== null && left > 0 && e.days !== 0 ? <li>{`About ${count(left)} from today.`}</li> : null}{" "}
              {e.moved ? <li>{movedLine(e.moved)}</li> : null}{" "}
              {e.step ? <li>{`Next step, in USCIS's words: ${e.step}${e.stepDays ? `, about ${count(e.stepDays)} from ${on(e.on)}` : ""}.`}</li> : null}{" "}
              <li className="text-sm">{`Read from ${whose} USCIS account ${on(e.on)}.`}</li>
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  );
}
