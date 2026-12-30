/**
 * The green card quiz's anonymous count (convex/quizResults.ts), its shared rules. Pure, so the quiz
 * (src/components/tools/VisaChooser.tsx), the HTTP route and the mutation read one list each:
 *
 * - a result is the codes that fit, each one of the quiz's own (CATEGORY_CODES), in the quiz's order, joined with
 *   commas, or NO_FIT when none does;
 * - where the quiz was opened from is one of the "skip the wait" doors (QUIZ_DOORS, the `?from=` each door's link
 *   carries), else "direct".
 *
 * - each answer of a finished quiz, counted on its own (QUIZ_ANSWER_CHOICES, quizAnswerRows);
 * - the screen a visitor left on, once they'd picked an answer and before the result (QUIZ_LEFT_SCREENS), so the
 *   admin page and the morning report show where people stop.
 *
 * No free text and nothing about who took it is ever counted.
 */

import { CATEGORY_CODES, type CategoryCode } from "../../src/lib/visaChooser";

/** The pages whose "skip the wait" door opens the quiz (src/components/tools/SkipTheWait.tsx), as `?from=` names them. */
export const QUIZ_DOORS = ["perm", "pwd", "timeline", "bulletin", "paused-employer", "month", "case"] as const;
export type QuizDoor = (typeof QUIZ_DOORS)[number];
/** A door, or "direct" for any other way in. */
export type QuizFrom = QuizDoor | "direct";
export const QUIZ_FROMS: readonly QuizFrom[] = [...QUIZ_DOORS, "direct"];

/** The result of a quiz no category fits. */
export const NO_FIT = "none";

export function isQuizFrom(x: string): x is QuizFrom {
  return (QUIZ_FROMS as readonly string[]).includes(x);
}

/** Where the quiz was opened from, from the address's `?from=`: a door's name, else "direct". */
export function quizFromOf(raw: string | null | undefined): QuizFrom {
  return raw && (QUIZ_DOORS as readonly string[]).includes(raw) ? (raw as QuizDoor) : "direct";
}

/**
 * A result's key: the codes in the quiz's order, comma-joined ("EB1A,EB2NIW"), or NO_FIT for none. Null when a code
 * isn't one of the quiz's or comes twice, so nothing but a result the quiz can show is ever counted.
 */
export function quizResultKey(codes: readonly string[]): string | null {
  if (codes.length > CATEGORY_CODES.length) return null;
  const known = CATEGORY_CODES as readonly string[];
  if (codes.some((c) => !known.includes(c))) return null;
  if (new Set(codes).size !== codes.length) return null;
  if (codes.length === 0) return NO_FIT;
  return [...codes].sort((a, b) => known.indexOf(a) - known.indexOf(b)).join(",");
}

/** A result key's codes, for the admin table (NO_FIT reads as none). */
export function quizResultCodes(key: string): CategoryCode[] {
  if (key === NO_FIT) return [];
  return key.split(",").filter((c): c is CategoryCode => (CATEGORY_CODES as readonly string[]).includes(c));
}

/**
 * Each answer the quiz asks and its choices (src/lib/visaChooser.ts), for counting which answers people pick. Each one
 * is counted on its own, a row per question and choice a day, never stored together with another, so no combination
 * of answers can single anyone out. "not asked" is the job question for someone with no employer; "none" is the
 * statements screen left blank.
 */
export const QUIZ_ANSWER_CHOICES = {
  sponsor: ["employer", "self", "family", "investment"],
  job: ["advanced", "bachelors", "two-years", "under-two", "not asked"],
  qualification: ["advanced", "bachelors5", "bachelors", "two-years", "under-two"],
  statement: ["acclaim", "researcher", "multinational", "exceptional", "nationalInterest", "none"],
} as const;
export type QuizAnswerStep = keyof typeof QUIZ_ANSWER_CHOICES;

/** One finished quiz's answers as the client sends them. */
export interface QuizAnswersIn {
  sponsor: string;
  job?: string | null;
  qualification: string;
  statements: readonly string[];
}

/**
 * The rows one finished quiz adds to the answer counts, or null when any answer isn't one the quiz offers (then none
 * is counted). A statement ticked twice is refused, as is a job answer from someone the job question isn't asked.
 */
export function quizAnswerRows(a: QuizAnswersIn): { step: QuizAnswerStep; choice: string }[] | null {
  const ok = (step: QuizAnswerStep, x: string) => (QUIZ_ANSWER_CHOICES[step] as readonly string[]).includes(x);
  if (!ok("sponsor", a.sponsor) || !ok("qualification", a.qualification)) return null;
  const employer = a.sponsor === "employer";
  const job = employer ? (a.job ?? "") : "not asked";
  if (job === "not asked" ? employer || (a.job ?? null) !== null : !ok("job", job)) return null;
  if (a.statements.length > 5 || new Set(a.statements).size !== a.statements.length) return null;
  if (a.statements.some((s) => s === "none" || !ok("statement", s))) return null;
  const statements = a.statements.length ? a.statements : ["none"];
  return [
    { step: "sponsor", choice: a.sponsor },
    { step: "job", choice: job },
    { step: "qualification", choice: a.qualification },
    ...statements.map((s) => ({ step: "statement" as const, choice: s })),
  ];
}

/** The screens a visitor can leave the quiz on, in the quiz's order (src/components/tools/VisaChooser.tsx's Step). */
export const QUIZ_LEFT_SCREENS = ["sponsor", "job", "qualification", "statements"] as const;
export type QuizLeftScreen = (typeof QUIZ_LEFT_SCREENS)[number];
/** The answer counts' step for "left the quiz on this screen". */
export const QUIZ_LEFT_STEP = "left";

/** The row a left quiz adds to the answer counts, or null for a screen that isn't one of the quiz's. */
export function quizLeftRow(screen: string): { step: typeof QUIZ_LEFT_STEP; choice: QuizLeftScreen } | null {
  return (QUIZ_LEFT_SCREENS as readonly string[]).includes(screen) ? { step: QUIZ_LEFT_STEP, choice: screen as QuizLeftScreen } : null;
}
