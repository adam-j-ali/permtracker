/**
 * "Does X wait for Y": the questions people ask about two USCIS filings at once, answered on the form pages where they
 * ask them (N27 section Q.1, Nov 29 2026, after a PERM group asked whether an H-4 work permit waits for the H-4
 * extension). Each answer rests on USCIS's own page, quoted in under 15 words, linked and dated with the day USCIS last
 * updated it and the day we read it. Plain module: the page and its FAQ markup read the same words.
 */

import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION, PAROLE_TRAVEL_URL } from "./paroleTravel";

export interface WaitSource {
  /** The page's title on USCIS's site. */
  name: string;
  href: string;
  /** USCIS's own "Last Reviewed/Updated" date on the page. */
  updated: string;
  /** The day we read the page. */
  read: string;
}

export const WAIT_SOURCES = {
  unlawfulPresence: {
    name: "Policy Manual, volume 8, part O, chapter 5",
    href: PAROLE_TRAVEL_URL,
    updated: "2026-12-18",
    read: "2026-12-22",
  },
  h4Ead: {
    name: "Employment Authorization for Certain H-4 Dependent Spouses",
    href: "https://www.uscis.gov/working-in-the-united-states/temporary-workers/h-1b-specialty-occupations/employment-authorization-for-certain-h-4-dependent-spouses",
    updated: "2024-08-02",
    read: "2026-11-29",
  },
  i485Form: {
    name: "Application to Register Permanent Residence or Adjust Status",
    href: "https://www.uscis.gov/i-485",
    updated: "2026-12-01",
    read: "2026-12-21",
  },
  i765WithOthers: {
    name: "Filing Form I-765 with Other Forms",
    href: "https://www.uscis.gov/forms/all-forms/filing-form-i-765-with-other-forms",
    updated: "2024-04-01",
    read: "2026-11-29",
  },
  i485j: {
    name: "I-485 Supplement J",
    href: "https://www.uscis.gov/i-485supj",
    updated: "2026-09-18",
    read: "2026-11-29",
  },
  travelDocuments: {
    name: "Travel Documents",
    href: "https://www.uscis.gov/green-card/green-card-processes-and-procedures/travel-documents",
    updated: "2026-12-18",
    read: "2026-12-23",
  },
  delivery: {
    name: "How to Track Delivery of USCIS-Issued Notices and Documents",
    href: "https://www.uscis.gov/forms/filing-guidance/how-to-track-delivery-of-your-notice-or-secure-identity-document-or-card",
    updated: "2026-12-09",
    read: "2026-12-31",
  },
  premium: {
    name: "How Do I Request Premium Processing?",
    href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
    updated: "2026-11-10",
    read: "2026-12-01",
  },
} as const satisfies Record<string, WaitSource>;

export type WaitSourceKey = keyof typeof WAIT_SOURCES;

export interface WaitAnswer {
  /** The answer's anchor on the page. */
  id: string;
  question: string;
  /** The whole answer, the quote inside it in quotation marks. */
  answer: string;
  /** USCIS's own words the answer quotes, under 15 of them. */
  quote: string | null;
  source: WaitSourceKey;
}

const H4_EAD: WaitAnswer = {
  id: "h4-ead-and-extension",
  question: "Does an H-4 work permit wait for the H-4 extension?",
  answer:
    'Filed together with the I-539, yes. USCIS says it "will not make a decision on your Form I-765 until after" it ' +
    "decides the I-539 and whether you qualify for H-4 status, your spouse for H-1B status, or both. Filed on its own, " +
    "because you're already in H-4 status and don't need an extension, there's nothing for it to wait on: you show your " +
    "status with your I-94 or the approval notice of your last I-539.",
  quote: "will not make a decision on your Form I-765 until after",
  source: "h4Ead",
};

const H4_AND_H1B: WaitAnswer = {
  id: "h4-and-h1b-extension",
  question: "Does the H-4 work permit wait for the H-1B extension?",
  answer:
    "When the three are filed together (the H-1B petition, the spouse's I-539 and the I-765), it can. USCIS decides the " +
    'work permit only after the I-539 and, where it applies, after deciding "whether your spouse is eligible for the ' +
    'underlying H-1B" status. A spouse already in H-4 status who doesn\'t need an extension can file the work permit on ' +
    "its own instead.",
  quote: "whether your spouse is eligible for the underlying H-1B",
  source: "h4Ead",
};

const WORK_PERMIT_AND_I485: WaitAnswer = {
  id: "work-permit-and-i485",
  question: "Does the work permit wait for the I-485 to be decided?",
  answer:
    'No. USCIS\'s chart names category (c)(9) "Pending adjustment applicants": people whose I-485 is still open. So ' +
    "the work permit is decided on its own receipt while the I-485 waits. You can file it with the I-485 or later. Its " +
    "time is the (c)(9) row of USCIS's posted times on this page, and the I-485's is on the I-485 page.",
  quote: "Pending adjustment applicants",
  source: "i765WithOthers",
};

const SPOUSE_WORK_PERMIT_FIRST: WaitAnswer = {
  id: "spouse-work-permit-first",
  question: "Can a spouse's work permit be approved before mine?",
  answer:
    "Yes, and it goes both ways. A spouse files an I-485 of their own: USCIS's I-485 page has a box to check " +
    '"If you are the derivative spouse or child of the principal applicant". So each of you has your own I-765 with its ' +
    "own receipt, and one can come weeks before the other, whoever is the main applicant. One approval doesn't say when " +
    "the other comes. The times people reported on this page count each receipt by itself.",
  quote: "If you are the derivative spouse or child of the principal applicant",
  source: "i485Form",
};

