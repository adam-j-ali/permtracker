/**
 * A question as people type it, taken to the one place that answers it: "if it takes more than 15 business days do we
 * get the premium fee back" is the I-140 premium guide's own section on refunds.
 *
 * The questions, their pages and the ways each is worded are the `typed` list in scripts/data/question_map.json, which
 * the private count of what people ask reads too, so a question asked often with no page shows up there. A wording is a
 * list of parts that must all be in the line (`premium + refund`), each part one of several words. The wording with the
 * most parts wins, then the first in the list (the narrower questions sit above the wide ones). Pure: no reads. The site's
 * search boxes, the assistant and the Telegram bot all read this one list.
 */
import { normalizeText } from "./fuzzy";

import questionMap from "../../scripts/data/question_map.json";

export interface TypedQuestion {
  id: string;
  /** The road step it belongs to ("premium", "i-485"). */
  step: string;
  question: string;
  /** The page, with its section when it has one. */
  page: string;
  asks: string[];
}

export const TYPED_QUESTIONS: readonly TypedQuestion[] = questionMap.typed;

/** Names a reader types with a hyphen, a space or neither: "I-485", "i 485" and "i485" are one word here. */
const JOINED = /\b(i|n|ds|eta|h|eb|f|k|l|o|cr|ir|c|ar) (\d{1,4}[a-z]{0,2})\b/g;

function wordsOf(line: string): string {
  return ` ${normalizeText(line).replace(JOINED, "$1$2")} `;
}

type Part = readonly string[];
/** Each question's wordings, read once: a part is the texts that satisfy it, each opening at a word's start. */
const WORDINGS: readonly { q: TypedQuestion; parts: readonly Part[] }[] = TYPED_QUESTIONS.flatMap((q) =>
  q.asks.map((ask) => ({
    q,
    parts: ask.split(" + ").map((part) => part.split("|").map((w) => (w.endsWith("$") ? ` ${w.slice(0, -1)} ` : ` ${w}`))),
  })),
);

/** The question a line asks, or null when no wording fits it whole. */
export function questionFor(line: string): TypedQuestion | null {
  const text = wordsOf(line);
  let best: { q: TypedQuestion; parts: number } | null = null;
  for (const { q, parts } of WORDINGS) {
    if (best && parts.length <= best.parts) continue;
    if (parts.every((part) => part.some((w) => text.includes(w)))) best = { q, parts: parts.length };
  }
  return best?.q ?? null;
}

const ASKING = /^(how|when|what|whats|why|can|could|does|do|did|is|are|am|will|would|should|has|have|which|who|where|if|my|any|anyone)\b/;

/** Whether a line reads as a question and never as a name: it has a question mark, or opens like one and runs on. */
export function readsAsQuestion(line: string): boolean {
  if (line.includes("?")) return true;
  const text = normalizeText(line);
  return ASKING.test(text) && text.split(" ").length >= 4;
}

/** The steps in the road's order, each with its heading and the keys the list files its questions under. */
const STEPS: readonly { name: string; keys: readonly string[] }[] = [
  { name: "Your USCIS case", keys: ["any"] },
  { name: "The wage request and PERM", keys: ["pwd", "perm"] },
  { name: "The I-140 and premium processing", keys: ["i-140", "premium"] },
  { name: "The visa bulletin", keys: ["bulletin"] },
  { name: "The I-485, work permit and travel", keys: ["i-485"] },
  { name: "The consulate", keys: ["consulate"] },
  { name: "Family", keys: ["family"] },
  { name: "H-1B and H-4", keys: ["status"] },
  { name: "Asylum, TPS, DACA and court", keys: ["asylum", "court"] },
  { name: "Citizenship", keys: ["citizenship"] },
];

/** Every question under its step's heading, for the page that lists them. */
export function questionsByStep(): { name: string; questions: TypedQuestion[] }[] {
  return STEPS.map(({ name, keys }) => ({ name, questions: TYPED_QUESTIONS.filter((q) => keys.includes(q.step)) }));
}
