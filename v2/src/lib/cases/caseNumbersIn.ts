/**
 * The DOL case numbers in a paste that a case can start from. One reader for the "add by number" box
 * (AddByNumberDialog) and the assistant (src/lib/ai/caseActions.ts).
 */
import { carriesToMyCases, workVisaCaseFor } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

export const MAX_NUMBERS = 50;

/** A number a case can start from: a PERM case, a wage request, an H-1B's LCA, or an H-2A, H-2B or (once open) CW-1 application. */
const startsACase = (n: string, cw1: boolean): boolean => {
  if (carriesToMyCases(n)) return true;
  const kind = workVisaCaseFor(n)?.caseType;
  return kind !== undefined && (kind !== "cw1" || cw1);
};

/** The numbers a paste holds that a case can start from, each once, the first 50 (`all`: every one). */
export function numbersIn(text: string, cw1 = false): { numbers: string[]; over: number; others: number; all: string[] } {
  const seen = new Set<string>();
  let others = 0;
  for (const raw of text.split(/[\s,;|]+/)) {
    if (!raw) continue;
    const n = tidyCaseNumber(raw).toUpperCase();
    if (startsACase(n, cw1)) seen.add(n);
    else if (/\d{3,}/.test(raw)) others += 1;
  }
  const all = [...seen];
  return { numbers: all.slice(0, MAX_NUMBERS), over: Math.max(0, all.length - MAX_NUMBERS), others, all };
}
