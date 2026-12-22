import { cleanAnswerQuery, lookupAnswer } from "@/lib/api/answerLookup";
import { keylessGet, keylessOptions } from "@/lib/api/keyless";

export const dynamic = "force-dynamic";

/**
 * GET /v1/lookup/answer?q=...: the page of this site that answers a question about PERM, USCIS, the visa bulletin or a
 * consulate, as people word it. No key, under the same shared limits as the employer lookup (src/lib/api/keyless.ts).
 */
export const GET = keylessGet("answer", (url) => cleanAnswerQuery(url.searchParams.get("q")), (q) => lookupAnswer(q));

export const OPTIONS = keylessOptions;
