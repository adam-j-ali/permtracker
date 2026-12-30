"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import type { JobOpening } from "@/lib/db/jobOpenings";
import { formatInt } from "@/lib/format";
import { CARD_TITLE } from "@/lib/pageTitle";
import { OPEN_FOR_DAYS } from "@convex/lib/jobMatch";
import { longDate, shortDate } from "@convex/lib/months";
import { dayNumber, easternDay } from "@convex/lib/time";

import { JobPlaceLinks } from "./JobPlaceLinks";

const PAGE = 5;
const noChange = () => () => {};
const SPONSOR = { yes: "The posting says it sponsors visas.", no: "The posting says it doesn't sponsor visas." };

/**
 * The page is kept after it's drawn, so the reader's own day drops a list read
 * more than three days before (OPEN_FOR_DAYS).
 */
export function JobOpeningList({
  openings,
  total,
  drawnOn,
  className,
  children,
}: {
  openings: JobOpening[];
  total: number;
  drawnOn: string;
  className?: string;
  /** The follow form, under the list and gone with it: a list we haven't read lately can't be followed either. */
  children?: ReactNode;
}) {
  const today = useSyncExternalStore(noChange, () => easternDay(), () => drawnOn);
  const open = openings.filter((o) => dayNumber(today) - dayNumber(o.readDay) <= OPEN_FOR_DAYS);
  if (!open.length) return null;
  const read = open.map((o) => o.readDay).sort()[0]!;
  const lists = [...new Set(open.map((o) => o.list))];
  return (
    <section aria-labelledby="jobs-h" className={className ?? "mt-8"}>
      <h2 id="jobs-h" className={CARD_TITLE}>
        Jobs open now
      </h2>{" "}
      <p className="mt-1 max-w-3xl text-base leading-relaxed text-soft">
        <KeepWhole>{`Read ${longDate(read)} from the ${lists.join(" and ")} job ${lists.length === 1 ? "list" : "lists"}, which this employer's own site links to. A past green card filing doesn't mean a job comes with sponsorship.`}</KeepWhole>
        {total > openings.length ? ` US jobs come first; these are ${formatInt(openings.length)} of ${formatInt(total)}.` : " US jobs come first."}
      </p>{" "}
      <ul id="job-openings" className="mt-3 divide-y divide-border border-y-2 border-border">
        {open.map((o) => (
          <li key={o.places[0]!.url} className="grid grid-cols-1 gap-x-6 py-3 transition-colors hover:bg-accent sm:grid-cols-[minmax(0,1fr)_auto] [&>*]:min-w-0">
            <div className="break-words">
              <p className="text-base font-bold">
                <KeepWhole>{o.title}</KeepWhole>
              </p>{" "}
              <p className="text-base text-soft">
                {[o.places.length === 1 ? o.places[0]!.place : null, o.posted ? `Posted ${shortDate(o.posted)}` : null].filter(Boolean).join(" · ")}
              </p>{" "}
              {o.sponsor ? <p className="text-base text-soft">{SPONSOR[o.sponsor]}</p> : null}{" "}
              {o.places.length > 1 ? <JobPlaceLinks title={o.title} places={o.places} /> : null}
            </div>{" "}
            {o.places.length === 1 ? (
              <div className="sm:text-right">
                <a href={o.places[0]!.url} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center gap-1.5 font-semibold">
                  See the posting
                  <span className="sr-only">{`: ${o.title} (opens in a new tab)`}</span>
                  <ArrowSquareOutIcon aria-hidden="true" weight="bold" className="size-4" />
                </a>
              </div>
            ) : null}
          </li>
        ))}
      </ul>{" "}
      <ListPages listId="job-openings" total={open.length} perPage={PAGE} phonePerPage={PAGE} paramKey="jobs" noun="jobs" />{" "}
      <IntentLink href="/sponsor-finder?view=jobs" className="link mt-3 inline-flex min-h-11 items-center text-base">
        Open jobs at other employers that have filed PERM
      </IntentLink>{" "}
      {children}
    </section>
  );
}
