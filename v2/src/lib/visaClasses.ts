/**
 * The visa classes with a processing time page of their own, one list: what each page draws from USCIS's posted times,
 * premium processing, State's visas, USCIS's evidence requests and its fee schedule, and the words around them. A new
 * class is an entry here and a page.tsx of a few lines; the page itself is src/components/uscis/VisaClassPage.tsx.
 *
 * Plain module: the pages, their records and the tests read it.
 */

import { PREMIUM_BUSINESS_DAYS } from "@convex/lib/perm/calculators/premiumClock";
import { FEE_SCHEDULE as S } from "@convex/lib/perm/calculators/greenCardFees";
import { formatDollars } from "@/lib/format";
import { O_POSTED } from "@/lib/o1Posted";
import { O1 } from "@/lib/o1Visa";
import { PREMIUM_PAGE_SOURCE, type PostedSubject, type PremiumRule } from "@/lib/postedTimePage";
import { VISA_TIME_PAGES } from "@/lib/siteMap";
import { ASYLUM_FEE, fee, type FeeFacts, type FeeLine } from "@/lib/uscisFormFacts";

export interface VisaClassPageDef {
  path: string;
  /** The page's one name (src/lib/siteMap.ts), its H1. */
  name: string;
  title: string;
  description: string;
  /** The first row is the page's lead; the rest get a figure and a history of their own. */
  rows: readonly [PostedSubject, ...PostedSubject[]];
  /** State's visa class symbols for these visas, the principal one first: it ranks the consulates. */
  visas?: { classes: readonly string[]; wait?: "work" | "student" };
  /** USCIS's evidence-request file keys (src/lib/uscisRfe.ts) for these petitions. */
  rfe?: readonly string[];
  /** Another posted row drawn on one chart beside the first. */
  compare?: { label: string; posted: { form: string; subtype: string } };
  /** A fee entry of its own, where the form's usual entry is another category's. */
  fee?: FeeFacts;
  /** What comes after the petition, or what the posted time covers: a sentence or two, and where it goes on. */
  after: { words: string; href: string; link: string; source?: { href: string; label: string } };
  next: readonly { href: string; label: string }[];
}

/** A page's address and name, from the site map. */
const page = (p: { href: string; name: string }) => ({ path: p.href, name: p.name });

const USCIS = "https://www.uscis.gov";
const E_PAGE = `${USCIS}/working-in-the-united-states/temporary-workers/e-2-treaty-investors`;
const TN_PAGE = `${USCIS}/working-in-the-united-states/temporary-workers/tn-usmca-professionals`;
const PERMIT_RULE = "https://www.ecfr.gov/current/title-8/chapter-I/subchapter-B/part-223";

/** USCIS's premium processing page for an I-129 class: 15 business days (8 CFR 106.4(e)). */
const premium129 = (lists: string, forOne: string): PremiumRule => ({
  businessDays: PREMIUM_BUSINESS_DAYS["I-129"],
  quote: "adjudicative action to be taken within 15 business days",
  lists,
  forOne,
  source: PREMIUM_PAGE_SOURCE,
});

/** An I-539 asking to change to F, J or M: 30 business days, once every prerequisite is in (8 CFR 106.4(e), (f)(2)). */
const PREMIUM_539: PremiumRule = {
  businessDays: PREMIUM_BUSINESS_DAYS["I-539"],
  quote: "30 business days for Form I-539 applicants requesting a change of status to F-1, F-2, M-1, M-2, J-1 or J-2 nonimmigrant status, once all prerequisites have been met",
  lists: "Form I-539 requests to change to F-1, F-2, M-1, M-2, J-1 or J-2 status",
  forOne: "a change of status to F, J or M",
  startsWhen: "has every prerequisite, biometrics among them",
  source: PREMIUM_PAGE_SOURCE,
};

type Words = Pick<PostedSubject, "plural" | "one" | "printsOne" | "leadOne" | "leadPlural" | "howLongAfter" | "row">;

