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

import { ANNUAL_FEE } from "@/lib/asylumClock";
import { FEE_SCHEDULE } from "@/lib/perm";

const USCIS = "https://www.uscis.gov";
/** The Eastern day the form pages below were read. */
const READ = "2026-12-14";
/** The Eastern day the checklist links were read. */
const CHECKLIST_READ = "2026-12-24";
/** The Eastern day the I-589's, N-336's and N-648's pages and fees were read. */
const LATER_READ = "2026-12-29";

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
  edition?: {
    printed: string;
    source: string;
    read: string;
    note?: string;
    /** The first day USCIS takes only this edition, and the older ones it takes until then, where its page says so. */
    only?: { from: string; until: readonly string[] };
  };
  fee?: {
    lines: readonly FeeLine[];
    /** Other fees that go with it, in a few words. */
    plus?: string;
    /** The form's own entry in USCIS's fee schedule: every filing category and every extra fee. */
    source: string;
    edition: string;
    read: string;
  };
  /** A recent USCIS change a filer should know before filing, in a few plain sentences. */
  change?: { words: string; source: string; label: string; read: string };
  /** USCIS's own page saying where to file, as the form's page links it. */
  whereToFile?: { href: string; label: string; source: string; read: string };
  /** USCIS's own checklist of what to send, where the form's page links one. Linked, never copied. */
  checklist?: { href: string; read: string; pdf?: boolean };
}

/** One fee entry: the lines, what goes with them, and the schedule page it was read from. */
export type FeeFacts = NonNullable<FormFacts["fee"]>;

export const fee = (topic: number, lines: readonly FeeLine[], plus?: string, read: string = FEE_SCHEDULE.readIso): FormFacts["fee"] => ({
  lines,
  ...(plus ? { plus } : {}),
  source: `${USCIS}/g-1055?topic_id=${topic}`,
  edition: FEE_SCHEDULE.edition,
  read,
});

const edition = (slug: string, printed: string, note?: string, read: string = READ): FormFacts["edition"] => ({
  printed,
  source: `${USCIS}/${slug}`,
  read,
  ...(note ? { note } : {}),
});

const filing = (slug: string, href: string, label: string, read: string = READ): FormFacts["whereToFile"] => ({
  href: href.startsWith("http") ? href : `${USCIS}${href}`,
  label,
  source: `${USCIS}/${slug}`,
  read,
});

const page = (slug: string, read: string = READ): FormFacts["page"] => ({ href: `${USCIS}/${slug}`, read });

const checklist = (href: string, pdf?: boolean): FormFacts["checklist"] => ({
  href: `${USCIS}${href}`,
  read: CHECKLIST_READ,
  ...(pdf ? { pdf } : {}),
});

/** USCIS's checklist pages sit under this path, one per form. */
const guidance = (form: string) => checklist(`/forms/filing-guidance/checklist-of-required-initial-evidence-for-form-${form}-for-informational-purposes-only`);

const usd = (n: number) => `$${n.toLocaleString("en-US")}`;

const S = FEE_SCHEDULE;
const FEE_WAIVER = "Some can ask for a fee waiver on Form I-912.";
export const ASYLUM_FEE = `Plus a $${S.asylumProgramFee.regular} Asylum Program Fee ($${S.asylumProgramFee.small} for a small employer or a self-petitioner, none for a nonprofit).`;

