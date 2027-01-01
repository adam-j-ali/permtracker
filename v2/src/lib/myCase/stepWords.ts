/**
 * What a step says when nothing dates it: the next thing to do or what it waits on, in a sentence, with the page it's
 * from. The home's line (src/lib/greenCard/laneWhen.ts, forecast.ts) and the case page's step read this one rule, after
 * every rule that has a day. Written for whoever the road belongs to, so a spouse's or a child's page can say it too.
 *
 * Sources, read Dec 25 2026:
 * - USCIS, "Naturalization Ceremonies": the ceremony can be the interview's own day, else its notice is Form N-445,
 *   and "You are not a U.S. citizen until you take the Oath of Allegiance".
 * - USCIS, "Green Card for Asylees": the I-485 can be filed before a year in the US since the grant, the year has to be
 *   complete when USCIS decides, and "your application may be processed more quickly if you wait until 1 year".
 * - The K-1's steps: the site's own guide (K1_GUIDE), which carries its sources.
 * - The country's TPS designation (convex/lib/tps.ts) and USCIS's sentence on first DACA requests (convex/lib/daca.ts).
 */
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import { DACA_PAGE, INITIAL_REQUESTS_WORDS, initialRequestWaiting } from "@convex/lib/daca";
import { asylumClaimNext, asylumStanding, claimDecidedOn } from "@convex/lib/caseOutcomes";
import { isDerivative } from "@convex/lib/derivative";
import { K1_MARRIAGE_DAYS } from "@convex/lib/perm/calculators/k1Marriage";
import { standingVisaRefusal } from "@convex/lib/visaRefusal";
import { caseRoadView, stepAt, type CaseRoadStepId, type RoadCase } from "@convex/lib/road/caseRoadView";
import { daysBetween } from "@convex/lib/time";
import { tpsCountryNote, tpsDesignationOf } from "@convex/lib/tps";

import { afterVisa } from "@/lib/afterVisa";
import { petitionPostedRow } from "@/lib/caseInquiry";
import { petitionKindOf } from "@convex/lib/petitionKind";

export const K1_GUIDE = "/guides/marrying-a-us-citizen#the-k-1-fianc%C3%A9e-visa";
export const CEREMONY_PAGE = "https://www.uscis.gov/citizenship/learn-about-citizenship/naturalization-ceremonies";
export const ASYLEE_PAGE = "https://www.uscis.gov/green-card/green-card-eligibility/green-card-for-asylees";

/** The two official pages for following a card in the mail (CardMailNote links them). */
export const CARD_TRACKING_WORDS = "USCIS mails the card. Once the USCIS account shows a USPS tracking number, USPS shows where the card is.";

export interface StepWords {
  text: string;
  /** The page the words are from, where the step has no note of its own that links it. */
  source?: { href: string; words: string };
}

type Facts = Record<string, unknown>;
type Rule = (c: Facts, today: string, day: (iso: string) => string) => StepWords | null;

const CEREMONIES = { href: CEREMONY_PAGE, words: "USCIS on naturalization ceremonies" };
const K1_STEPS = { href: K1_GUIDE, words: "Every step of the K-1" };
const dateIn = (c: Facts, field: string): string | null => (typeof c[field] === "string" && /^\d{4}-\d{2}-\d{2}$/.test(c[field] as string) ? (c[field] as string) : null);
const say = (text: string, source?: StepWords["source"]): StepWords => ({ text, ...(source ? { source } : {}) });

/** An undecided claim: in court, the courts' own times; before that, the asylum offices', since USCIS posts no I-589 time. */
function asylumWait(c: Facts, today: string): StepWords | null {
  if (!c.i589FilingDate && !c.i589ReceiptNumber) return null;
  const next = asylumClaimNext(c, today);
  if (next === "Immigration judge's decision") return say("An immigration judge decides the claim. How long that takes differs by court.", { href: "/immigration-courts", words: "How long each court takes" });
  if (next) return say(`Next is the ${next.toLowerCase()}. ${next === "Asylum interview" ? "USCIS can now send a case to court without one, and USCIS posts" : "USCIS posts"} no time for an I-589.`, { href: "/uscis-processing-times/i-589", words: "What the asylum offices decided and what's waiting" });
  return null;
}