/** A row's words, the questions worded from its class's name: "L-1", "petition". */
function row(
  posted: { form: string; subtype: string },
  word: string,
  premium: PremiumRule | null,
  words: Words,
  noun: "petition" | "application" = "petition",
): PostedSubject {
  return {
    posted,
    premium,
    noun,
    ...words,
    ask: {
      howLong: `How long does ${words.leadOne} take at USCIS?`,
      premium: `How long does ${word} premium processing take?`,
      trend: `Is the ${word} processing time going up or down?`,
      inquiry: `When can I ask USCIS about my ${word} ${noun}?`,
      offices: `Does each service center post its own ${word} time?`,
    },
  };
}

const i129 = (subtype: string) => ({ form: "I-129", subtype });
const i539 = (subtype: string) => ({ form: "I-539", subtype });
const H1B_EXTENSION = { label: "H-1B extension", posted: i129("137-H1B3") };

const RECEIPT = (word: string) => ({ href: "/uscis-case-status", label: `Track your own ${word} receipt, with an email when it moves` });
const INQUIRY = (form: string) => ({ href: `/tools/uscis-case-inquiry?form=${form}`, label: `Your own ${form} on the calendar, and the day you can ask USCIS` });
const FORM_PAGE = (form: string) => ({ href: `/uscis-processing-times/${form.toLowerCase()}`, label: `Every ${form} category's posted time, and USCIS's quarterly typical time` });
const RFE_PAGE = { href: "/uscis-rfe-rates", label: "How often USCIS asks I-129 petitions for more evidence" };
const WAITS = { href: "/visa-wait-times", label: "The interview wait at each consulate" };
const I140_NEXT = { href: "/uscis-processing-times/i-140", label: "The I-140 that a green card from a job goes through" };

/** A fee line for each way of filing: the usual employer, and a small employer or nonprofit. */
const petitionLines = (paper: number, online: number, small: number): FeeLine[] => [
  { what: "A petition", paper, online },
  { what: "From a small employer or a nonprofit", paper: small, online: small },
];
const GENERAL_FEE = fee(97261, petitionLines(S.i129Paper, S.i129Online, S.i129Small), ASYLUM_FEE, S.visaFeesReadIso);
const L_FEE = fee(
  97265,
  petitionLines(S.i129LPaper, S.i129LOnline, S.i129LSmall),
  `A first L petition or a change of employer adds a ${formatDollars(S.lFraud)} fraud fee. Some large H-1B and L employers pay ${formatDollars(S.lMostlyVisaStaff)} more. ${ASYLUM_FEE}`,
  S.visaFeesReadIso,
);
const O_FEE = fee(97261, petitionLines(S.i129OPaper, S.i129OOnline, S.i129OSmall), ASYLUM_FEE, S.visaFeesReadIso);
const R_FEE = fee(97261, [{ what: "An R petition", paper: S.i129R, online: S.i129R }], ASYLUM_FEE, S.visaFeesReadIso);
const TRAVEL_FEE = fee(
  99064,
  [
    { what: "Re-entry permit", paper: S.i131ReentryPermit },
    { what: "Refugee travel document, for a refugee", paper: S.i131RefugeeTravel.refugee },
    { what: "Refugee travel document, asylee under 16", paper: S.i131RefugeeTravel.asyleeUnder16 },
    { what: "Refugee travel document, asylee 16 or older", paper: S.i131RefugeeTravel.asylee },
  ],
  undefined,
  S.visaFeesReadIso,
);