const TRAVEL_DOCUMENT_AND_I485: WaitAnswer = {
  id: "travel-document-and-i485",
  question: "Does the travel document wait for the I-485 to be decided?",
  answer:
    "No. Advance parole on a pending I-485 is for travel while the I-485 is still open, and it's decided on its own " +
    "receipt. Filed with the (c)(9) work permit, the two can come on one card, which USCIS's chart lists as category " +
    '(c)(9)(P): "Pending adjustment applicants requesting a combo card".',
  quote: "Pending adjustment applicants requesting a combo card",
  source: "i765WithOthers",
};

/** The instructions read were the Apr 22 2026 edition: no filing window for advance parole, and no extension of the other two. */
const TRAVEL_DOCUMENT_EXPIRING: WaitAnswer = {
  id: "travel-document-expiring",
  question: "My travel document is about to expire. When do I file again?",
  answer:
    "Before the date printed on it, and early enough for the wait this page shows. The I-131's instructions name no " +
    "first day to file for advance parole again. To come back, USCIS says you generally need a " +
    '"Valid and unexpired travel document", and an I-131 that\'s still pending isn\'t one. A reentry permit and a refugee ' +
    "travel document can't be extended either: each takes a new I-131. The rule that lets some people keep working on an " +
    "expired card is about work permits only.",
  quote: "Valid and unexpired travel document",
  source: "travelDocuments",
};

const TRAVEL_DOCUMENT_NOT_ARRIVED: WaitAnswer = {
  id: "travel-document-not-arrived",
  question: "My advance parole is approved. Where's the document?",
  answer:
    'It comes by mail, usually with no tracking: for advance parole documents given to people in the US, USCIS says "We ' +
    'generally use standard USPS mail". If it hasn\'t come, look for a copy in your USCIS online account. If there\'s none ' +
    "there either, send USCIS a case inquiry with your receipt number. Filed with a work permit, the two can come on one card instead.",
  quote: "We generally use standard USPS mail",
  source: "delivery",
};

const I485J_AND_I485: WaitAnswer = {
  id: "i485j-and-i485",
  question: "Does the I-485J get a decision of its own?",
  answer:
    "Not one you'll see on its receipt. It's a supplement confirming the job offer USCIS relies on " +
    '"when we approve your Form I-485". Of the 24,493 I-485J receipts our sample had checked by Nov 27 2026, none ' +
    "showed an approval and 99.6% still read Case Was Received. Follow the I-485's own receipt for the decision.",
  quote: "when we approve your Form I-485",
  source: "i485j",
};

/**
 * How long premium processing takes, asked of an AI more than any I-140 question (the Nov 30 2026 grounded check cited
 * other sites). USCIS's promise is "adjudicative action", which an evidence request counts as, so some of people's
 * reported premium times run past it (counted from the day premium was asked for, each kind of I-140 on its own row).
 */
const I140_PREMIUM: WaitAnswer = {
  id: "i140-premium",
  question: "How long does an I-140 take with premium processing?",
  answer:
    "USCIS promises to act within 15 business days for most I-140 categories, including EB-2 and EB-3 with a PERM. " +
    "For multinational executives and managers and the national interest waiver it's 45 business days. Miss it, and " +
    "USCIS refunds the fee. The clock starts when USCIS receives the premium request (Form I-907). Acting can mean an approval, a " +
    "denial or a request for evidence, and an evidence request stops the clock: USCIS says " +
    '"a new premium processing time period will begin" when it gets your answer. That\'s why some of the times people ' +
    "report on this page run past the promise.",
  quote: "a new premium processing time period will begin",
  source: "premium",
};

/** The travel warning for past unlawful presence (src/lib/paroleTravel.ts), on each form whose holders travel on it. */
const PAROLE_TRAVEL: WaitAnswer = {
  id: "travel-unlawful-presence",
  question: PAROLE_TRAVEL_QUESTION,
  answer: PAROLE_TRAVEL_ANSWER,
  quote: "departed on or after August 14, 2026",
  source: "unlawfulPresence",
};

const BY_FORM: Readonly<Record<string, readonly WaitAnswer[]>> = {
  "I-140": [I140_PREMIUM],
  "I-765": [H4_EAD, WORK_PERMIT_AND_I485, SPOUSE_WORK_PERMIT_FIRST],
  "I-131": [TRAVEL_DOCUMENT_NOT_ARRIVED, TRAVEL_DOCUMENT_EXPIRING, TRAVEL_DOCUMENT_AND_I485, PAROLE_TRAVEL],
  "I-821": [PAROLE_TRAVEL],
  "I-821D": [PAROLE_TRAVEL],
  "I-485": [I485J_AND_I485],
  "I-129": [H4_AND_H1B],
  "I-539": [H4_EAD],
};

/** The section a form's answers sit under, and its short name in the page's chapter list. */
export function waitSection(form: string): { title: string; label: string; lede: string } {
  if (form === "I-140") {
    return { title: "How fast premium processing is", label: "Premium processing", lede: "What USCIS promises when you pay for premium processing, in its own words." };
  }
  if (form === "I-131") {
    return { title: "Before you travel", label: "Before you travel", lede: "Where the document is, when it runs out, what it waits for and what leaving can mean, from USCIS's own pages." };
  }
  return { title: "What waits for what", label: "What waits for what", lede: "Two filings at once, and whether one holds up the other, in USCIS's own words." };
}

/** The questions a form's page answers, the one asked most first. */
export function waitAnswers(form: string): readonly WaitAnswer[] {
  return BY_FORM[form] ?? [];
}

/** The same answers for the page's FAQ markup. */
export function waitFaqs(form: string): { q: string; a: string }[] {
  return waitAnswers(form).map((w) => ({ q: w.question, a: w.answer }));
}
