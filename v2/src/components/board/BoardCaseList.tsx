import type { ReactNode } from "react";

import { MasterSearch } from "@/components/search/MasterSearch";
import { IntentLink } from "@/components/ui/intent-link";
import type { SearchPreset } from "@/lib/search/presets";
import { longDate } from "@convex/lib/months";

/**
 * A board's list of cases (the wage request, LCA and seasonal boards, audit item 2, Dec 9 2026): the one search,
 * preset to the board's program, drawn around the board's own figures. The box first (the board's case box), the
 * board's right now, pick and pictures between, then the filters and the list in short pages under #browse, which the
 * board's chapter bar and its month table's links name. Each board says in its own words what a search reads.
 *
 * The page passes this as the board's slot, so a frame of the board (/embed/*), which can't pass the browser check the
 * search's route sits behind, never imports it (scripts/test_data_routes.py follows the imports).
 */
export function BoardCaseList({
  preset,
  path,
  noun,
  nouns,
  between,
  fileThrough,
  socNames,
  paused,
}: {
  preset: SearchPreset;
  /** The board's own address. */
  path: string;
  /** What the board's cases are called: "wage request", "wage requests". */
  noun: string;
  nouns: string;
  /** The board's right now, pick and pictures. */
  between: ReactNode;
  /** The last decision in DOL's quarterly file, where the board has the file's summary. */
  fileThrough?: string | null;
  socNames: Record<string, string>;
  /** SEARCH_API is off: the box stays and the list's place says it's paused. */
  paused: boolean;
}) {
  const through = fileThrough ? longDate(fileThrough) : null;
  return (
    <MasterSearch
      preset={preset}
      path={path}
      label={`Search ${nouns} by case number, employer, law firm or job title`}
      note="Have the number? Type it here: DOL is asked live."
      noteMore="The case's page can email you when it moves. Paste a list of case numbers to see them all at once."
      between={between}
      listId="browse"
      listTitle={`Browse every ${noun} DOL has confirmed`}
      socNames={socNames}
      paused={paused}
      emptyNote={
        <p>
          Pending filings arrive from DOL&apos;s nightly check and reach back only as far as the backfill has walked.
          Decided ones come from DOL&apos;s quarterly files{through ? ` (through ${through})` : ""}. Have the number? The{" "}
          <IntentLink href="/perm-case-status" className="link">
            status lookup
          </IntentLink>{" "}
          asks DOL directly.
        </p>
      }
    />
  );
}