export const L1_PAGE: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.l1),
  title: "L-1 Visa Processing Time, L-1A and L-1B",
  description: "How long an L-1A or L-1B petition takes at USCIS: its posted time, how it has moved, premium processing, evidence requests and the visas issued.",
  rows: [
    row(i129("137-L"), "L-1", premium129("L-1A, L-1B and blanket L petitions on Form I-129", "an L petition"), {
      plural: "L petitions",
      one: "an L petition",
      printsOne: "L petitions, L-1A, L-1B and blanket L together",
      leadOne: "an L-1 petition",
      leadPlural: "L-1 petitions",
      howLongAfter: "It posts one time for L-1A, L-1B and blanket petitions.",
    }),
  ],
  visas: { classes: ["L1", "L2"], wait: "work" },
  rfe: ["l1a", "l1b", "l1_blanket"],
  compare: H1B_EXTENSION,
  fee: L_FEE,
  after: {
    words: "An approved petition isn't the visa: from abroad, most people then apply for the L-1 visa at a US consulate. An L-1A manager may later be sponsored in EB-1C with no PERM.",
    href: "/guides/eb1c-vs-l1a",
    link: "L-1A and EB-1C",
  },
  next: [FORM_PAGE("I-129"), RECEIPT("L-1"), RFE_PAGE, WAITS, I140_NEXT, INQUIRY("I-129")],
};

export const E_PAGE_DEF: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.e2),
  title: "E-2 Visa Processing Time, E-1 and E-3",
  description: "How long USCIS takes to change or extend E-1, E-2 or E-3 status: its posted times, how they have moved, premium processing and the E visas issued.",
  rows: [
    row(i129("137-E"), "E-2", premium129("E-1, E-2 and E-3 on Form I-129", "an E petition"), {
      row: "E-1 and E-2",
      plural: "E petitions",
      one: "an E petition",
      printsOne: "E-1 and E-2 petitions",
      leadOne: "an E-1 or E-2 petition",
      leadPlural: "E-1 and E-2 petitions",
    }),
    row(i129("137-E3"), "E-3", premium129("E-1, E-2 and E-3 on Form I-129", "an E petition"), {
      row: "E-3",
      plural: "E-3 petitions",
      one: "an E-3 petition",
      printsOne: "E-3 petitions, for Australians",
      leadOne: "an E-3 petition",
      leadPlural: "E-3 petitions",
    }),
  ],
  visas: { classes: ["E2", "E1", "E3", "E3R"] },
  fee: GENERAL_FEE,
  after: {
    words: "From abroad, E visas are applied for at a US consulate, with no petition at USCIS. The posted time is for changing to or extending E status inside the US.",
    href: "/visa-wait-times",
    link: "The interview wait at each consulate",
    source: { href: E_PAGE, label: "USCIS's E-2 page" },
  },
  next: [FORM_PAGE("I-129"), RECEIPT("E"), WAITS, INQUIRY("I-129")],
};

export const TN_PAGE_DEF: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.tn),
  title: "TN Visa Processing Time, Regular and Premium",
  description: "How long USCIS takes with a TN petition: its posted time, how it has moved, premium processing, evidence requests and the TN visas issued.",
  rows: [
    row(i129("137-TN"), "TN", premium129("TN-1 and TN-2 on Form I-129", "a TN petition"), {
      plural: "TN petitions",
      one: "a TN petition",
      printsOne: "TN petitions",
      leadOne: "a TN petition",
      leadPlural: "TN petitions",
    }),
  ],
  visas: { classes: ["TN", "TD"] },
  rfe: ["tn"],
  compare: H1B_EXTENSION,
  fee: GENERAL_FEE,
  after: {
    words: "Mexican citizens abroad apply for a TN visa at a US consulate in Mexico, and Canadians apply at a port of entry or preclearance. The posted time is for a petition filed with USCIS, such as an extension inside the US.",
    href: "/border-wait-times",
    link: "Waits at the land borders",
    source: { href: TN_PAGE, label: "USCIS's TN page" },
  },
  next: [FORM_PAGE("I-129"), RECEIPT("TN"), RFE_PAGE, I140_NEXT, INQUIRY("I-129")],
};

