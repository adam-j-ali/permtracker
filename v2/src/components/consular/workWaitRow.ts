import type { BarRow } from "@/components/data/BarRows";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { WORK_WAIT, waitBarDays, waitWords, type WaitCell } from "@/lib/visaWaits";

/** The search's choice for the work-visa wait: its key in lowercase, hyphenated (recordSets.ts). */
const WORK_COLUMN = WORK_WAIT.replace(/[^A-Za-z0-9]+/g, "-").toLowerCase();

/** A consulate's next work-visa interview as a bar: yellow for the longest waits, and a press opens its row in the search. */
export function workWaitRow(c: WaitCell, longest: number, reading: string, names: readonly string[]): BarRow {
  const words = waitWords(c);
  const days = waitBarDays(c);
  return {
    key: c.post,
    href: searchOn() && onlyName(c.post, names) ? searchRows("visa-waits", { reading, post: c.post, column: WORK_COLUMN }) : undefined,
    label: c.post,
    value: days,
    text: words,
    nullText: words,
    tone: days !== null && days >= longest * 0.6 ? "yellow" : "blue",
    tip: `${c.post}\nNext work-visa interview: ${words}\nState printed "${c.waitText}"`,
  };
}
