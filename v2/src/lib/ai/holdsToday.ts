/**
 * What holds today for the thing a person asked about, from our own record, written into the turn itself. Left to a
 * tool, it depended on which one the model chose: a question about a Haitian client's TPS went to a web search, and the
 * answer never learned that TPS for Haiti had ended. Pure.
 */
import { abroadNow } from "@/lib/consular/abroadNow";
import { tpsNow } from "@/lib/tpsPage";

export const holdsToday = (said: string, today: string): string[] => [...(tpsNow(said, today) ?? []), ...(abroadNow(said) ?? [])];

const THEIR_CASES = /\b(my|our) (open |active |pending )?(cases?|clients?|perms?|filings?)\b/i;

/** Whether someone who manages cases asked how something bears on their own: the reply reads them, and never offers to. */
export const asksTheirCases = (said: string): boolean => THEIR_CASES.test(said);
