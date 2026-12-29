/**
 * USCIS government fees from Form G-1055: the employment-based green card's, which the calculator sums, and each form
 * page's filing fee (src/lib/uscisFormFacts.ts points at these; it holds no figure of its own).
 *
 * Every figure below is copied from one edition of USCIS's fee schedule and
 * carries that edition's date, so the page can print "as of" honestly and a
 * later edition is a one-file change. Nothing here is estimated: attorney
 * fees, DOL costs (PERM and the prevailing wage request carry no filing fee)
 * and medical exams vary by case and are named on the page as not included.
 *
 * Source: USCIS Form G-1055, Fee Schedule, edition 10/26/26, read from the
 * PDF at https://www.uscis.gov/g-1055 on Oct 28 2026. Each figure was read
 * again in edition 11/30/26 on Dec 14 2026, form by form on the schedule's own
 * page (https://www.uscis.gov/g-1055?topic_id=<the form's id>), and none had
 * changed (USCIS's notice of that edition names its EB-5 fees). Relevant rows:
 *   I-140 paper $715 (online $665); Asylum Program Fee with the I-140:
 *   regular petitioner $600, small employer (25 or fewer full-time
 *   employees) or self-petitioner $300, nonprofit $0.
 *   I-907 premium processing for an I-140: $2,965.
 *   I-485 paper $1,440 (online $1,390); under 14 filing with a parent $950
 *   (online $900). Online filing for the I-485 is new in this edition.
 *   I-765 with a pending I-485 filed on or after Apr 1 2024: $260, paper or online.
 *   I-131 advance parole with a pending I-485: $630 (online $580).
 *   USCIS Immigrant Fee, each person immigrating through a consulate: $235.
 *   I-693 (medical exam) has no USCIS fee; the civil surgeon charges.
 *
 * Through a consulate, State charges its own fee, in its own schedule: 22 CFR 22.1,
 * item 32(b), $345 an employment-based immigrant visa application, read on the eCFR
 * on Oct 28 2026.
 */