/** By the form's name as the form pages print it (FormPage.form). */
export const FORM_FACTS: Readonly<Record<string, FormFacts>> = {
  "I-140": {
    page: page("i-140"),
    edition: edition("i-140", "06/07/24"),
    fee: fee(97275, [{ paper: S.i140Paper, online: S.i140Online }], ASYLUM_FEE),
    whereToFile: filing("i-140", "/forms/all-forms/direct-filing-addresses-for-form-i-140-immigrant-petition-for-alien-worker", "USCIS's filing addresses for the I-140"),
    checklist: guidance("i-140"),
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
    checklist: guidance("i-485"),
  },
  "I-765": {
    page: page("i-765"),
    edition: edition("i-765", "08/21/25"),
    fee: fee(97312, [
      { paper: S.i765Paper, online: S.i765Online },
      { what: "With a pending I-485 you paid for, filed on or after April 1, 2024", paper: S.i765WithPendingI485, online: S.i765WithPendingI485 },
    ]),
    whereToFile: filing("i-765", "/i-765-addresses", "USCIS's filing addresses for the I-765"),
    checklist: guidance("i-765"),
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
      [
        { what: "An H-1B petition", paper: S.i129H1bPaper, online: S.i129H1bOnline },
        { what: "An H-1B petition from a small employer or a nonprofit", paper: S.i129H1bSmall, online: S.i129H1bSmall },
      ],
      "An H-1B petition adds a training fee, a fraud fee and, for most employers, the Asylum Program Fee. Other classifications have their own fees.",
    ),
    whereToFile: filing("i-129", "/i-129-addresses", "USCIS's filing addresses for the I-129"),
    checklist: checklist("/i-129Checklist"),
  },
  "I-539": {
    page: page("i-539"),
    edition: edition("i-539", "08/28/24"),
    fee: fee(97292, [{ paper: S.i539Paper, online: S.i539Online }]),
    whereToFile: filing("i-539", "/i-539-addresses", "USCIS's filing addresses for the I-539"),
    checklist: checklist("/i-539Checklist"),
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
    checklist: guidance("i-360"),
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
    change: {
      words:
        "On December 9, 2026 USCIS updated its guidance on replacing the documents it issues, green cards included, for requests pending or filed from that day on. A document with wrong information generally has to go back before USCIS issues a new one. Tell USCIS within 10 days of a change of address.",
      source: `${USCIS}/sites/default/files/document/policy-manual-updates/20261209-SecureDocs.pdf`,
      label: "USCIS policy alert PA-2026-20",
      read: "2026-12-22",
    },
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
    edition: {
      ...edition("n-400", "01/30/26", "USCIS goes by the day you send it or its postmark. It asks for your social media usernames and phone numbers from the last 5 years, your emails from the last 10, and your parents, brothers and sisters.")!,
      read: "2026-12-29",
      only: { from: "2027-01-19", until: ["01/20/25"] },
    },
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
  "I-192": {
    page: page("i-192", LATER_READ),
    edition: edition("i-192", "01/20/25", undefined, LATER_READ),
    fee: fee(97277, [{ paper: S.i192Paper }], "A U petitioner or a T applicant pays none.", LATER_READ),
    // USCIS prints the I-192's filing places, by who you are and where you live, on the form's own page.
    whereToFile: filing("i-192", "/i-192", "Where to File, on USCIS's I-192 page", LATER_READ),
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
  "I-829": {
    page: page("i-829"),
    edition: { ...edition("i-829", "11/30/26")!, only: { from: "2027-01-04", until: ["01/20/25"] } },
    fee: fee(97324, [{ paper: S.i829Paper }]),
    // USCIS prints the I-829's address on the form's own page, under Where to File.
    whereToFile: filing("i-829", "/i-829", "Where to File, on USCIS's I-829 page"),
  },
  "I-526E": {
    page: page("i-526e"),
    edition: edition("i-526e", "01/20/25"),
    fee: fee(
      97291,
      [
        { what: "A petition, the EB-5 Technology Fee included", paper: S.i526ePaper },
        { what: "An amendment", paper: S.i526eAmendment },
      ],
      `A first petition adds a separate ${usd(S.i526eIntegrityFund)} Integrity Fund fee; an amendment doesn't.`,
    ),
    whereToFile: filing("i-526e", "/i-526-addresses", "USCIS's filing addresses for the I-526 and I-526E"),
  },
  "I-601A": {
    page: page("i-601a"),
    edition: edition("i-601a", "01/20/25"),
    fee: fee(97302, [{ paper: S.i601aPaper }], "VAWA self-petitioners and special immigrant juveniles pay none."),
    // USCIS prints the I-601A's address on the form's own page, under Where to File.
    whereToFile: filing("i-601a", "/i-601a", "Where to File, on USCIS's I-601A page"),
    checklist: checklist("/sites/default/files/document/forms/i-601achecklist_english.pdf", true),
  },
  "I-730": {
    page: page("i-730"),
    edition: edition("i-730", "01/20/25"),
    fee: fee(97310, [{ paper: S.i730Paper }]),
    // USCIS prints the I-730's address on the form's own page, under Where to File.
    whereToFile: filing("i-730", "/i-730", "Where to File, on USCIS's I-730 page"),
  },
  "I-914": {
    page: page("i-914"),
    edition: edition("i-914", "09/14/26"),
    fee: fee(97336, [{ paper: S.i914Paper }]),
    // USCIS prints the I-914's addresses, by where you live, on the form's own page, under Where to File.
    whereToFile: filing("i-914", "/i-914", "Where to File, on USCIS's I-914 page"),
  },
  "I-918": {
    // USCIS's own address for the page is /I-918; /i-918 redirects there.
    page: page("I-918"),
    edition: edition(
      "I-918",
      "01/20/25",
      "Printed at the foot of each page. USCIS says it will publish a new edition soon, and this one stays usable until then though its expiration date has passed.",
    ),
    fee: fee(97339, [{ paper: S.i918Paper }]),
    // USCIS prints the I-918's addresses, by where you live, on the form's own page, under Where to File.
    whereToFile: filing("I-918", "/I-918", "Where to File, on USCIS's I-918 page"),
  },
  "N-565": {
    page: page("n-565"),
    edition: edition("n-565", "02/27/25"),
    fee: fee(
      97355,
      [
        { paper: S.n565Paper, online: S.n565Online },
        { what: "A certificate that's wrong through USCIS's error", paper: S.n565UscisError, online: S.n565UscisError },
      ],
      FEE_WAIVER,
    ),
    // USCIS gives online filing and the mailing address on the form's own page, under Where to File.
    whereToFile: filing("n-565", "/n-565", "Where to File, on USCIS's N-565 page"),
  },
  "N-600": {
    page: page("n-600"),
    edition: edition("n-600", "01/20/25"),
    fee: fee(
      97356,
      [
        { paper: S.n600Paper, online: S.n600Online },
        { what: "A current or former service member, for their own certificate", paper: S.n600ServiceMember, online: S.n600ServiceMember },
        { what: "A child whose adoption is final, under INA section 101(b)(1)(E), (F) or (G)", paper: S.n600Adopted, online: S.n600Adopted },
      ],
      `A service member's children don't get the service member's exemption. ${FEE_WAIVER}`,
    ),
    // USCIS gives online filing and the mailing address on the form's own page, under Where to File.
    whereToFile: filing("n-600", "/n-600", "Where to File, on USCIS's N-600 page"),
  },
  "I-102": {
    page: page("i-102"),
    edition: edition("i-102", "04/01/24"),
    fee: fee(
      97260,
      [
        { paper: S.i102Paper },
        { what: "A first I-94 for a member of the armed forces, NATO or the Partnership for Peace", paper: S.i102ServiceMember },
        { what: "A replacement after USCIS's error", paper: S.i102UscisError },
      ],
      `A replacement or first I-94 adds a separate ${usd(S.i102I94Fee)} fee (Pub. L. 119-21), service members included. Replacing a lost, stolen or damaged I-94W or I-95 doesn't.`,
    ),
    whereToFile: filing(
      "i-102",
      "/forms/all-forms/direct-filing-addresses-for-form-i-102-application-for-replacementinitial-nonimmigrant-departure",
      "USCIS's filing addresses for the I-102",
    ),
  },
  "I-600": {
    page: page("i-600"),
    edition: edition("i-600", "01/20/25"),
    fee: fee(
      97296,
      [
        { paper: S.i600Paper },
        { what: "Your first I-600 while your I-600A approval lasts", paper: S.i600FirstInApproval },
      ],
      `Each later one while that approval lasts costs ${usd(S.i600Paper)} for a child who isn't a birth sibling, nothing for a birth sibling.`,
    ),
    whereToFile: filing(
      "i-600",
      "/forms/all-forms/filing-instructions-for-form-i-600-petition-to-classify-orphan-as-an-immediate-relative",
      "USCIS's filing instructions for the I-600",
    ),
  },
  "I-800": {
    page: page("i-800"),
    edition: edition("i-800", "01/20/25"),
    fee: fee(
      97314,
      [
        { paper: S.i800Paper },
        { what: "Your first I-800 while your I-800A approval lasts", paper: S.i800FirstInApproval },
      ],
      `Each later one while that approval lasts costs ${usd(S.i800Paper)} for a child who isn't a birth sibling, nothing for a birth sibling.`,
    ),
    // USCIS prints the I-800's address on the form's own page, under Where to File.
    whereToFile: filing("i-800", "/i-800", "Where to File, on USCIS's I-800 page"),
  },
  "I-817": {
    page: page("i-817"),
    edition: edition("i-817", "04/01/24"),
    fee: fee(97320, [{ paper: S.i817Paper }], FEE_WAIVER),
    whereToFile: filing(
      "i-817",
      "/forms/all-forms/direct-filing-addresses-for-form-i-817-application-for-family-unity-benefits",
      "USCIS's filing addresses for the I-817",
    ),
  },
  "I-929": {
    page: page("i-929"),
    edition: edition("i-929", "01/20/25"),
    fee: fee(97342, [{ paper: S.i929Paper }]),
    // USCIS prints the I-929's address on the form's own page, under Where to File.
    whereToFile: filing("i-929", "/i-929", "Where to File, on USCIS's I-929 page"),
  },
  "I-956": {
    page: page("i-956"),
    edition: edition("i-956", "04/01/24"),
    fee: fee(97345, [{ paper: S.i956Paper }, { what: "An amendment", paper: S.i956Amendment }]),
    // USCIS prints the I-956's address on the form's own page, under Where to File.
    whereToFile: filing("i-956", "/i-956", "Where to File, on USCIS's I-956 page"),
  },
  "I-956F": {
    page: page("i-956f"),
    edition: edition("i-956f", "04/01/24"),
    fee: fee(97346, [{ paper: S.i956fPaper }]),
    // USCIS prints the I-956F's address on the form's own page, under Where to File.
    whereToFile: filing("i-956f", "/i-956f", "Where to File, on USCIS's I-956F page"),
  },
  "G-325A": {
    page: page("g-325a"),
    edition: edition("g-325a", "01/20/25"),
    fee: fee(
      97247,
      [
        { what: "A first or later request", paper: S.g325aPaper },
        { what: "Asking for a work permit with it (Part 3, item 1)", paper: S.g325aWithWorkPermit },
      ],
      `None for a special immigrant juvenile asking for a work permit. ${FEE_WAIVER}`,
    ),
    // USCIS prints the G-325A's addresses, by where you live, on the form's own page, under Where to File.
    whereToFile: filing("g-325a", "/g-325a", "Where to File, on USCIS's G-325A page"),
  },
  "I-589": {
    page: page("i-589", LATER_READ),
    edition: edition("i-589", "07/28/26", undefined, LATER_READ),
    fee: fee(
      97294,
      [{ what: "The main applicant only, with the application", paper: S.i589Filing }],
      `Plus the annual asylum fee, ${usd(ANNUAL_FEE.dollars)} in fiscal year ${ANNUAL_FEE.fiscalYear}, paid online when USCIS sends a notice. The work permit has its own fees.`,
      LATER_READ,
    ),
    // USCIS says who files with it and where on the form's own page, under Where to File.
    whereToFile: filing("i-589", "/i-589", "Where to File, on USCIS's I-589 page", LATER_READ),
  },
  "N-336": {
    page: page("n-336", LATER_READ),
    edition: edition("n-336", "04/01/24", undefined, LATER_READ),
    fee: fee(
      97351,
      [
        { paper: S.n336Paper, online: S.n336Online },
        { what: "After a denied military naturalization (INA section 328 or 329)", paper: S.n336Military, online: S.n336Military },
      ],
      FEE_WAIVER,
      LATER_READ,
    ),
    // USCIS gives online filing and the mailing addresses on the form's own page, under Where to File.
    whereToFile: filing("n-336", "/n-336", "Where to File, on USCIS's N-336 page", LATER_READ),
  },
  "N-648": {
    page: page("n-648", LATER_READ),
    edition: edition("n-648", "09/25/24", undefined, LATER_READ),
    fee: fee(97359, [{ paper: S.n648Paper }], undefined, LATER_READ),
    // USCIS says to send it with the N-400 or later, on the form's own page, under Where to File.
    whereToFile: filing("n-648", "/n-648", "Where to File, on USCIS's N-648 page", LATER_READ),
  },
};

export function formFacts(form: string): FormFacts | null {
  return FORM_FACTS[form] ?? null;
}

/** "$715 on paper, $665 online", "$260 on paper or online", "$800 on paper". */
export function feeWords(l: FeeLine): string {
  if (l.online === undefined) return `${usd(l.paper)} on paper`;
  if (l.online === l.paper) return `${usd(l.paper)} on paper or online`;
  return `${usd(l.paper)} on paper, ${usd(l.online)} online`;
}
