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
import { i140WindowSaid } from "./i140WindowQuestion";
import { MONTH_FORMS } from "./monthAlerts";
import { MONTH_NAMES } from "./months";
import { postNameFromSlug } from "./consularReport";
import { premiumDeadlineSaid } from "./premiumQuestion";
import { postHref, postsNamed } from "../../src/lib/consular/postNamed";
import { FIELD_OFFICES, N400_OFFICES_PATH, type UscisOffice } from "../../src/lib/uscisOffices";

import questionMap from "../../scripts/data/question_map.json";

export interface TypedQuestion {
  id: string;
  /** The road step it belongs to ("premium", "i-485"). */
  step: string;
  question: string;
  /** The page, with its section when it has one. */
  page: string;
  asks: string[];
  /** The answer itself, when the line names all it takes to work one out: one line for a list, and the whole of it. */
  says?: { short: string; full: string };
}

export const TYPED_QUESTIONS: readonly TypedQuestion[] = questionMap.typed;

const LISTED_IDS: ReadonlySet<string> = new Set(TYPED_QUESTIONS.map((q) => q.id));

/** The question's id when it's one on the list; undefined for one worked out from the line alone (a filing month's page). */
export const listedId = (q: Pick<TypedQuestion, "id">): string | undefined => (LISTED_IDS.has(q.id) ? q.id : undefined);

/** Names a reader types with a hyphen, a space or neither: "I-485", "i 485" and "i485" are one word here, and so is "H-1B1". */
const JOINED = /\b(i|n|ds|eta|h|eb|e|f|k|l|o|p|r|b|j|m|cr|ir|c|ar) (\d{1,4}[a-z]{0,2}|\d[a-z]\d)\b/g;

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

/** The field offices by the words a line names them with, the longest first ("los angeles county" before "los angeles"). */
const OFFICE_NAMES: readonly { office: UscisOffice; name: string; state: string }[] = FIELD_OFFICES
  .map((office) => ({ office, name: ` ${normalizeText(office.name)} `, state: ` ${normalizeText(office.state)} ` }))
  .sort((a, b) => b.name.length - a.name.length);

/** The one field office a line names. A name two states share ("Portland") needs its state beside it. */
function officeIn(text: string): UscisOffice | null {
  const name = OFFICE_NAMES.find((o) => text.includes(o.name))?.name;
  if (!name) return null;
  const same = OFFICE_NAMES.filter((o) => o.name === name);
  const named = same.length === 1 ? same : same.filter((o) => text.includes(o.state));
  return named.length === 1 ? named[0]!.office : null;
}

/** The questions a named field office answers with its own figures: how long its I-485s, their interviews and its N-400s take, and after a move there. */
const OFFICE_ANSWERS: ReadonlySet<string> = new Set(["i485-wait", "interview-wait", "transferred", "i130-moved", "i130-wait", "n400-wait", "n400-office", "n600-wait"]);
/** An office's two pages: its green cards, petitions and people's reports on one, its N-400s on the other. */
const OFFICE_PAGE = "/i485-by-field-office";
/** Those answered in one part of the office's page, or on its N-400 page, with the question as that office's own. */
const OFFICE_PARTS: Readonly<Record<string, { page?: string; hash?: string; question: (office: string) => string }>> = {
  "i130-moved": { hash: "#i130", question: (o) => `My I-130 moved to the ${o} field office. How fast does it decide them?` },
  "i130-wait": { hash: "#i130", question: (o) => `How fast does the ${o} field office decide I-130s?` },
  "n400-wait": { page: N400_OFFICES_PATH, question: (o) => `How long does the N-400 take at the ${o} field office?` },
  "n400-office": { page: N400_OFFICES_PATH, question: (o) => `When will my N-400 be decided at the ${o} field office?` },
  "n600-wait": { hash: "#every-form", question: (o) => `How long does the N-600 take at the ${o} field office?` },
  "interview-wait": { hash: "#reported-figures", question: (o) => `How long after filing the I-485 is the interview at the ${o} field office?` },
};
const HOW_LONG = /\b(how long|how many|how much time|processing time|wait|take|takes|taking|when|timeline|usually|average|fast|slow)\b/;

/** The questions a named consulate answers with its own 221(g) figures. */
const CONSULATE_ANSWERS: ReadonlySet<string> = new Set(["admin-processing", "221g-social-media", "passport-back"]);

