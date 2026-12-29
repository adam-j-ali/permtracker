import type { BarRow } from "@/components/data/BarRows";
import { onlyName, searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { waitColumnChoice } from "@/lib/visaWaitColumns";
import { NEXT_INTERVIEWS, cellKey, waitBarDays, waitWords, type WaitCell } from "@/lib/visaWaits";

/**
 * A consulate's next interview as a bar: yellow for the longest waits, or green and named when it's the shortest of
 * those drawn with it. A press opens its row in the search, or `href` where the caller has a better place.
 */
export function waitRow(
  c: WaitCell,
  longest: number,
  reading: string,
  names: readonly string[],
  { href, shortest = false }: { href?: string; shortest?: boolean } = {},
): BarRow {
  const words = waitWords(c);
  const days = waitBarDays(c);
  const kind = NEXT_INTERVIEWS.find((k) => k.visaClass === c.visaClass)?.label ?? "visa";
  return {
    key: c.post,
    href: href ?? (searchOn() && onlyName(c.post, names) ? searchRows("visa-waits", { reading, post: c.post, column: waitColumnChoice(cellKey(c)) }) : undefined),
    label: c.post,
    sub: shortest ? "Shortest" : undefined,
    value: days,
    text: words,
    nullText: words,
    tone: shortest ? "green" : days !== null && days >= longest * 0.6 ? "yellow" : "blue",
    tip: `${c.post}\nNext ${kind} interview: ${words}\nState printed "${c.waitText}"`,
  };
}
