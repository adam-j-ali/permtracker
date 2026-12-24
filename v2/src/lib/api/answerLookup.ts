/**
 * The page that answers a question, for the API and the MCP server: the site's own list of the questions people ask
 * (convex/lib/questions.ts), which its search boxes, its assistant and its Telegram bot read too. No database.
 */
import { SITE_URL } from "@/lib/constants/site";
import { questionFor, questionsByStep, TYPED_QUESTIONS } from "@/lib/search/questions";

import { OPT_ANSWER } from "./readWords";
import type { ReadResult } from "./reads";

export const QUESTION_MIN = 3;
export const QUESTION_MAX = 300;

export interface AnswerLookup {
  query: string;
  question: string;
  /** The answer itself, for a question that names all it takes to work one out (a premium deadline, the I-140 filing window). */
  answer?: string;
  step: string;
  url: string;
  /** The other questions answered for the same step. */
  related: { question: string; url: string }[];
}

export function cleanAnswerQuery(raw: string | null): { ok: true; value: string } | { ok: false; message: string } {
  const q = (raw ?? "").trim();
  if (q.length < QUESTION_MIN || q.length > QUESTION_MAX) {
    return { ok: false, message: `Send a question, ${QUESTION_MIN} to ${QUESTION_MAX} characters, as ?q=.` };
  }
  return { ok: true, value: q };
}

/** A line that's only the word, or asks about the unemployment days: answered with OPT's limits. */
const OPT_ASKED = /^\/?(?:stem |stem-|stem)?opt$|\bopt unemployment\b|\bunemployment days\b/i;
const CAP_GAP = TYPED_QUESTIONS.find((x) => x.id === "cap-gap")!;

export async function lookupAnswer(q: string): Promise<ReadResult<AnswerLookup>> {
  const asked = questionFor(q) ?? (OPT_ASKED.test(q) ? CAP_GAP : null);
  const opt = asked?.id === "cap-gap" || OPT_ASKED.test(q);
  const all = `${SITE_URL}/faq`;
  if (!asked) {
    return { ok: false, status: 404, code: "not_found", message: "No page here answers that question. Every question answered is listed at the link.", url: all };
  }
  const link = (x: { question: string; page: string }) => ({ question: x.question, url: `${SITE_URL}${x.page}` });
  return {
    ok: true,
    data: {
      query: q,
      ...link(asked),
      ...(asked.says ? { answer: asked.says.full } : opt ? { answer: OPT_ANSWER } : {}),
      step: questionsByStep().find((s) => s.questions.some((x) => x.id === asked.id))!.name,
      related: TYPED_QUESTIONS.filter((x) => x.step === asked.step && x.id !== asked.id).map(link),
    },
    meta: { source: "PERM Tracker; each page names its own sources and dates", asOf: null, url: `${SITE_URL}${asked.page}` },
  };
}