/** The forms whose every ended receipt month since MONTH_PAGES_FROM has a page of its own, and the step each is on. */
const MONTH_STEPS: Readonly<Record<string, string>> = {
  "140": "i-140",
  "485": "i-485",
  "765": "i-485",
  "131": "i-485",
  "130": "family",
  "129": "status",
};
const MONTH_PAGES_FROM = "2024-01";
const FORM_NAMED = / i(140|485|765|131|130|129)s? /g;
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
/** A month said as when something was filed, so "may i file" and "march on" never read as one. */
const FILED_IN = new RegExp(
  ` (?:(?:in|of|filed|since|early|mid|late) ${MONTH}(?: (20\\d\\d))?|${MONTH}(?: (20\\d\\d))?(?: i\\d{3}s?)? (?:filers?|filing|filed|batch|receipts?|cases?|applicants?)) `,
);
const ABOUT_WAITING = / (filed|filers?|applied|submitted|receipts?|still (?:waiting|pending|open)|waiting|pending) /;
const OTHER_MATTER = / (premium|upgrade|bulletin|priority date|pd) /;
/** A month counts as ended, with its page, three days in: the sample's file for a new month is a day or two behind. */
const PAGE_LAG_MS = 3 * 86_400_000;

/** The filing month page a line asks about ("i140 filed in july still waiting"), or null. A month with no year is the newest one that has ended. */
function monthQuestion(text: string, now: Date): TypedQuestion | null {
  const forms = new Set([...text.matchAll(FORM_NAMED)].map((m) => m[1]!));
  const said = FILED_IN.exec(text);
  if (forms.size !== 1 || !said || !ABOUT_WAITING.test(text) || OTHER_MATTER.test(text)) return null;
  const digits = [...forms][0]!;
  const word = (said[1] ?? said[3])!;
  const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(word.slice(0, 3))) + 1;
  const current = new Date(now.getTime() - PAGE_LAG_MS).toISOString().slice(0, 7);
  const thisYear = Number(current.slice(0, 4));
  const at = (year: number) => `${year}-${String(month).padStart(2, "0")}`;
  const named = said[2] ?? said[4];
  const day = named ? at(Number(named)) : at(thisYear) < current ? at(thisYear) : at(thisYear - 1);
  if (day < MONTH_PAGES_FROM || day >= current) return null;
  return {
    id: "filing-month",
    step: MONTH_STEPS[digits]!,
    question: `Are I-${digits}s filed in ${MONTH_NAMES[month - 1]} ${day.slice(0, 4)} still waiting?`,
    page: `/uscis-processing-times/i-${digits}/${day}`,
    asks: [],
  };
}

/** A PERM's filing month, with or without its day and its year: "perm filed november 2 2026", "june perm filers". */
const MONTH_DAY = `${MONTH}(?: \\d{1,2}(?:st|nd|rd|th)?)?`;
const PERM_FILED_IN = new RegExp(
  ` (?:(?:in|of|for|from|on|filed|since|early|mid|late) ${MONTH_DAY}(?: (20\\d\\d))?|${MONTH_DAY} (20\\d\\d)|${MONTH_DAY}(?: perms?)? (?:filers?|filing|filed|batch|cases?|applicants?|perms?)) `,
);
const PERM_NAMED = / (perms?|labor cert(?:ification)?s?|9089|eta9089) /;
/** The month something was decided in ("certified in March"), never when it was filed. */
const DECIDED_IN = new RegExp(` (?:certified|approved|approvals?|decided|denied|issued) (?:in|on|during|early|mid|late) ${MONTH} `);
const PERM_OTHER_MATTER = / (premium|bulletin|rfi|audit|audited|appeal|recruitment|ads?|wage|pwd|prevailing|expires?|expiration|valid|validity) /;
/** The PERM questions a filing month's own page answers better, once the line names the month. */
const PERM_MONTH_ANSWERS: ReadonlySet<string> = new Set(["perm-wait", "front-of-line"]);

/** The page of the PERM filing month a line names ("anyone approved from august 2026"), or null. The month under way has a page too. */
function permMonthQuestion(text: string, now: Date): TypedQuestion | null {
  const said = PERM_FILED_IN.exec(text);
  if (!said || !PERM_NAMED.test(text) || DECIDED_IN.test(text) || PERM_OTHER_MATTER.test(text)) return null;
  if ([...text.matchAll(FORM_NAMED)].length > 0) return null;
  const word = (said[1] ?? said[3] ?? said[5])!;
  const month = MONTH_NAMES.findIndex((n) => n.toLowerCase().startsWith(word.slice(0, 3))) + 1;
  const current = new Date(now.getTime() - PAGE_LAG_MS).toISOString().slice(0, 7);
  const thisYear = Number(current.slice(0, 4));
  const at = (year: number) => `${year}-${String(month).padStart(2, "0")}`;
  const named = said[2] ?? said[4];
  const day = named ? at(Number(named)) : at(thisYear) <= current ? at(thisYear) : at(thisYear - 1);
  if (day < MONTH_PAGES_FROM || day > current) return null;
  return {
    id: "perm-filing-month",
    step: "perm",
    question: `Have PERMs filed in ${MONTH_NAMES[month - 1]} ${day.slice(0, 4)} been approved yet?`,
    page: `/perm-queue/${day}`,
    asks: [],
  };
}