export const FEE_SCHEDULE = {
  edition: "11/30/26",
  editionIso: "2026-11-30",
  /** The Eastern day every figure here was last read in that edition. */
  readIso: "2026-12-14",
  source: "https://www.uscis.gov/g-1055",
  i140Paper: 715,
  i140Online: 665,
  asylumProgramFee: { regular: 600, small: 300, nonprofit: 0 } as const,
  i907I140: 2965,
  // The I-907 with each other form that has premium, from its own entry (topic 97333) in the same edition, read Dec 22 2026.
  i907I129: 2965,
  i907I129H2bR: 1780,
  i907I539: 2075,
  i907I765: 1780,
  i907ReadIso: "2026-12-22",
  i485Adult: 1440,
  i485AdultOnline: 1390,
  i485ChildWithParent: 950,
  i485ChildWithParentOnline: 900,
  i765WithPendingI485: 260,
  i131WithPendingI485: 630,
  i131WithPendingI485Online: 580,
  immigrantFee: 235,
  // Each form page's filing fee, from the form's own entry in edition 11/30/26, read Dec 14 2026 (the general filing,
  // unless named). An online figure is here only where the schedule prints one.
  i765Paper: 520,
  i765Online: 470,
  // An asylum applicant's fees under Pub. L. 119-21, from the I-589's and I-765's entries in the same edition, read Dec 22
  // 2026, and the notice that set them for fiscal year 2027 (91 FR 62540, Oct 1 2026).
  /** With the I-589, the principal applicant only. */
  i589Filing: 100,
  /** The first (c)(8) work permit: the whole cost, the filing fee being $0 while the I-589 is pending. */
  i765AsylumFirst: 570,
  /** A (c)(8) renewal: added to the I-765's filing fee. */
  i765AsylumRenewalAdded: 275,
  asylumReadIso: "2026-12-22",
  i129H1bPaper: 780,
  i129H1bOnline: 730,
  // The rest of an H-1B petition's cost, from the I-129's H-1B entry (topic 97264) in the same edition, read Dec 27 2026.
  // The 25-employee line is in the form's own instructions, edition 09/09/26.
  /** The form's fee from a small employer (25 or fewer full-time equivalent employees) or a nonprofit, paper or online. */
  i129H1bSmall: 460,
  /** The ACWIA training fee, by the same 25-employee line. */
  h1bTraining: { regular: 1500, small: 750 } as const,
  /** The Fraud Prevention and Detection Fee: a first H-1B petition for the worker, or a change of employer. */
  h1bFraud: 500,
  /** Pub. L. 114-113's fee: 50 or more US employees, more than half of them on H-1B or L-1. */
  h1bMostlyVisaStaff: 4000,
  /** Each registration for the H-1B lottery: 8 CFR 106.2(c)(11), on eCFR as of Dec 22 2026. */
  h1bRegistration: 215,
  h1bReadIso: "2026-12-27",
  // The I-129 for the other work visas, from the form's own entries in edition 11/30/26 (topic 97261, and 97265 for L),
  // read Dec 29 2026. "Small" is a small employer or a nonprofit, paper or online. The Asylum Program Fee is on top.
  i129Paper: 1015,
  i129Online: 965,
  i129Small: 510,
  i129OPaper: 1055,
  i129OOnline: 1005,
  i129OSmall: 530,
  i129LPaper: 1385,
  i129LOnline: 1335,
  i129LSmall: 695,
  /** The Fraud Prevention and Detection Fee on an L petition: a first L petition for the worker, or a change of employer. */
  lFraud: 500,
  /** Pub. L. 114-113's fee on an L petition: 50 or more US employees, more than half of them on H-1B or L-1. */
  lMostlyVisaStaff: 4500,
  /** An R petition, as the schedule prints it for the employers that file one. */
  i129R: 510,
  // The I-131's re-entry permit and refugee travel document entries (topics 99064 and 99065), the same edition and day.
  i131ReentryPermit: 630,
  i131RefugeeTravel: { refugee: 0, asyleeUnder16: 135, asylee: 165 } as const,
  visaFeesReadIso: "2026-12-29",
  i539Paper: 470,
  i539Online: 420,
  i130Paper: 675,
  i130Online: 625,
  i360Paper: 515,
  /** The standalone investor's petition, its EB-5 Technology Fee included. */
  i526Paper: 7615,
  i824Paper: 590,
  i290bPaper: 800,
  i751Paper: 750,
  i751Online: 700,
  i90Paper: 465,
  i90Online: 415,
  i129fPaper: 675,
  n400Paper: 760,
  n400Online: 710,
  /** Household income at most 400% of the poverty guidelines, with proof; paper only. */
  n400Reduced: 380,
  /** A first TPS registration, paper or online; re-registration is $0. Both add the biometric services fee. */
  i821Initial: 520,
  i821Reregistration: 0,
  i821Biometrics: 30,
  i821dPaper: 85,
  // The forms whose pages carry USCIS's posted time only, from the same edition, read Dec 14 2026.
  i129cwPaper: 1015,
  i129cwOnline: 965,
  /** A small employer or a nonprofit, paper or online. */
  i129cwSmall: 510,
  /** Pub. L. 110-229's supplemental educational funding fee, for each worker, each year. */
  i129cwEducation: 210,
  /** The Fraud Prevention and Detection Fee, each petition. */
  i129cwFraud: 50,
  /** $0 for a U petitioner or a T applicant (the form's own entry, read Dec 29 2026). */
  i192Paper: 1100,
  i212Paper: 1175,
  i407Paper: 0,
  i600aPaper: 920,
  i601Paper: 1050,
  i612Paper: 1100,
  i765vPaper: 0,
  i800aPaper: 920,
  n600kPaper: 1385,
  n600kOnline: 1335,
  /** A child whose adoption is final and who is a child under INA 101(b)(1)(E), (F) or (G), paper or online. */
  n600kAdopted: 0,
  // The N-336 and N-648, from their own entries in the same edition, read Dec 29 2026.
  n336Paper: 830,
  n336Online: 780,
  /** A hearing after a denied military naturalization (INA 328 or 329), paper or online. */
  n336Military: 0,
  n648Paper: 0,
  // Sixteen more form pages' fees, from the same edition, read Dec 14 2026. Each is paper only unless an online figure
  // sits beside it, and $0 is the schedule's own figure for that filing.
  i829Paper: 5000,
  /** The regional center investor's petition, its EB-5 Technology Fee included. */
  i526ePaper: 7850,
  /** The EB-5 Reform and Integrity Act of 2022's Integrity Fund fee, paid apart with a first I-526E; none with an amendment. */
  i526eIntegrityFund: 1100,
  i526eAmendment: 7775,
  i601aPaper: 795,
  i730Paper: 0,
  i914Paper: 0,
  i918Paper: 0,
  n565Paper: 555,
  n565Online: 505,
  /** A certificate that's wrong through USCIS's error, paper or online. */
  n565UscisError: 0,
  n600Paper: 1385,
  n600Online: 1335,
  /** A current or former service member asking for their own certificate (never their children's), paper or online. */
  n600ServiceMember: 0,
  /** A child whose adoption is final and who is a child under INA 101(b)(1)(E), (F) or (G), paper or online. */
  n600Adopted: 0,
  i102Paper: 560,
  /** Pub. L. 119-21's fee for a replacement or first I-94, paid apart; none to replace an I-94W or I-95. */
  i102I94Fee: 24,
  /** A first I-94 for a nonimmigrant member of the armed forces, NATO or the Partnership for Peace (the I-94 fee still due). */
  i102ServiceMember: 0,
  i102UscisError: 0,
  i600Paper: 920,
  /** The first I-600 filed while the I-600A approval lasts. */
  i600FirstInApproval: 0,
  i800Paper: 920,
  /** The first I-800 filed while the I-800A approval lasts. */
  i800FirstInApproval: 0,
  i817Paper: 760,
  i929Paper: 0,
  i956Paper: 44115,
  i956Amendment: 9835,
  i956fPaper: 42675,
  /** A first or later deferred action request. */
  g325aPaper: 0,
  /** With a work permit asked for in Part 3, item 1, in every category but a special immigrant juvenile's ($0). */
  g325aWithWorkPermit: 520,
} as const;

