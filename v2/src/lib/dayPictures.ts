import type { BoldPictureName } from "./boldPictures";
import { FORM_FACES } from "./uscisFormFaces";

/**
 * The picture a dated line wears, read from the words the page prints for it: the one list for the calendar, the
 * journey, the case page and the notifications, so a kind of day looks the same wherever it's listed. The first rule
 * that fits wins, so what a day is (a request to answer, an interview, biometrics) comes before the filing it's on.
 */
const RULES: readonly [RegExp, BoldPictureName][] = [
  [/request for evidence|request for (?:more )?information|\bRF[EI]\b|notice of intent|deficiency|\baudit\b|\banswer(?:ed)?\b/i, "email"],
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
  [/consulate|\bNVC\b|DS-260|embassy/i, "globe"],
  [/priority date|visa bulletin|visa number|current\b/i, "month"],
  [/medical/i, "safe"],
  [/wage|\bPWD\b/i, "coins"],
  [/recruit|job order|sunday|\bad\b|notice (?:posted|end|due)|draft ad/i, "news"],
  [/denied|refused|withdrawn|revoked/i, "stamp"],
  [/approved|certified|decided|decision|granted|determin|issued/i, "stamp"],
  [/I-130|I-129F|relative|spouse|child|I-730/i, "family"],
  [/\bfil(?:e|ed|ing)\b|sent|submitted|due|closes|opens|deadline|receipt|received|LCA|petition/i, "folder"],
];

/** The picture for a day said in these words; the calendar page of a date when no kind fits. */
export function dayPicture(words: string): BoldPictureName {
  return RULES.find(([rule]) => rule.test(words))?.[1] ?? "date";
}

/** A road's steps that a form or a word alone names, by the step's id (convex/lib/road). */
const STEPS: Readonly<Record<string, BoldPictureName>> = {
  pwd: "coins",
  recruitment: "news",
  perm: "employer",
  i140: "employer",
  visa: "month",
  i485: "card",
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

/** The picture for a notice: what came for a request or a reminder's day, else what its words are about. */
export function noticePicture(n: { type: string; title: string; message: string; deadlineType?: string }): BoldPictureName {
  if (n.type === "rfe_alert" || n.type === "rfi_alert") return "email";
  const said = dayPicture(n.type === "deadline_reminder" ? `${n.deadlineType ?? ""} ${n.title}` : `${n.title}: ${n.message}`);
  if (/\bdeleted\b/i.test(n.title)) return "crate";
  if (/^(?:case progress|stage) updated/i.test(n.title)) return "signpost";
  return said === "date" && n.type !== "deadline_reminder" ? "folder" : said;
}

/** The picture for a case or receipt number, by the form it's on. */
export function formPicture(form: string): BoldPictureName {
  return FORM_FACES[form]?.picture ?? (/^PERM$/.test(form) ? "employer" : /wage|PWD|LCA/i.test(form) ? "coins" : /H-2|CW-1/.test(form) ? "practice" : "folder");
}

/** What each kind of email alert is about, the same picture its tile wears on /perm-case-alerts. */
const ALERTS: Readonly<Record<string, BoldPictureName>> = {
  case: "folder",
  uscis: "card",
  block: "queue",
  month: "month",
  queue: "month",
  posted: "wait",
  policy: "books",
  bulletin: "date",
  employer: "employer",
  newsletter: "news",
  news: "bell",
  digest: "email",
};

export const alertPicture = (kind: string): BoldPictureName => ALERTS[kind] ?? "bell";
