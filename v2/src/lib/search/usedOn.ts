/**
 * A wage request's number also finds the PERM cases that used it (Dec 22 2026): a search by case number, typed alone
 * or in a list, reads the decided PERM cases DOL's file names the request on and lists them beside it. DOL names the
 * request only once it decides the PERM, so a case still waiting can't be found this way.
 */
import { permsUsing } from "@/lib/db/caseLinks";
import { softFail } from "@/lib/softRead";

import { NUMBERS_MAX } from "./numbers";
import { idOf } from "./plan";
import type { SearchQuery } from "./query";

/** A PERM job's wage request: the only kind a PERM case names, but for a few visa jobs' requests. */
const WAGE_REQUEST = /^P-\d{3}-\d{5}-\d+$/;

export interface UsedOn {
  /** The query to read with: the numbers asked for and the PERM cases that used them. The one asked, when there are none. */
  query: SearchQuery;
  /** What was added, in words, for the reader. */
  linked: string[];
}

export async function withPermsUsing(q: SearchQuery): Promise<UsedOn> {
  const direct = idOf(q.text);
  const numbers = direct?.kind === "dol" ? [direct.caseNumber] : direct ? [] : (q.numbers ?? []);
  const wages = numbers.filter((n) => WAGE_REQUEST.test(n));
  // A search narrowed to programs without PERM lists no PERM case.
  if (wages.length === 0 || (q.programs.length > 0 && !q.programs.includes("perm"))) return { query: q, linked: [] };
  const room = NUMBERS_MAX - numbers.length;
  const found = await permsUsing(wages, room + 1).catch(softFail("search/usedOn.permsUsing", null));
  if (found === null) return { query: q, linked: ["The PERM cases that used this wage request couldn't be read just now"] };
  const added = [...new Set(found.map((f) => f.caseNumber))].filter((n) => !numbers.includes(n));
  if (added.length === 0) return { query: q, linked: [] };
  const shown = added.slice(0, room);
  const used = [...new Set(found.map((f) => f.wageRequest))];
  const which = used.length === 1 ? `wage request ${used[0]}` : `${used.length} of these wage requests`;
  const linked =
    added.length > room
      ? `More than ${shown.length} decided PERM cases used ${which}: ${shown.length} are listed too`
      : shown.length === 1
        ? `PERM case ${shown[0]} used ${which}, so it's listed too`
        : `${shown.length} decided PERM cases used ${which}, so they're listed too`;
  return { query: { ...q, text: direct ? null : q.text, numbers: [...numbers, ...shown] }, linked: shown.length > 0 ? [linked] : [] };
}