/** The State Department's fees for a green card through a consulate, from its own schedule. */
export const STATE_FEES = {
  citation: "22 CFR 22.1, item 32(b)",
  source: "https://www.ecfr.gov/current/title-22/chapter-I/subchapter-C/part-22/section-22.1",
  readIso: "2026-12-23",
  ivEmployment: 345,
  /** Item 32(a): an immediate relative or family preference applicant. */
  ivFamily: 325,
  familyCitation: "22 CFR 22.1, items 32(a) and 34",
  /** Item 34: the affidavit of support review, charged only when it's reviewed in the US (the National Visa Center). */
  affidavitReview: 120,
} as const;

export type PetitionerKind = keyof typeof FEE_SCHEDULE.asylumProgramFee;

/**
 * How the green card is got: adjusting status inside the US (Form I-485), or an immigrant visa
 * from a US consulate abroad (consular processing, through the National Visa Center).
 */
export type GreenCardRoute = "aos" | "cp";
export const GREEN_CARD_ROUTES: readonly GreenCardRoute[] = ["aos", "cp"];

/** What the green card is through: a job (Form I-140) or a relative (Form I-130). */
export type FeeBasis = "job" | "family";

export interface FeeInput {
  /** A job (the default) or a relative. A relative's case has no asylum program fee and no premium processing. */
  basis?: FeeBasis;
  /** I-130s filed, for a relative's case (one by default): a citizen files one for each immediate relative. */
  petitions?: number;
  /** Regular petitioner, small employer / self-petitioner, or nonprofit. */
  petitioner: PetitionerKind;
  /** Whether the forms that can be filed online are (the I-140, I-485 and I-131); paper otherwise. */
  online?: boolean;
  /** Adjustment of status (the default) or consular processing. */
  route?: GreenCardRoute;
  /** Premium processing on the I-140. */
  premium?: boolean;
  /** Adults (14 and over) filing an I-485, the principal included. */
  adults: number;
  /** Children under 14 filing with a parent. */
  children?: number;
  /** Adults who also file for a work permit (I-765). Adjustment of status only. */
  workPermits?: number;
  /** Adults who also file for advance parole (I-131). Adjustment of status only. */
  travelDocuments?: number;
}

export interface FeeLine {
  form: string;
  /** Whose fee it is: USCIS's schedule (G-1055) or State's (22 CFR 22.1). */
  agency: "USCIS" | "State";
  label: string;
  /** Number of copies of this fee; a per-person line prints its count. */
  count: number;
  /** The single fee, in dollars. */
  each: number;
  total: number;
}

