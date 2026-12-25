import Link from "next/link";
import { HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { FORM_PAGES } from "@/lib/uscisForms";
import type { PastedEstimate } from "@/lib/uscis/pastedInput";
import { shortDate } from "@convex/lib/months";
import { daysBetween } from "@convex/lib/time";

const count = (n: number): string => `${n.toLocaleString("en-US")} ${n === 1 ? "day" : "days"}`;

/**
 * USCIS's own estimate for a case, from its account's processing-time answer: the days left first, how far along that
 * makes the case, and the steps in USCIS's words. The count is USCIS's guess, so it says so, and it links to how long
 * the same form has really taken.
 */
export function AccountEstimate({ estimate: e, today }: { estimate: PastedEstimate; today: string }) {
  const page = e.form ? FORM_PAGES.find((p) => p.form === e.form) : undefined;
  const waited = e.startedOn ? daysBetween(e.startedOn, e.copiedOn) : null;
  const whole = waited !== null && waited >= 0 && e.decisionDays !== null ? waited + e.decisionDays : null;
  const share = whole ? Math.min(100, Math.max(2, Math.round((waited! / whole) * 100))) : null;
  const at = e.nextStep ? e.steps.indexOf(e.nextStep) : -1;
  return (
    <div className="mt-4 border-2 border-foreground bg-card">
      <h4 className="flex items-center gap-2 bg-foreground px-4 py-2 text-sm font-semibold text-background">
        <HourglassMediumIcon className="size-4 shrink-0" weight="bold" aria-hidden="true" />
        USCIS&apos;s own estimate
      </h4>{" "}
      <div className="p-4">
        {e.decisionDays === null ? null : e.decisionDays === 0 ? (
          <p className="font-heading text-2xl font-bold">The count has reached zero</p>
        ) : (
          <p className="font-heading text-2xl font-bold">
            About {count(e.decisionDays)} to a decision
            <span className="block font-sans text-base font-normal text-soft">
              That&apos;s around {shortDate(e.decisionOn)}, counted from {e.copiedOn === today ? "today" : shortDate(e.copiedOn)}.
            </span>
          </p>
        )}{" "}
        {share !== null ? (
          <div className="mt-4">
            <div className="flex h-3 border-2 border-foreground" aria-hidden="true">
              <span className="block bg-data-warn" style={{ width: `${share}%` }} />
            </div>{" "}
            <p className="mt-1.5 flex justify-between gap-3 text-sm text-soft">
              <span>
                Filed {shortDate(e.startedOn)}, {count(waited!)} so far
              </span>{" "}
              <span className="text-right">{shortDate(e.decisionOn)}</span>
            </p>
          </div>
        ) : null}{" "}
        {e.steps.length > 0 ? (
          <ol className="mt-4 space-y-2" aria-label="The steps, in USCIS's words">
            {e.steps.map((s, i) => (
              <li key={s} className={cn("flex items-start gap-3 text-base", i === at ? "font-semibold" : "text-soft")}>
                <span aria-hidden="true" className={cn("mt-1.5 size-3 shrink-0 border-2 border-foreground", i === at ? "bg-data-warn" : i < at ? "bg-foreground" : "bg-card")} />
                <span>
                  {s}
                  {i === at ? <span className="font-normal text-soft">: next{e.stepDays ? `, in about ${count(e.stepDays)}` : ""}</span> : null}
                </span>
              </li>
            ))}
          </ol>
        ) : null}{" "}
        <p className="mt-4 text-sm text-muted-foreground">
          <KeepWhole>
            {(e.setDaysAgo && e.decisionWas ? `USCIS set this ${count(e.setDaysAgo)} earlier, at ${count(e.decisionWas)}. ` : "") +
              "It's USCIS's guess: it drops by one a day, and it can jump back up when USCIS sets a new one." +
              (e.late ? " USCIS marks this case as past its normal time." : "")}
          </KeepWhole>
        </p>{" "}
        {e.receipt === null ? (
          <p className="mt-3 border-l-4 border-data-info pl-3 text-base">
            This answer doesn&apos;t name its case, so it can&apos;t be saved by itself. Paste the address you opened on the line above it, and it can.
          </p>
        ) : null}{" "}
        {page ? (
          <Link href={`/uscis-processing-times/${page.slug}`} className="link mt-2 inline-flex min-h-11 items-center text-base">
            {keepWhole(`How long the ${page.form} has really taken`)}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