export const P_PAGE_DEF: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.p1),
  title: "P-1 Visa Processing Time, Regular and Premium",
  description: "How long a P-1, P-2 or P-3 petition takes at USCIS: its posted time, how it has moved, premium processing, evidence requests and the visas issued.",
  rows: [
    row(i129("137-P"), "P-1", premium129("P-1, P-2 and P-3 petitions on Form I-129", "a P petition"), {
      plural: "P petitions",
      one: "a P petition",
      printsOne: "P petitions, P-1, P-2 and P-3 together",
      leadOne: "a P-1 petition",
      leadPlural: "P-1 petitions",
      howLongAfter: "It posts one time for P-1, P-2 and P-3 petitions.",
    }),
  ],
  visas: { classes: ["P1", "P2", "P3", "P4"], wait: "work" },
  rfe: ["p"],
  compare: { label: "O-1 and O-2", posted: O_POSTED },
  fee: GENERAL_FEE,
  after: {
    words: "An approved petition isn't the visa: from abroad, you still apply for the P visa at a US consulate.",
    href: "/visa-wait-times",
    link: "The interview wait at each consulate",
  },
  next: [{ href: VISA_TIME_PAGES.o1.href, label: "The O-1, for people with extraordinary ability" }, FORM_PAGE("I-129"), RECEIPT("P-1"), RFE_PAGE, INQUIRY("I-129")],
};

export const R_PAGE_DEF: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.r1),
  title: "R-1 Visa Processing Time, Religious Workers",
  description: "How long USCIS takes with a religious worker's R-1 petition and I-360 green card petition: posted times, premium processing and visas issued.",
  rows: [
    row(i129("137-R"), "R-1", premium129("R-1 petitions on Form I-129", "an R petition"), {
      row: "R-1 petition",
      plural: "R-1 petitions",
      one: "an R-1 petition",
      printsOne: "R petitions",
      leadOne: "an R-1 petition",
      leadPlural: "R-1 petitions",
    }),
    row({ form: "I-360", subtype: "135D-RW" }, "religious worker I-360", null, {
      row: "Green card (I-360)",
      plural: "religious workers' I-360s",
      one: "a religious worker's I-360",
      printsOne: "religious workers' I-360 petitions",
      leadOne: "a religious worker's green card petition (I-360)",
      leadPlural: "religious workers' I-360s",
    }),
  ],
  visas: { classes: ["R1", "R2"] },
  rfe: ["r1"],
  fee: R_FEE,
  after: {
    words: "An approved I-360 isn't the green card. It waits for an EB-4 visa number, and the visa bulletin says when yours comes up.",
    href: "/visa-bulletin/categories",
    link: "Where each green card category stands",
  },
  next: [{ href: "/uscis-processing-times/i-360", label: "Every I-360 category's posted time" }, FORM_PAGE("I-129"), RECEIPT("R-1"), RFE_PAGE, INQUIRY("I-129")],
};

export const STUDENT_PAGE: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.student),
  title: "F-1 Change of Status Processing Time",
  description: "How long USCIS takes to change your status to F, J or M on Form I-539, extend it or reinstate it: posted times, premium processing and history.",
  rows: [
    row(i539("139A-FMJ"), "F-1 change of status", PREMIUM_539, {
      row: "Change to F, J or M",
      plural: "changes to F, J or M status",
      one: "a change of status to F, J or M",
      printsOne: "I-539s asking to change to F, J or M status",
      leadOne: "a change to F-1 status",
      leadPlural: "changes to F-1 status",
    }, "application"),
    row(i539("139B-FMJ"), "F, J or M extension", null, {
      row: "F, J or M extension",
      plural: "F, J and M extensions",
      one: "an F, J or M extension",
      printsOne: "I-539s asking to extend F, J or M stay",
      leadOne: "an extension",
      leadPlural: "extensions",
    }, "application"),
    row(i539("139C"), "reinstatement", null, {
      row: "Reinstatement",
      plural: "reinstatements to student status",
      one: "a reinstatement",
      printsOne: "I-539s asking to reinstate student status",
      leadOne: "a reinstatement",
      leadPlural: "reinstatements",
    }, "application"),
  ],
  visas: { classes: ["F1", "M1", "J1"], wait: "student" },
  after: {
    words: "A change of status happens inside the US and issues no visa. If you travel abroad afterwards, you need the visa from a US consulate before you come back.",
    href: "/visa-wait-times",
    link: "The student visa interview wait at each consulate",
  },
  next: [FORM_PAGE("I-539"), RECEIPT("I-539"), { href: "/opt-tracker", label: "The work permit after you study: OPT, week by week" }, INQUIRY("I-539")],
};

