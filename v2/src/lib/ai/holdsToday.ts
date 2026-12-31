/**
 * What holds today for the thing a person asked about, from our own record, written into the turn itself. Left to a
 * tool, it depended on which one the model chose: a question about a Haitian client's TPS went to a web search, and the
 * answer never learned that TPS for Haiti had ended. Pure.
 */
import { nationalitiesAsCountries } from "@convex/lib/nationalities";
import { CAP_GAP_RULES, N400_RULES } from "@/lib/calculatorRules";
import { abroadNow } from "@/lib/consular/abroadNow";
import { tpsNow } from "@/lib/tpsPage";

/** "How early can I apply for citizenship?": the marriage rule's own condition was the part an answer left out. */
const CITIZENSHIP = /\b(n-?400|citizenship|naturali[sz]\w*)\b/i;
const HOW_EARLY = /\b(early|earlier|earliest|soon|when can|eligible|90)\b/i;

/** OPT running into an H-1B: handed our guide's April 1, an answer still gave the October 1 it was before January 2025. */
const CAP_GAP = /\bcap[- ]?gap\b|\bopt\b.*\bh-?1b\b|\bh-?1b\b.*\bopt\b/is;

export function holdsToday(said: string, today: string): string[] {
  const line = nationalitiesAsCountries(said);
  return [
    ...(tpsNow(line, today) ?? []),
    ...(abroadNow(line) ?? []),
    ...(CITIZENSHIP.test(said) && HOW_EARLY.test(said) ? N400_RULES : []),
    ...(CAP_GAP.test(said) ? CAP_GAP_RULES : []),
  ];
}

const THEIR_CASES = /\b(my|our) (open |active |pending )?(cases?|clients?|perms?|filings?)\b/i;

/** Whether someone who manages cases asked how something bears on their own: the reply reads them, and never offers to. */
export const asksTheirCases = (said: string): boolean => THEIR_CASES.test(said);
