import type { BoldPictureName } from "./boldPictures";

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
