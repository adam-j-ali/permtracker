"use client";

import { CaseFinder } from "@/components/tools/CaseFinder";

/** The lines filed through a PERM, whose priority date is the day DOL received it: the ones the date finder serves. */
export const PERM_FILED_LINES: ReadonlySet<string> = new Set(["EB2", "EB3", "EW3"]);
const NAME_LABEL = "Don’t know your filing date? Type your employer’s name";
const PERM_PROGRAMS = ["perm"] as const;

/**
 * Under a priority date box: the person's own PERM found by employer name, and its filing day put in the box. It
 * fills that date and nothing else. An embed hides it: the lookup it asks needs this site's own browser check.
 */
export function FilingDateFinder({ date, onDate, source, className }: { date: string; onDate: (day: string) => void; source: string; className?: string }) {
  return (
    <div data-embed-hide className={className}>
      <CaseFinder
        programs={PERM_PROGRAMS}
        day={date}
        onDay={onDate}
        nameLabel={NAME_LABEL}
        pickLabel="Use this date"
        onPick={(c) => onDate(c.filedOn)}
        pickable={(c) => Boolean(c.filedOn)}
        source={source}
      />
    </div>
  );
}
