"use client";

import { useEffect, useState } from "react";
import { CheckIcon, SlidersHorizontalIcon } from "@phosphor-icons/react";

import { FilterPanel, sectionActive, sectionsFor, type FilterSection } from "./FilterPanel";
import { useFacets } from "./useFacets";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { chipsOf } from "@/lib/search/address";
import { dolAsked, EMPTY_QUERY, type SearchQuery } from "@/lib/search/query";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The filters on a phone: one button that says how many are on, opening a sheet from the bottom of the screen.
 *
 * Choices in the sheet wait: each pick only recounts, and the button at the foot says how many cases the picks would
 * show ("Show 1,204 cases"), so a reader can try several before the list behind moves once. Closing the sheet any
 * other way keeps the search as it was.
 *
 * With `quick`, every section of the panel is also a button of its own on the page (Sort, Program, Status, Filed ...),
 * marked when it holds a choice, so a reader sees every way to narrow and order the cases before opening anything; each
 * opens the sheet at its section.
 */
export function FilterSheet({
  query,
  carried,
  onApply,
  socNames,
  names,
  quick = false,
  openSections,
  className,
}: {
  query: SearchQuery;
  carried?: URLSearchParams;
  onApply: (next: SearchQuery) => void;
  socNames?: Record<string, string>;
  names?: { employers: Record<string, string>; firms: Record<string, string>; pages?: Record<string, string> };
  /** `wide`: the section buttons from a tablet up, where a phone has its own buttons of the same names under the answer. */
  quick?: boolean | "wide";
  /** With `quick`: how many sections stand as buttons of their own; the others sit behind the sheet's button. A section holding a choice always shows. */
  openSections?: number;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(query);
  const [section, setSection] = useState<FilterSection | null>(null);
  // Opened at a section: scrolled to it once the sheet has drawn.
  useEffect(() => {
    if (!open || !section) return;
    const t = setTimeout(() => document.getElementById(`sheet-sec-${section}`)?.scrollIntoView({ block: "start" }), 60);
    return () => clearTimeout(t);
  }, [open, section]);
  const openAt = (key: FilterSection | null) => {
    setDraft(query);
    setSection(key);
    setOpen(true);
  };
  // The courts or a list of records picked alone hold no DOL cases: the button names no case count for them.
  const cases = dolAsked(draft);
  const others = !draft.court.on ? "rows" : draft.court.cases.kind ? "cases" : "decisions";
  const counts = useFacets(draft, carried, open && cases);
  const active = chipsOf(query, {}).filter((c) => c.id !== "text").length;
  const n = cases ? counts.total : null;

  // The sheet sorts DOL's cases alone; the court decisions and the record lists sort by their own columns.
  const title = dolAsked(query) ? "Filters and sort" : "Filters";

  const trigger = (
    <DialogTrigger className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>
      <SlidersHorizontalIcon aria-hidden="true" className="size-5" />{" "}
      <span>{active ? `${title} (${active})` : title}</span>
    </DialogTrigger>
  );
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setDraft(query);
          setSection(null);
        }
        setOpen(next);
      }}
    >
      <div className={className}>
        {quick ? null : trigger}
        {quick ? (
          // The sheet's own button leads the list, so the sections take no row of their own on a phone.
          <ul className="flex flex-wrap gap-2" aria-label="Filter or sort by">
            <li>{trigger}</li>{" "}
            {/* The same names head the answer's own choices on that page, so these say what they do. */}
            {quick === "wide" ? (
              <li aria-hidden="true" className="flex min-h-11 items-center text-sm font-semibold max-sm:hidden">
                Narrow to
              </li>
            ) : null}{" "}
            {sectionsFor(query)
              .filter(([key], i) => openSections === undefined || i < openSections || sectionActive(query, key))
              .map(([key, label]) => {
              const on = sectionActive(query, key);
              return (
                <li key={key} className={quick === "wide" ? "max-sm:hidden" : undefined}>
                  <button
                    type="button"
                    onClick={() => openAt(key)}
                    className={cn(
                      "inline-flex min-h-11 items-center gap-1.5 border-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      on ? "border-foreground bg-card font-semibold" : "border-border bg-card hover:border-foreground",
                    )}
                  >
                    {on ? <CheckIcon aria-hidden="true" className="size-4" weight="bold" /> : null}
                    {quick === "wide" ? <span className="sr-only">Narrow to{" "}</span> : null}
                    <span>{label}</span>
                    {on ? <span className="sr-only"> (set)</span> : null}
                  </button>{" "}
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
      <DialogContent className="top-auto bottom-0 left-0 z-[70] grid max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 border-x-0 border-b-0 p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-none">
        <div className="border-b-2 border-border px-4 pt-4 pb-3 pr-14">
          <DialogTitle>{title}</DialogTitle>{" "}
          <DialogDescription>
            {cases ? "Each pick recounts the cases. The list changes when you press Show." : `The ${others} change when you press Show.`}
          </DialogDescription>
        </div>{" "}
        <div className="overflow-y-auto px-4 py-4">
          <FilterPanel
            query={draft}
            onChange={setDraft}
            facets={counts.facets}
            onNeed={counts.need}
            socNames={socNames}
            names={names}
            idPrefix="sheet"
            openSection={section}
            withSort
          />
        </div>{" "}
        <div className="flex gap-2 border-t-2 border-border px-4 py-3">
          <button
            type="button"
            onClick={() => setDraft({ ...EMPTY_QUERY, text: draft.text, sort: draft.sort, per: draft.per })}
            className={cn(buttonVariants({ variant: "outline", size: "lg" }), "shrink-0")}
          >
            Clear
          </button>{" "}
          <button
            type="button"
            onClick={() => {
              onApply({ ...draft, page: 1 });
              setOpen(false);
            }}
            aria-live="polite"
            className={cn(buttonVariants({ size: "lg" }), "min-w-0 flex-1")}
          >
            {!cases ? `Show ${others}` : n === null ? "Show cases" : `Show ${formatInt(n)} ${n === 1 ? "case" : "cases"}`}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