export interface FeeResult {
  lines: FeeLine[];
  /** The petition stage (I-140 with its asylum program fee and any premium, or the I-130). */
  petitionTotal: number;
  /** The green card itself: the I-485 and its optional I-765 and I-131, or the consular fees. */
  applicationTotal: number;
  total: number;
  edition: string;
  source: string;
}

const count = (n: number | undefined, name: string): number => {
  const v = n ?? 0;
  if (!Number.isInteger(v) || v < 0 || v > 20) throw new Error(`${name} must be a whole number from 0 to 20`);
  return v;
};

/**
 * Sum the government fees for one case, through a job or a relative. Per-person lines are
 * capped at the number of adults for the work permit and travel document,
 * because those forms ride a pending I-485 and each adult files their own.
 */
export function calculateGreenCardFees(input: FeeInput): FeeResult {
  const adults = count(input.adults, "adults");
  const children = count(input.children, "children");
  const permits = Math.min(count(input.workPermits, "workPermits"), adults);
  const travel = Math.min(count(input.travelDocuments, "travelDocuments"), adults);
  const S = FEE_SCHEDULE;

  const online = input.online ?? false;
  const line = (form: string, label: string, c: number, each: number, agency: FeeLine["agency"] = "USCIS"): FeeLine => ({
    form, agency, label, count: c, each, total: c * each,
  });
  const how = online ? "filed online" : "filed on paper";
  const family = input.basis === "family";
  const petitions = family ? Math.max(count(input.petitions ?? 1, "petitions"), 1) : 1;
  const petition: FeeLine[] = family ? [line("I-130", `Petition for a relative, ${how}`, petitions, online ? S.i130Online : S.i130Paper)] : [
    line("I-140", `Immigrant petition, ${how}`, 1, online ? S.i140Online : S.i140Paper),
    line(
      "Asylum Program Fee",
      input.petitioner === "nonprofit" ? "Nonprofit petitioner" : input.petitioner === "small" ? "Small employer or self-petitioner" : "Regular petitioner",
      1,
      S.asylumProgramFee[input.petitioner],
    ),
  ];
  if (input.premium && !family) petition.push(line("I-907", "Premium processing for the I-140", 1, S.i907I140));

  const application: FeeLine[] = [];
  if (input.route === "cp") {
    // Through a consulate: no I-485, work permit or travel document. Everyone immigrating pays
    // State's visa fee at the National Visa Center and USCIS's immigrant fee before travelling.
    const people = adults + children;
    if (people > 0) {
      application.push(
        family
          ? line("DS-260", "Immigrant visa application, family-based", people, STATE_FEES.ivFamily, "State")
          : line("DS-260", "Immigrant visa application, employment-based", people, STATE_FEES.ivEmployment, "State"),
      );
      if (family) application.push(line("I-864 review", "Affidavit of support review at the National Visa Center, counted once for each I-130", petitions, STATE_FEES.affidavitReview, "State"));
      application.push(line("USCIS Immigrant Fee", "USCIS immigrant fee, before travelling", people, S.immigrantFee));
    }
  } else {
    if (adults > 0) application.push(line("I-485", `Adjustment of status, age 14 and over, ${how}`, adults, online ? S.i485AdultOnline : S.i485Adult));
    if (children > 0) {
      application.push(
        line("I-485", `Adjustment of status, under 14 filing with a parent, ${how}`, children, online ? S.i485ChildWithParentOnline : S.i485ChildWithParent),
      );
    }
    if (permits > 0) application.push(line("I-765", "Work permit with a pending I-485", permits, S.i765WithPendingI485));
    if (travel > 0) application.push(line("I-131", `Advance parole with a pending I-485, ${how}`, travel, online ? S.i131WithPendingI485Online : S.i131WithPendingI485));
  }

  const sum = (ls: FeeLine[]) => ls.reduce((a, l) => a + l.total, 0);
  const petitionTotal = sum(petition);
  const applicationTotal = sum(application);
  return {
    lines: [...petition, ...application],
    petitionTotal,
    applicationTotal,
    total: petitionTotal + applicationTotal,
    edition: S.edition,
    source: S.source,
  };
}
