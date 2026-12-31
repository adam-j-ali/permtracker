import type { BoldPictureName } from "./boldPictures";
import type { MyCaseField, MyCaseFieldKind } from "./myCase/fields";

/**
 * The picture for a step, read from the words the page prints for it. The first rule
 * that fits wins, so what a day is (a request to answer, an interview, biometrics) comes before the filing it's on.
 */
const RULES: readonly [RegExp, BoldPictureName][] = [
  [/request for evidence|request for (?:more )?information|\bRF[EI]\b|notice of intent|deficiency|\baudit\b|\banswer(?:ed)?\b/i, "email"],
  [/USCIS update/i, "email"],
  [/^Marry\b|married|wedding/i, "rings"],
  [/biometrics|fingerprint/i, "fingerprint"],
  [/interview/i, "interview"],
  [/hearing|court|judge|appeal|BALCA|reconsider|denial review/i, "gavel"],
  [/oath|citizen|naturaliz/i, "certificate"],
  [/asylum clock|\bday (?:150|180)\b|grace period|unemployment|six[- ]years?|three years|posted time|premium/i, "wait"],
  [/\bOPT\b|\bSTEM\b|\bF-1\b|school|validation|evaluation/i, "cap"],
  [/\bTPS\b|\bDACA\b|asylum|I-821|I-589/i, "shield"],
  [/passport|visa stamp|I-94|stay ends|status ends|work ends|expires with|visa issued/i, "passport"],
  [/travel document|advance parole|entered|entry|arriv|enter by/i, "plane"],
  [/work permit|green card ends|green card arriv|card (?:made|mailed|produced|received|expires)|I-765|I-90\b|\bEAD\b|conditional/i, "card"],
  [/consulate|\bNVC\b|National Visa Center|DS-260|embassy/i, "globe"],
  [/priority date|visa bulletin|visa number|current\b/i, "month"],
  [/medical/i, "safe"],
  [/wage|\bPWD\b/i, "coins"],
  [/recruit|job order|extra step|sunday|\bad\b|notice (?:of filing|posted|end|due)|draft ad/i, "news"],
  [/denied|refused|withdrawn|revoked/i, "stamp"],
  [/approved|certified|decided|decision|granted|determin|issued/i, "stamp"],
  [/I-130|I-129F|relative|spouse|child|I-730/i, "family"],
  [/\bfil(?:e|ed|ing)\b|sent|submitted|due|closes|opens|deadline|receipt|received|LCA|petition/i, "folder"],
];

/** The picture for a day said in these words; the calendar page of a date when no kind fits. */
export function dayPicture(words: string): BoldPictureName {
  return RULES.find(([rule]) => rule.test(words))?.[1] ?? "date";
}

/** What a typed fact is a picture of, where its kind says it better than its name. */
const FACTS: Partial<Record<MyCaseFieldKind, BoldPictureName>> = { number: "folder", money: "coins", text: "employer", office: "map", post: "globe", country: "globe" };

/** The picture for a fact saved on a case: a date's by its words, a number's, a wage's or a place's by its kind. */
export function factPicture(f: Pick<MyCaseField, "kind" | "label">): BoldPictureName {
  if (f.kind === "text" && /\bjob\b/i.test(f.label)) return "belongings";
  const said = FACTS[f.kind] ?? dayPicture(f.label);
  return said === "date" && f.kind !== "date" ? "folder" : said;
}

/** A road's steps that a form or a word alone names, by the step's id (convex/lib/road). */
const STEPS: Readonly<Record<string, BoldPictureName>> = {
  pwd: "coins",
  recruitment: "news",
  perm: "queue",
  i140: "employer",
  visa: "month",
  i485: "card",
  /** The road's end, the green card itself, beside an I-485 that already has the card. */
  card: "certificate",
  k1GreenCard: "card",
  k1Visa: "interview",
  consular: "globe",
  dacaRenewal: "shield",
  tpsReregistration: "shield",
  optJob: "belongings",
  o1Period: "passport",
  lca: "coins",
  petition: "employer",
  status: "passport",
};

/** The picture for a step on a person's road: the step's own, else what its name says it is. */
export function stepPicture(step: { key: string; name: string }): BoldPictureName {
  const named = STEPS[step.key];
  if (named) return named;
  const said = dayPicture(step.name);
  return said === "date" ? "folder" : said;
}

/** The road a case is on, when it isn't PERM's: its own subject. */
const BASES: Readonly<Record<string, BoldPictureName>> = {
  family: "family",
  asylum: "shield",
  tps: "shield",
  daca: "shield",
  n400: "certificate",
  o1: "podium",
  opt: "cap",
  h4: "card",
  k1: "rings",
  i751: "rings",
  other: "card",
};

/** A work visa case, by its kind. */
const KINDS: Readonly<Record<string, BoldPictureName>> = { h1b: "practice", h2a: "crate", h2b: "belongings", cw1: "map" };

/** A kind of case before it's made, for the pickers. */
export const kindPicture = (key: string): BoldPictureName => KINDS[key] ?? BASES[key] ?? (key === "employment" ? "employer" : "card");
