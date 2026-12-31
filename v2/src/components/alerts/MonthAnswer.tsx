import { IntentLink } from "@/components/ui/intent-link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { Verdict } from "@/components/tools/Insight";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatMonthShort } from "@/lib/dolFormat";
import { cn } from "@/lib/utils";
import { monthIndex, monthYear } from "@convex/lib/months";

/** The longest run of months drawn a cell each; past it a cell is too thin to count, and the sentence carries it. */
const MOST_CELLS = 24;

/**
 * What picking a month answers, before any address is asked for: whether the agency has reached it, how many months
 * lie between, and the page that says more. The box is always in the page, so a screen reader hears it fill.
 */
export function MonthAnswer({ mine, at, standing, more, link }: {
  /** The month picked, "YYYY-MM"; empty while nothing is. */
  mine: string;
  /** The month the agency is on, and the sentence that says so with its source and day. */
  at: string | null;
  standing: string | null;
  /** Anything more known about the month itself ("9% of ... are decided"). */
  more?: string | null;
  link?: { href: string; label: string } | null;
}) {
  const months = mine && at ? monthIndex(mine) - monthIndex(at) : null;
  const known = mine !== "" && (standing !== null || Boolean(more));
  return (
    <div role="status" aria-live="polite">
      {known ? (
        <div className="mt-4 max-w-3xl border-2 border-foreground bg-card p-4">
          <p className="text-base leading-relaxed">
            {months === null ? null : (
              <>
                <Verdict direction={months <= 0 ? "good" : "warn"}>{months < 0 ? "Already reached" : months === 0 ? "On it now" : "Not yet"}</Verdict>{" "}
              </>
            )}
            {standing ? keepWhole(standing) : null}{" "}
            {months !== null && months > 0 ? `${monthYear(mine)} comes ${months === 1 ? "next" : `${months} months after that`}.` : null}{" "}
            {more ? keepWhole(more) : null}
          </p>{" "}
          {months !== null && months > 0 && months < MOST_CELLS ? (
            <div aria-hidden="true" className="mt-3 max-w-xl">
              <div className="flex h-5 border-2 border-foreground">
                {Array.from({ length: months + 1 }, (_, i) => (
                  <span key={i} className={cn("flex-1 border-foreground", i > 0 && "border-l-2", i === 0 ? "bg-primary" : i === months ? "bg-data-warn" : "bg-card")} />
                ))}
              </div>{" "}
              <div className="mt-1 flex justify-between gap-3 text-sm font-semibold tabular-nums">
                <span>
                  Now: <span className="whitespace-nowrap">{formatMonthShort(at)}</span>
                </span>{" "}
                <span className="text-right">
                  Yours: <span className="whitespace-nowrap">{formatMonthShort(mine)}</span>
                </span>
              </div>
            </div>
          ) : null}{" "}
          {link ? (
            <IntentLink href={link.href} className="link mt-1 inline-flex min-h-11 items-center gap-1.5 font-semibold">
              {keepWhole(link.label)} <ArrowRightIcon weight="bold" className="size-4 shrink-0" aria-hidden="true" />
            </IntentLink>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