/** A granted claim's I-485: fileable now, with the year USCIS wants in the US, and that waiting it out may be quicker. */
function asyleeFiling(c: Facts, today: string): StepWords | null {
  // "Decided" with no outcome saved could be a denial, so only a grant is told it can file.
  if (c.caseBasis !== "asylum" || asylumStanding(c) !== "granted" || c.i485FilingDate || c.i485ReceiptNumber || c.i485DenialDate) return null;
  const granted = claimDecidedOn(c);
  const inYear = granted && today < `${Number(granted.slice(0, 4)) + 1}${granted.slice(4)}`;
  const year = "USCIS needs a full year in the US since the grant by decision day";
  return say(`The I-485 can be filed now. ${year}${inYear ? ", and says a filing after that year may go faster" : ""}.`, { href: ASYLEE_PAGE, words: "USCIS on green cards for asylees" });
}

/** An immigrant visa case by how far it is, for the days no estimate covers (the consulate's month and NVC's weeks go first). */
function consular(c: Facts, today: string, day: (iso: string) => string): StepWords | null {
  const refused = standingVisaRefusal(c);
  const held = dateIn(c, "consularAdminProcessingDate");
  if (refused && !(held && held > refused)) return say(`The visa was refused on ${day(refused)}. The case page says what can still be done.`);
  if (held) return say(`The 221(g) began on ${day(held)}. The case page says how long one lasts and what to do.`);
  const on = dateIn(c, "consularInterviewDate");
  if (on) return say(on < today ? `The interview was ${day(on)}. The consulate decides the visa.` : `The interview is ${day(on)}.`);
  if (c.nvcDocumentarilyCompleteDate) return say("The case is complete at the National Visa Center, which schedules the interview once a visa number is available.");
  if (c.ds260SubmittedDate) return say("The National Visa Center is reviewing the DS-260 and the documents.");
  if (c.nvcReceivedDate || c.nvcCaseNumber || c.nvcWelcomeLetterDate || c.nvcFeesPaidDate) {
    return say(`Next at the National Visa Center: ${c.nvcFeesPaidDate ? "" : "the fees, "}the DS-260 and the documents.`);
  }
  return say(c.nvcSentDate ? "The National Visa Center has the petition. The welcome letter comes once NVC makes the case." : "The approved petition goes to the National Visa Center. The day USCIS sends the petition dates the next step.");
}

function k1Interview(c: Facts, today: string, day: (iso: string) => string): StepWords {
  const on = dateIn(c, "k1InterviewDate");
  if (on && on < today) return say(`The interview was ${day(on)}. The consulate decides the visa.`, K1_STEPS);
  if (on) return say(`The interview is ${day(on)}. Bring the confirmation page of the online DS-160.`, K1_STEPS);
  return say("Next are the online DS-160, the medical exam and the interview at the consulate.", K1_STEPS);
}

/** After the wedding: the I-485 rests on a marriage within 90 days of the entry (8 CFR 245.1(c)(6)(i)), so a later one isn't told to file. */
function k1Filing(c: Facts): StepWords | null {
  const wed = dateIn(c, "k1MarriageDate");
  if (!wed || isDerivative(c)) return null;
  const entered = dateIn(c, "k1EntryDate");
  if (entered && daysBetween(entered, wed) > K1_MARRIAGE_DAYS) {
    return say("The wedding was more than 90 days after the entry, so talk to an immigration attorney before filing the I-485.", K1_STEPS);
  }
  return say("The I-485 can be filed now, after the wedding.", K1_STEPS);
}

const WORDS: Partial<Record<CaseRoadStepId, Rule>> = {
  // A special immigrant's I-360: USCIS posts a time for each kind, said here until the case holds its kind and is filed.
  i140: (c) => (c.ebCategory === "EB-4" && !c.i140ApprovalDate && !c.i140DenialDate && !(petitionKindOf(c) && c.i140FilingDate) ? say("USCIS posts I-360 times by the kind of special immigrant, such as a religious worker.", { href: "/uscis-processing-times/i-360", words: "USCIS's posted I-360 times" }) : null),
  asylum: asylumWait,
  consular,
  n400Oath: () => say("Watch for Form N-445, the notice with the day, time and place of the oath ceremony. Citizenship starts with the oath.", CEREMONIES),
  k1Nvc: () => say("The National Visa Center gives the case a number, then sends the case to the consulate where the fiancé(e) lives.", K1_STEPS),
  k1Visa: k1Interview,
  k1Entry: () => say("Next is the trip to the US. The wedding has to be within 90 days, counting the day of entry as the first.", K1_STEPS),
  // The child's wedding step is the parent's, so a K-2 has none to have passed.
  k1GreenCard: k1Filing,
  optCard: () => say(CARD_TRACKING_WORDS),
  h4Card: () => say(CARD_TRACKING_WORDS),
  dacaDecision: (c) => (initialRequestWaiting(c) ? say(`USCIS says it “${INITIAL_REQUESTS_WORDS.replace(/^USCIS /, "").replace(/\.$/, "")}.”`, { href: DACA_PAGE.url, words: "USCIS's DACA page" }) : null),
  tpsReregistration: (c, today, day) => {
    const note = tpsCountryNote(c, today, day);
    const d = tpsDesignationOf(c.tpsCountry);
    // A period that has run out with TPS still in force: USCIS's own words first, since the notice's end reads as over.
    if (note?.uscis && d?.status === "designated" && d.period && d.period.to < today) return say(`USCIS, ${day(note.uscis.updated)}: “${note.uscis.words}”`);
    return note?.lines[0] ? say(note.lines[0]) : null;
  },
  o1Visa: (c) => ((c.o1StatusPath ?? "consular") === "consular" ? say("Next is the visa interview at a consulate. How long the wait is differs by consulate.") : null),
  i485: asyleeFiling,
  card: (c) => {
    if (c.i485ApprovalDate) return c.cardReceivedDate ? null : say(CARD_TRACKING_WORDS);
    const left = standingVisaRefusal(c) ? null : afterVisa(c);
    return left ? say(left.text) : null;
  },
};