/** The questions a premium line with its form and its day is answered under, with the last day worked out. */
const PREMIUM_CLOCK_ANSWERS: ReadonlySet<string> = new Set(["premium-deadline", "premium-days", "i140-wait", "i140-how-soon"]);
const PREMIUM_DEADLINE = TYPED_QUESTIONS.find((q) => q.id === "premium-deadline")!;

/** The questions a filing month's own page answers better than the form's: none fits, or the form's wait. */
const WAIT_ANSWERS = /-wait$|^case-over-a-year$/;

/**
 * The question a line asks, or null when no wording fits it whole. One about an office's wait that names the office
 * opens that office's own page, with the office in the question; one about this week's approvals that names a form opens
 * that form's; one about a 221(g) that names a consulate opens that
 * consulate's; one naming a form, or a PERM, and the month it was filed opens
 * that month's page; one about premium naming its form and the day USCIS received it carries the last day itself
 * (premiumQuestion.ts), and one
 * about filing the I-140 that names the day the PERM was certified carries that last day (i140WindowQuestion.ts).
 */
export function questionFor(line: string, now: Date = new Date()): TypedQuestion | null {
  const text = wordsOf(line);
  const asked = listedQuestion(text);
  if (!asked || PREMIUM_CLOCK_ANSWERS.has(asked.id)) {
    const said = premiumDeadlineSaid(line, text, now);
    if (said) return { ...PREMIUM_DEADLINE, question: said.question, says: { short: said.short, full: said.full } };
  }
  if (asked?.id === "i140-deadline") {
    const said = i140WindowSaid(line, now);
    if (said) return { ...asked, question: said.question, says: { short: said.short, full: said.full } };
  }
  if (asked && CONSULATE_ANSWERS.has(asked.id)) {
    const [post, ...others] = postsNamed(text, { consular: true })?.posts ?? [];
    if (!post || others.length) return asked;
    return { ...asked, question: `How long does a 221(g) take at the ${postNameFromSlug(post)} consulate?`, page: `${postHref(post)}#221g` };
  }
  if (asked?.id === "approvals-this-week") {
    const named = MONTH_FORMS.filter((f) => {
      const typed = f.replace("-", "").toLowerCase();
      return text.includes(` ${typed} `) || text.includes(` ${typed}s `);
    });
    return named.length === 1 ? { ...asked, question: `Is USCIS approving more ${named[0]}s this week?`, page: `/uscis-decisions/${named[0]!.toLowerCase()}#this-week` } : asked;
  }
  if (!asked || PERM_MONTH_ANSWERS.has(asked.id)) {
    const month = permMonthQuestion(text, now);
    if (month) return month;
  }
  const forOffice = asked ? OFFICE_ANSWERS.has(asked.id) : / (field office|fo) /.test(text);
  const office = forOffice && HOW_LONG.test(text) ? officeIn(text) : null;
  if (!office) return (!asked || WAIT_ANSWERS.test(asked.id) ? monthQuestion(text, now) : null) ?? asked;
  const base = asked ?? TYPED_QUESTIONS.find((q) => q.id === "i485-wait")!;
  const part = OFFICE_PARTS[base.id];
  return {
    ...base,
    question: part ? part.question(office.name) : `How long does the I-485 take at the ${office.name} field office?`,
    page: `${part?.page ?? OFFICE_PAGE}/${office.slug}${part?.hash ?? ""}`,
  };
}

/** The question whose wording fits with the most parts, the list's first on a tie, and how many parts that was. */
function closestWording(text: string): { q: TypedQuestion; parts: number } | null {
  let best: { q: TypedQuestion; parts: number } | null = null;
  for (const { q, parts } of WORDINGS) {
    if (best && parts.length <= best.parts) continue;
    if (parts.every((part) => part.some((w) => text.includes(w)))) best = { q, parts: parts.length };
  }
  return best;
}

const listedQuestion = (text: string): TypedQuestion | null => closestWording(text)?.q ?? null;

const ASKING = /^(how|when|what|whats|why|can|could|does|do|did|is|are|am|will|would|should|has|have|which|who|where|if|my|any|anyone)\b/;

/** Whether a line reads as a question and never as a name: it has a question mark, or opens like one and runs on. */
export function readsAsQuestion(line: string): boolean {
  if (line.includes("?")) return true;
  const text = normalizeText(line);
  return ASKING.test(text) && text.split(" ").length >= 4;
}

/** A wording this long fits a line by its subject and what's asked of it, so no "how" or "can" is needed. */
const CLOSE_PARTS = 3;

/** Whether a line asks a listed question without reading as one ("travel h-1b without advance parole"). */
export const fitsAQuestionClosely = (line: string): boolean => (closestWording(wordsOf(line))?.parts ?? 0) >= CLOSE_PARTS;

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