export const B2_PAGE: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.b2),
  title: "B-2 Extension Processing Time, I-539",
  description: "How long USCIS takes to extend a B-1 or B-2 visit, or change to one, on Form I-539: its posted times and how they have moved.",
  rows: [
    row(i539("139B-B"), "B-2 extension", null, {
      row: "Extension of a visit",
      plural: "B-1 and B-2 extensions",
      one: "a B-2 extension",
      printsOne: "I-539s asking to extend a B-1 or B-2 stay",
      leadOne: "a B-2 extension",
      leadPlural: "B-2 extensions",
    }, "application"),
    row(i539("139A-B"), "change to B-2", null, {
      row: "Change to B-1 or B-2",
      plural: "changes to B-1 or B-2 status",
      one: "a change to B status",
      printsOne: "I-539s asking to change to B-1 or B-2 status",
      leadOne: "a change to B-2 status",
      leadPlural: "changes to B-2 status",
    }, "application"),
  ],
  after: {
    words: "An extension covers time inside the US and issues no visa. Send it before the date on your I-94.",
    href: "/uscis-processing-times/i-539",
    link: "Every I-539 request's posted time",
  },
  next: [FORM_PAGE("I-539"), RECEIPT("I-539"), INQUIRY("I-539")],
};

export const REENTRY_PAGE: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.reentry),
  title: "Re-entry Permit Processing Time, I-131",
  description: "How long USCIS takes with a re-entry permit or refugee travel document on Form I-131: its posted time, how it has moved, the fee and filing rules.",
  rows: [
    row({ form: "I-131", subtype: "141A-RT" }, "re-entry permit", null, {
      plural: "re-entry permits and refugee travel documents",
      one: "a re-entry permit",
      printsOne: "re-entry permits and refugee travel documents together",
      leadOne: "a re-entry permit",
      leadPlural: "re-entry permits",
      howLongAfter: "It posts one time for re-entry permits and refugee travel documents.",
    }, "application"),
  ],
  fee: TRAVEL_FEE,
  after: {
    words: "File while you're in the US; leaving before the decision doesn't affect it. A re-entry permit is good for 2 years, a refugee travel document for 1 year.",
    href: "/uscis-processing-times/i-131",
    link: "Advance parole and every other I-131",
    source: { href: PERMIT_RULE, label: "8 CFR part 223" },
  },
  next: [FORM_PAGE("I-131"), RECEIPT("I-131"), { href: "/tools/n400-physical-presence", label: "Count your days outside the US for citizenship" }, INQUIRY("I-131")],
};

export const O1_PAGE: VisaClassPageDef = {
  ...page(VISA_TIME_PAGES.o1),
  title: "O-1 Visa Processing Time, Regular and Premium",
  description: "How long an O-1 petition takes at USCIS: its posted time for O petitions, every posting at each service center, and premium processing's 15 business days.",
  rows: [O1],
  visas: { classes: ["O1", "O2", "O3"], wait: "work" },
  rfe: ["o"],
  fee: O_FEE,
  after: {
    words: "An approved petition isn't the visa itself. From abroad, you still apply for the O-1 visa at a US consulate.",
    href: "/visa-wait-times",
    link: "The interview wait at each consulate",
  },
  next: [
    { href: "/guides/o-1b-visa", label: "What an O-1B is: the O-1 for the arts, film and TV" },
    FORM_PAGE("I-129"),
    { href: "/self-petition", label: "From O-1 to EB-1A: the green card you file yourself" },
    RECEIPT("O-1"),
    RFE_PAGE,
    INQUIRY("I-129"),
  ],
};

/** Every class page, in the menu's order. */
export const VISA_CLASS_PAGES: readonly VisaClassPageDef[] = [
  O1_PAGE,
  L1_PAGE,
  E_PAGE_DEF,
  TN_PAGE_DEF,
  P_PAGE_DEF,
  R_PAGE_DEF,
  STUDENT_PAGE,
  B2_PAGE,
  REENTRY_PAGE,
];
