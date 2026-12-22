"use client";

import { useState } from "react";
import { PlusIcon } from "@phosphor-icons/react";

import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { NOT_LISTED, NO_CODE, accountCode } from "@/lib/uscis/accountCodes";
import type { AccountStep } from "@/lib/uscis/accountReader";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { longDate } from "@convex/lib/months";

/** How many steps show at first: the newest ones, with the rest a tap away. */
const SHOWN = 12;

const words = (s: AccountStep): string => {
  if (s.kind === "received") return "Received by USCIS";
  if (s.kind === "touch") return "Touched by USCIS with no new code: a silent update";
  return s.code ? (accountCode(s.code)?.short ?? NOT_LISTED) : NO_CODE;
};

/**
 * One case's steps from its own account, on one line of dots in the status colours: the day USCIS received it, each
 * update with its code and what it means, how long after filing each came, and a silent touch last, drawn hollow.
 */
export function AccountSteps({ steps, name }: { steps: readonly AccountStep[]; name: string }) {
  const [all, setAll] = useState(false);
  const hidden = all ? 0 : Math.max(0, steps.length - SHOWN);
  const shown = steps.slice(hidden);
  return (
    <section className="mt-5" aria-label="Your steps, from your account">
      <h4 className="text-base font-bold">Your steps, from your account</h4>{" "}
      {hidden > 0 ? (
        <button
          type="button"
          onClick={() => setAll(true)}
          className="mt-1 inline-flex min-h-11 items-center gap-2 text-base font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" />
          {`Show the ${formatInt(hidden)} earlier ${hidden === 1 ? "one" : "ones"}`}
        </button>
      ) : null}{" "}
      <ol className="mt-3" aria-label={`Updates on ${name}, by date`}>
        {shown.map((s, i) => (
          <li key={`${s.on}-${s.kind}-${s.code}`} className="grid grid-cols-[1.25rem_1fr] gap-3 [&>*]:min-w-0">
            <span aria-hidden="true" className="flex flex-col items-center">
              <span
                className={cn(
                  "mt-1 size-4 shrink-0 rounded-full border-2 border-foreground",
                  s.kind === "touch" ? "border-dashed bg-background" : CASE_STATUS_FILL[SAMPLE_GROUP_TINT[s.group] ?? "flat"],
                )}
              />
              {i < shown.length - 1 ? <span className="w-0.5 flex-1 bg-foreground" /> : null}
            </span>{" "}
            <span className="grid grid-cols-1 pb-4 text-base sm:grid-cols-[10.5rem_1fr] sm:gap-x-4 [&>*]:min-w-0">
              <span className="text-soft">
                <span className="tabular-nums">{longDate(s.on)}</span>
                {s.afterDays !== null && s.afterDays > 0 ? (
                  <>
                    <span className="sm:hidden">,</span>{" "}
                    <span className="text-sm sm:block">{`${formatInt(s.afterDays)} ${s.afterDays === 1 ? "day" : "days"} in`}</span>
                  </>
                ) : null}
              </span>{" "}
              <span>
                {s.code ? (
                  <>
                    <span className="mr-1 border-2 border-foreground bg-card px-1.5 font-mono text-sm font-bold">{s.code}</span>{" "}
                  </>
                ) : null}
                <span className="font-semibold">{keepWhole(words(s))}</span>
              </span>
            </span>{" "}
          </li>
        ))}
      </ol>
    </section>
  );
}
