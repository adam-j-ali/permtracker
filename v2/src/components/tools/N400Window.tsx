import { hangInward } from "@/components/data/hangInward";
import { N400_EARLY_FILING_DAYS } from "@/lib/perm";
import { daysBetween } from "@/lib/time";
import { cn } from "@/lib/utils";
import { longDate } from "@convex/lib/months";

/** The window takes the middle third of the line, so a today well before or after it still has room. */
const OPENS_AT = 100 / 3;
const ENDS_AT = 200 / 3;

/**
 * The early filing window on one line: the day it opens, the day the wait ends, and today. Every day comes in from
 * the caller's rule; before there's a date it's drawn with the two ends named and no days.
 */
export function N400Window({ opens, ends, years, today, className }: {
  opens: string | null;
  ends: string | null;
  years: number;
  today: string;
  className?: string;
}) {
  const span = opens && ends ? daysBetween(opens, ends) : 0;
  const at = opens && span > 0 ? OPENS_AT + (daysBetween(opens, today) / span) * (ENDS_AT - OPENS_AT) : null;
  const now = at === null ? null : Math.min(100, Math.max(0, at));
  const nowWord = at === null ? "" : at < 0 ? "Today is earlier" : at > 100 ? "Today is later" : "Today";
  const opensWords = opens ? longDate(opens) : "You can apply";
  const endsWords = ends ? longDate(ends) : `${years} years complete`;
  const words = [`The ${N400_EARLY_FILING_DAYS} day window: opens ${opens ? longDate(opens) : "before your wait ends"}`, `the wait ends ${endsWords}`, opens ? `today is ${longDate(today)}` : null]
    .filter(Boolean)
    .join(", ");
  return (
    // Left out of an embedded frame, whose height is fixed.
    <div data-embed-hide role="img" aria-label={`${words}.`} className={className}>
      <div aria-hidden="true">
        <div className="grid grid-cols-2 gap-3 text-sm leading-tight">
          <p className="text-right">
            Window opens<span className="block font-heading text-base font-bold">{opensWords}</span>
          </p>{" "}
          <p>
            Wait ends<span className="block font-heading text-base font-bold">{endsWords}</span>
          </p>
        </div>{" "}
        <div className="relative mt-2 h-8 border-2 border-foreground bg-background">
          {/* The words take the half of the window today's mark isn't in. */}
          <span className={cn("absolute inset-y-0 flex items-center bg-primary px-2 text-sm font-bold text-primary-foreground", now === null ? "justify-center" : now < 50 ? "justify-end" : "justify-start")} style={{ left: `${OPENS_AT}%`, width: `${ENDS_AT - OPENS_AT}%` }}>
            {`${N400_EARLY_FILING_DAYS} days`}
          </span>
          {now === null ? null : <span className="absolute -inset-y-2 w-1.5 -translate-x-1/2 bg-foreground ring-2 ring-background" style={{ left: `${now}%` }} />}
        </div>{" "}
        {now === null ? null : (
          <div className="relative mt-2 h-5 text-sm font-bold">
            <span className={cn("absolute whitespace-nowrap", hangInward(now))} style={{ left: `${now}%` }}>{nowWord}</span>
          </div>
        )}
      </div>
    </div>
  );
}
