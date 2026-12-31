/**
 * One saved receipt's updates from the person's own USCIS account, as lines its case page and timeline show
 * (convex/uscisAccountReads.ts `updatesMine`). Pure, so it's tested without Convex. Which case and which receipt the
 * lines go under is the site's rule (src/lib/uscis/accountUpdates.ts `updatesForCase`), read where the case is.
 *
 * Each line is a day and what happened that day, newest first:
 * - an update with a code: the code and its few words from the one code table (src/lib/uscis/accountCodes.ts), or
 *   "Not in our list yet";
 * - an update with no code: a new date, said as that;
 * - a silent update (USCIS's timestamp moved with no new code or status, `silentUpdate`): said as only that. USCIS
 *   doesn't say what changed, so it's never called a step, a review or anyone's touch.
 *
 * Read on the server, so the code table stays out of the case page's bundle.
 */
import { NOT_LISTED, NO_CODE, SILENT_ONLY, accountCode } from "../../src/lib/uscis/accountCodes";
import { easternDay } from "./time";

export interface AccountUpdateLine {
  /** The Eastern day: the update's own, or the day USCIS's timestamp moved to. */
  on: string;
  code: string | null;
  /** The code's few words from the one table, or what a line with no code is. */
  meaning: string;
  /** Only USCIS's timestamp moved. */
  silent: boolean;
  /** The person typed it in; the account itself hasn't shown it here. */
  typed?: boolean;
  /** What to do, on the newest coded line only (an older code's step has usually passed), when the table names something. */
  todo?: string;
}

/** A receipt's updates, silent timestamps and typed updates as lines, newest first; a typed one the account shows too is one line, the account's. */
export function updateLines(read: {
  updates: readonly { on: string; code?: string | null }[];
  silentAt?: readonly string[];
  typed?: readonly { on: string; code?: string | null }[];
}): AccountUpdateLine[] {
  const coded = read.updates.map((u): AccountUpdateLine => {
    const code = u.code ?? null;
    return { on: u.on, code, meaning: code ? (accountCode(code)?.short ?? NOT_LISTED) : NO_CODE, silent: false };
  });
  const silent = (read.silentAt ?? []).flatMap((stamp): AccountUpdateLine[] => {
    const at = Date.parse(stamp);
    return Number.isFinite(at) ? [{ on: easternDay(at), code: null, meaning: SILENT_ONLY, silent: true }] : [];
  });
  const known = new Set([...coded, ...silent].map((l) => `${l.on}|${l.code ?? ""}`));
  const typed = (read.typed ?? [])
    .filter((u) => !known.has(`${u.on}|${u.code ?? ""}`))
    .map((u): AccountUpdateLine => {
      const code = u.code ?? null;
      return { on: u.on, code, meaning: code ? (accountCode(code)?.short ?? NOT_LISTED) : SILENT_ONLY, silent: !code, typed: true };
    });
  // Newest day first; on one day, a coded update before a bare date, and both before a silent one.
  const rank = (l: AccountUpdateLine) => (l.silent ? 2 : l.code ? 0 : 1);
  const lines = [...coded, ...silent, ...typed].sort((a, b) => b.on.localeCompare(a.on) || rank(a) - rank(b) || (a.code ?? "").localeCompare(b.code ?? ""));
  // Two codes on the newest day: either can carry the step, so the first that does speaks.
  const newestDay = lines.find((l) => l.code)?.on;
  const at = lines.findIndex((l) => l.on === newestDay && accountCode(l.code)?.todo);
  const todo = at < 0 ? undefined : accountCode(lines[at]!.code)?.todo;
  return todo ? lines.map((l, i) => (i === at ? { ...l, todo } : l)) : lines;
}
