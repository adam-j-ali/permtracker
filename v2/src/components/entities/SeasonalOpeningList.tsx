"use client";

import { useSyncExternalStore } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import type { SeasonalOpening } from "@/lib/db/seasonalOpenings";
import { CARD_TITLE } from "@/lib/pageTitle";
import { stillTaking } from "@/lib/seasonalOpen";
import { formatInt } from "@/lib/format";
import { formatWage, looksYearly, LOOKS_YEARLY_SHORT } from "@/lib/wageFormat";
import { longDate, shortDate } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";

const PAGE = 5;
const noChange = () => () => {};

/**
 * The page is kept for up to a month, so the reader's own day drops a job that
 * has closed since it was drawn.
 */
export function SeasonalOpeningList({
  openings,
  readOn,
  drawnOn,
  className,
}: {
  openings: SeasonalOpening[];
  /** The day DOL's job site was last read, or null when that isn't known. */
  readOn: string | null;
  drawnOn: string;
  className?: string;
}) {
  const today = useSyncExternalStore(noChange, () => easternDay(), () => drawnOn);
  const open = openings.filter((o) => stillTaking(o.applyBy, today));
  if (!open.length) return null;
  return (
    <section aria-labelledby="openings-h" className={className ?? "mt-8"}>
      <h2 id="openings-h" className={CARD_TITLE}>
        Seasonal jobs taking applications
      </h2>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>{`From DOL's job site${readOn ? `, read ${longDate(readOn)}` : ""}. DOL's rules have an H-2A employer take US applicants until halfway through the work period, and an H-2B employer until 21 days before it starts.`}</KeepWhole>
      </p>{" "}
      <ul id="seasonal-openings" className="mt-3 divide-y divide-border border-y-2 border-border">
        {open.map((o) => {
          const pay = formatWage(o.wage, o.wageUnit);
          const title = o.jobTitle ?? "Seasonal job";
          return (
            <li key={o.caseNumber} className="grid grid-cols-1 gap-x-6 py-3 sm:grid-cols-[minmax(0,1fr)_auto] [&>*]:min-w-0">
              <div>
                <p className="text-base font-bold">{title}</p>{" "}
                <p className="text-base text-soft">
                  {[
                    [o.city, o.state].filter(Boolean).join(", "),
                    o.workers ? `${formatInt(o.workers)} ${o.workers === 1 ? "worker" : "workers"}` : null,
                    pay && looksYearly(o.wage, o.wageUnit) ? `${pay} (${LOOKS_YEARLY_SHORT})` : pay,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>{" "}
                <p className="text-base text-soft">{`Work ${shortDate(o.beginDate)}${o.endDate ? ` to ${shortDate(o.endDate)}` : ""}`}</p>
              </div>{" "}
              <div className="sm:text-right">
                <p className="text-base font-bold">{`Apply by ${shortDate(o.applyBy)}`}</p>{" "}
                <a
                  href={`https://seasonaljobs.dol.gov/jobs/${encodeURIComponent(o.caseNumber)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link inline-flex min-h-11 items-center gap-1.5 font-semibold"
                >
                  See it on DOL&apos;s job site
                  <span className="sr-only">{`: ${title}, ${o.caseNumber} (opens in a new tab)`}</span>
                  <ArrowSquareOutIcon aria-hidden="true" weight="bold" className="size-4" />
                </a>
              </div>
            </li>
          );
        })}
      </ul>{" "}
      <ListPages listId="seasonal-openings" total={open.length} perPage={PAGE} phonePerPage={PAGE} paramKey="openings" noun="jobs" />
    </section>
  );
}