/** The words for the step the case is at; null where the step has a day, a note of its own, or nothing we can source. */
export function stepWords(c: Facts, today: string, day: (iso: string) => string): (StepWords & { step: CaseRoadStepId }) | null {
  const step = stepAt(caseRoadView(c as RoadCase))?.id;
  const words = step ? WORDS[step]?.(c, today, day) : null;
  return step && words ? { ...words, step } : null;
}

/** The number to add once a road's own form is in, by its first step: every estimate and email after it reads it. */
const FIRST_FORM: Partial<Record<CaseRoadStepId, string>> = {
  i130: "I-130",
  tpsFiled: "I-821",
  dacaFiled: "I-821D",
  n400Filed: "N-400",
  o1Filed: "I-129",
  optFiled: "I-765",
  h4Filed: "I-765",
  h4StayFiled: "I-539",
  k1Filed: "I-129F",
  i751Filed: "I-751",
};

/**
 * On the reader's own road, the one fact that lets it say more: the day its card or status ends, the field office an
 * N-400 is timed by, or the receipt number once the form is filed. Null when the road is missing none of them.
 */
export function stepAsk(c: Facts): string | null {
  const step = stepAt(caseRoadView(c as RoadCase))?.id;
  if (!step) return null;
  if (step === "dacaRenewal" && !c.dacaExpirationDate) return "Add the day your DACA ends to see when to file the renewal.";
  if (step === "h4Renewal" && !c.h4CardEndDate) return "Add the day your card ends to see when you can file the renewal.";
  if (step === "o1Period" && !c.o1ValidUntilDate) return "Add the day your O-1 ends to see when an extension is due.";
  if ((step === "n400Biometrics" || step === "n400Interview") && !c.i485FieldOffice) return "Add your field office to see USCIS's posted time for your N-400.";
  // USCIS posts each EB-1 and EB-3 kind, and each investor petition, on a row of its own (petitionPostedRow).
  if (step === "i140" && !petitionPostedRow(c)) {
    if (!c.ebCategory && c.i140Category === "EB-1") return "Add which EB-1 this is (A, B or C) to see USCIS's posted time.";
    if (!c.ebCategory && c.i140Category === "EB-3") return "Add which EB-3 this is (professional, skilled or other worker) to see USCIS's posted time.";
    if (c.ebCategory === "EB-5" && !c.i140ReceiptNumber) return "Add the petition's receipt number to see USCIS's posted time: the I-526 and the I-526E each have their own.";
  }
  // Filed, as its receipt number says, but not the day: every window counts from it.
  for (const f of ["i140", "i130", "i485"] as const) {
    if (step === f && c[`${f}ReceiptNumber`] && !c[`${f}FilingDate`]) return `Add the day your ${f.replace("i", "I-")} was filed to see the likely decision date.`;
  }
  if (step === "pwd" && !c.pwdFilingDate && !c.pwdCaseNumber) return "Once the employer's wage request is with DOL, add the case number to see when DOL should decide.";
  if (step === "asylum" && !c.i589FilingDate) return "Add the day your I-589 was filed to see when you can ask for a work permit.";
  if (step === "i485" && !c.greenCardPath && !c.i485FilingDate && !c.i485ReceiptNumber) return "Say where you'll finish, with an I-485 in the US or a visa at a consulate, to see what's next.";
  if (step === "i130" && c.i130FilingDate) return null;
  const form = step === "otherFiled" ? otherCaseForm(c) : FIRST_FORM[step];
  return form ? `Once the ${form} is filed, add the receipt number and we'll email you when USCIS changes the status.` : null;
}
