"use client";

import { useState } from "react";
import { SlidersHorizontalIcon } from "@phosphor-icons/react";

import { FilterPanel } from "./FilterPanel";
import { useFacets } from "./useFacets";
import { buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { chipsOf } from "@/lib/search/address";
import { EMPTY_QUERY, type SearchQuery } from "@/lib/search/query";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";

/**
 * The filters on a phone: one button that says how many are on, opening a sheet from the bottom of the screen.
 *
 * Choices in the sheet wait: each pick only recounts, and the button at the foot says how many cases the picks would
 * show ("Show 1,204 cases"), so a reader can try several before the list behind moves once. Closing the sheet any
 * other way keeps the search as it was.
 */
export function FilterSheet({
  query,
  carried,
  onApply,
  socNames,
  className,
}: {
  query: SearchQuery;
  carried?: URLSearchParams;
  onApply: (next: SearchQuery) => void;
  socNames?: Record<string, string>;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(query);
  const counts = useFacets(draft, carried, open);
  const active = chipsOf(query, {}).filter((c) => c.id !== "text").length;
  const n = counts.total;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) setDraft(query);
        setOpen(next);
      }}
    >
      <DialogTrigger className={cn(buttonVariants({ variant: "outline" }), "min-h-11", className)}>
        <SlidersHorizontalIcon aria-hidden="true" className="size-5" />{" "}
        <span>{active ? `Filters (${active})` : "Filters"}</span>
      </DialogTrigger>
      <DialogContent className="top-auto bottom-0 left-0 z-[70] grid max-h-[88dvh] w-full max-w-none translate-x-0 translate-y-0 grid-rows-[auto_minmax(0,1fr)_auto] gap-0 border-x-0 border-b-0 p-0 pb-[env(safe-area-inset-bottom)] sm:max-w-none">
        <div className="border-b-2 border-border px-4 pt-4 pb-3 pr-14">
          <DialogTitle>Filters</DialogTitle>{" "}
          <DialogDescription>Each pick recounts the cases. The list changes when you press Show.</DialogDescription>
        </div>{" "}
        <div className="overflow-y-auto px-4 py-4">
          <FilterPanel query={draft} onChange={setDraft} facets={counts.facets} onNeed={counts.need} socNames={socNames} idPrefix="sheet" />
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
            {n === null ? "Show cases" : `Show ${formatInt(n)} ${n === 1 ? "case" : "cases"}`}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
