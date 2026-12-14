/**
 * What USCIS's own pages say about each form that has a form page (src/lib/uscisForms.ts): its page, the edition date
 * it prints, the filing fee in its fee schedule (Form G-1055) and where to file. A plain module: the form page's facts
 * row reads it (components/uscis/FormFacts.tsx).
 *
 * Every value was read on USCIS's own page on the day it carries, and names that page. A value not found there is left
 * out, never guessed. The fees' figures live once, in FEE_SCHEDULE (convex/lib/perm/calculators/greenCardFees.ts);
 * this file only says which figure a form shows. Where to file is always a link to USCIS's page: no address is copied
 * here, and no form is kept on this site.
 */

import { FEE_SCHEDULE } from "@/lib/perm";

const USCIS = "https://www.uscis.gov";
/** The Eastern day the form pages below were read. */
const READ = "2026-12-14";

/** One fee a form shows: on paper and online where USCIS's schedule prints both. */
export interface FeeLine {
  /** Which filing the figure is for, when the form shows more than its general fee. */
  what?: string;
  paper: number;
  /** Absent where the schedule prints no online fee for it. */
  online?: number;
}

export interface FormFacts {
  /** USCIS's page for the form: the form, its instructions and how to file. */
  page: { href: string; read: string };
  /** The edition date USCIS prints for the form, mm/dd/yy as printed, read on its page. */
  edition?: { printed: string; source: string; read: string; note?: string };
  fee?: {
    lines: readonly FeeLine[];
    /** Other fees that go with it, in a few words. */
    plus?: string;
    /** The form's own entry in USCIS's fee schedule: every filing category and every extra fee. */
    source: string;
    edition: string;
    read: string;
  };
  /** USCIS's own page saying where to file, as the form's page links it. */
  whereToFile?: { href: string; label: string; source: string; read: string };
}

const fee = (topic: number, lines: readonly FeeLine[], plus?: string): FormFacts["fee"] => ({
  lines,
  ...(plus ? { plus } : {}),
  source: `${USCIS}/g-1055?topic_id=${topic}`,
  edition: FEE_SCHEDULE.edition,
  read: FEE_SCHEDULE.readIso,
});

const edition = (slug: string, printed: string, note?: string): FormFacts["edition"] => ({
  printed,
  source: `${USCIS}/${slug}`,
  read: READ,
  ...(note ? { note } : {}),
});

const filing = (slug: string, href: string, label: string): FormFacts["whereToFile"] => ({
  href: href.startsWith("http") ? href : `${USCIS}${href}`,
  label,
  source: `${USCIS}/${slug}`,
  read: READ,
});

const page = (slug: string): FormFacts["page"] => ({ href: `${USCIS}/${slug}`, read: READ });

const S = FEE_SCHEDULE;
const ASYLUM_FEE = `Plus a $${S.asylumProgramFee.regular} Asylum Program Fee ($${S.asylumProgramFee.small} for a small employer or a self-petitioner, none for a nonprofit).`;

/** By the form's name as the form pages print it (FormPage.form). */
export const FORM_FACTS: Readonly<Record<string, FormFacts>> = {
  "I-140": {
    page: page("i-140"),
    edition: edition("i-140", "06/07/24"),
    fee: fee(97275, [{ paper: S.i140Paper, online: S.i140Online }], ASYLUM_FEE),
    whereToFile: filing("i-140", "/forms/all-forms/direct-filing-addresses-for-form-i-140-immigrant-petition-for-alien-worker", "USCIS's filing addresses for the I-140"),
  },
  "I-485": {
    page: page("i-485"),
    edition: edition("i-485", "09/18/26"),
    fee: fee(97286, [
      { paper: S.i485Adult, online: S.i485AdultOnline },
      { what: "Under 14, filing with a parent's I-485", paper: S.i485ChildWithParent, online: S.i485ChildWithParentOnline },
    ]),
    whereToFile: filing(
      "i-485",
      "/forms/all-forms/direct-filing-addresses-for-form-i-485-application-to-register-permanent-residence-or-adjust-status",
      "USCIS's filing addresses for the I-485",
    ),
  },
  "I-765": {
    page: page("i-765"),
    edition: edition("i-765", "08/21/25"),
    fee: fee(97312, [
      { paper: S.i765Paper, online: S.i765Online },
      { what: "With a pending I-485 you paid for, filed on or after April 1, 2024", paper: S.i765WithPendingI485, online: S.i765WithPendingI485 },
    ]),
    whereToFile: filing("i-765", "/i-765-addresses", "USCIS's filing addresses for the I-765"),
  },
  "I-131": {
    page: page("i-131"),
    edition: edition("i-131", "04/22/26"),
    fee: fee(99067, [{ what: "Advance parole, with a pending I-485", paper: S.i131WithPendingI485, online: S.i131WithPendingI485Online }]),
    whereToFile: filing("i-131", "/i-131-addresses", "USCIS's filing addresses for the I-131"),
  },
  "I-129": {
    page: page("i-129"),
    edition: edition("i-129", "09/09/26"),
    fee: fee(
      97264,
      [{ what: "An H-1B petition", paper: S.i129H1bPaper, online: S.i129H1bOnline }],
      "Other classifications have their own fees, and most employers add the Asylum Program Fee.",
    ),
    whereToFile: filing("i-129", "/i-129-addresses", "USCIS's filing addresses for the I-129"),
  },
  "I-539": {
    page: page("i-539"),
    edition: edition("i-539", "08/28/24"),
    fee: fee(97292, [{ paper: S.i539Paper, online: S.i539Online }]),
    whereToFile: filing("i-539", "/i-539-addresses", "USCIS's filing addresses for the I-539"),
  },
  "I-130": {
    page: page("i-130"),
    edition: edition("i-130", "04/01/24"),
    fee: fee(97270, [{ paper: S.i130Paper, online: S.i130Online }]),
    whereToFile: filing("i-130", "/i-130-addresses", "USCIS's filing addresses for the I-130"),
  },
  "I-360": {
    page: page("i-360"),
    edition: edition("i-360", "01/20/25"),
    fee: fee(97282, [{ paper: S.i360Paper }], "Some special immigrants, such as VAWA self-petitioners, pay no filing fee."),
    whereToFile: filing(
      "i-360",
      "/forms/all-forms/direct-filing-addresses-for-form-i-360-immigrant-petition-for-amerasian-widower-or-special-immigrant",
      "USCIS's filing addresses for the I-360",
    ),
  },
  "I-526": {
    page: page("i-526"),
    edition: edition("i-526", "01/20/25"),
    fee: fee(97290, [{ what: "A standalone investor, the EB-5 Technology Fee included", paper: S.i526Paper }]),
    whereToFile: filing("i-526", "/i-526-addresses", "USCIS's filing addresses for the I-526 and I-526E"),
  },
  "I-824": {
    page: page("i-824"),
    edition: edition("i-824", "04/01/24"),
    fee: fee(97323, [{ paper: S.i824Paper }]),
    whereToFile: filing("i-824", "/i-824-addresses", "USCIS's filing addresses for the I-824"),
  },
  "I-290B": {
    page: page("i-290b"),
    edition: edition("i-290b", "05/31/24"),
    fee: fee(97280, [{ paper: S.i290bPaper }]),
    whereToFile: filing("i-290b", "/i-290b-addresses", "USCIS's filing addresses for the I-290B"),
  },
  "I-751": {
    page: page("i-751"),
    edition: edition("i-751", "04/01/24"),
    fee: fee(97311, [{ paper: S.i751Paper, online: S.i751Online }]),
    whereToFile: filing("i-751", "/i-751-direct-filing-addresses", "USCIS's filing addresses for the I-751"),
  },
  "I-90": {
    page: page("i-90"),
    edition: edition("i-90", "01/20/25"),
    fee: fee(97259, [{ paper: S.i90Paper, online: S.i90Online }]),
    // USCIS prints the I-90's addresses on the form's own page, under Where to File.
    whereToFile: filing("i-90", "/i-90", "Where to File, on USCIS's I-90 page"),
  },
  "I-129F": {
    page: page("i-129f"),
    edition: edition("i-129f", "01/20/25"),
    fee: fee(97268, [{ paper: S.i129fPaper }]),
    // USCIS prints the I-129F's address on the form's own page, under Where to File.
    whereToFile: filing("i-129f", "/i-129f", "Where to File, on USCIS's I-129F page"),
  },
  "N-400": {
    page: page("n-400"),
    edition: edition("n-400", "01/20/25"),
    fee: fee(97352, [
      { paper: S.n400Paper, online: S.n400Online },
      { what: "Household income at most 400% of the poverty guidelines, with proof", paper: S.n400Reduced },
    ]),
    whereToFile: filing("n-400", "/forms/all-forms/direct-filing-addresses-for-form-n-400-application-for-naturalization", "USCIS's filing addresses for the N-400"),
  },
  "I-821": {
    page: page("i-821"),
    edition: edition("i-821", "01/20/25"),
    fee: fee(
      97321,
      [
        { what: "A first registration", paper: S.i821Initial, online: S.i821Initial },
        { what: "Re-registration", paper: S.i821Reregistration, online: S.i821Reregistration },
      ],
      `Each adds a $${S.i821Biometrics} biometric services fee, paid apart.`,
    ),
    // The I-821's page sends paper filers to the TPS page, which gives each country's address.
    whereToFile: filing("i-821", "/humanitarian/temporary-protected-status", "USCIS's TPS page, for your country's filing address"),
  },
  "I-821D": {
    page: page("i-821d"),
    edition: edition("i-821d", "01/20/25"),
    fee: fee(97322, [{ paper: S.i821dPaper }], `Filed with an I-765 for the work permit: $${S.i765Paper} on paper, $${S.i765Online} online.`),
    whereToFile: filing(
      "i-821d",
      "/forms/all-forms/direct-filing-addresses-for-form-i-821d-consideration-of-deferred-action-for-childhood-arrivals",
      "USCIS's filing addresses for the I-821D",
    ),
  },
  "I-129CW": {
    page: page("i-129cw"),
    edition: edition("i-129cw", "01/20/25"),
    fee: fee(
      97266,
      [
        { paper: S.i129cwPaper, online: S.i129cwOnline },
        { what: "A small employer or a nonprofit", paper: S.i129cwSmall, online: S.i129cwSmall },
      ],
      `Plus a $${S.i129cwEducation} educational funding fee for each worker, each year, a $${S.i129cwFraud} fraud prevention and detection fee, and a $${S.asylumProgramFee.regular} Asylum Program Fee ($${S.asylumProgramFee.small} for a small employer, none for a nonprofit).`,
    ),
    // USCIS prints the I-129CW's address on the form's own page, under Where to File.
    whereToFile: filing("i-129cw", "/i-129cw", "Where to File, on USCIS's I-129CW page"),
  },
  "I-212": {
    page: page("i-212"),
    edition: edition("i-212", "01/20/25"),
    fee: fee(
      97279,
      [{ paper: S.i212Paper }],
      "Some pay none, among them certain Afghan and Iraqi special immigrants and VAWA self-petitioners.",
    ),
    whereToFile: filing(
      "i-212",
      "/forms/all-forms/direct-filing-addresses-for-form-i-212-application-for-permission-to-reapply-for-admission-into-the",
      "USCIS's filing addresses for the I-212",
    ),
  },
  "I-407": {
    page: page("i-407"),
    edition: edition("i-407", "09/25/24"),
    fee: fee(97285, [{ paper: S.i407Paper }]),
    // USCIS prints the I-407's address on the form's own page, under Where to File.
    whereToFile: filing("i-407", "/i-407", "Where to File, on USCIS's I-407 page"),
  },
  "I-600A": {
    page: page("i-600a"),
    edition: edition("i-600a", "01/20/25"),
    fee: fee(97297, [{ paper: S.i600aPaper }]),
    whereToFile: filing("i-600a", "/i-600a-addresses", "USCIS's filing instructions for the I-600A"),
  },
  "I-601": {
    page: page("i-601"),
    edition: edition("i-601", "01/20/25"),
    fee: fee(
      97301,
      [{ paper: S.i601Paper }],
      "Some pay none, among them special immigrant juveniles, T and U applicants and VAWA self-petitioners.",
    ),
    whereToFile: filing("i-601", "/i-601-addresses", "USCIS's filing addresses for the I-601"),
  },
  "I-612": {
    page: page("i-612"),
    edition: edition("i-612", "04/01/24"),
    fee: fee(97304, [{ paper: S.i612Paper }]),
    // USCIS prints the I-612's addresses, by where you live, on the form's own page, under Where to File.
    whereToFile: filing("i-612", "/i-612", "Where to File, on USCIS's I-612 page"),
  },
  "I-765V": {
    page: page("i-765v"),
    edition: edition("i-765v", "01/20/25"),
    fee: fee(97313, [{ paper: S.i765vPaper }]),
    // USCIS prints the I-765V's address on the form's own page, under Where to File.
    whereToFile: filing("i-765v", "/i-765v", "Where to File, on USCIS's I-765V page"),
  },
  "I-800A": {
    page: page("i-800a"),
    edition: edition("i-800a", "01/20/25"),
    fee: fee(97316, [{ paper: S.i800aPaper }]),
    // USCIS prints the I-800A's addresses on the form's own page, under Where to File.
    whereToFile: filing("i-800a", "/i-800a", "Where to File, on USCIS's I-800A page"),
  },
  "N-600K": {
    page: page("n-600k"),
    edition: edition("n-600k", "01/20/25"),
    fee: fee(97357, [
      { paper: S.n600kPaper, online: S.n600kOnline },
      { what: "A child whose adoption is final, under INA section 101(b)(1)(E), (F) or (G)", paper: S.n600kAdopted, online: S.n600kAdopted },
    ]),
    // USCIS gives online filing and the mailing address on the form's own page, under Where to File.
    whereToFile: filing("n-600k", "/n-600k", "Where to File, on USCIS's N-600K page"),
  },
};

export function formFacts(form: string): FormFacts | null {
  return FORM_FACTS[form] ?? null;
}

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

/** "$715 on paper, $665 online", "$260 on paper or online", "$800 on paper". */
export function feeWords(l: FeeLine): string {
  if (l.online === undefined) return `${usd(l.paper)} on paper`;
  if (l.online === l.paper) return `${usd(l.paper)} on paper or online`;
  return `${usd(l.paper)} on paper, ${usd(l.online)} online`;
}
