/**
 * One page per USCIS form: which forms get a page, the lines each draws, and
 * the arithmetic over USCIS's quarterly rows. Plain module: the page, the
 * sitemap and the tests read it.
 *
 * USCIS's quarterly workbook prints a row per form AND per kind of case, and
 * it renames rows: the I-130 was one row until FY2024 Q4 and two from FY2025
 * Q1, and every I-131 row took a new name in FY2026 Q1. A line here names
 * each title a row has carried, and joins two only where the old and new rows
 * plainly count the same cases (advance parole, parole in place). A row whose
 * meaning we can't match across a rename stays its own line, drawn only over
 * the quarters it existed.
 *
 * A quarter we hold no file for is a gap: a dashed empty frame on the
 * charts, never a zero and never a line drawn through it.
 */

import { VISA_TIME_PAGES } from "@/lib/siteMap";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { trackerHref } from "@/lib/uscisFormFaces";
import { HEARING_IN_TIME } from "@/lib/uscis/formNext";
import { quarterMonths } from "@/lib/uscisQuarterlyShape";
import { searchRows } from "@/lib/search/rowsHref";

export interface FormLine {
  key: string;
  /** What the line counts, in plain words. */
  label: string;
  /**
   * The same cases said inside a sentence ("USCIS decided half its ___ within 6 months"): a plural noun phrase that
   * names the form as USCIS writes it. A row's label can't stand there: "With a pending I-485" lowercased into that
   * sentence read "half its with a pending i-485 I-765s" (Nov 28 2026).
   */
  inSentence: string;
  /** Every title USCIS has printed for this row, newest first. */
  titles: readonly string[];
  /** The FY2016 to FY2024 factsheet's row for the same cases, by its basis, when it has one. */
  factsheet?: string;
  /** USCIS's median for this line counts the months to a first review, never to a decision (its own footnote). */
  review?: true;
}

export interface FormPage {
  slug: string;
  form: string;
  /** The form's name as people know it. */
  name: string;
  /** Who files it and why, in a sentence or two. A legal line carries its official address beside it. */
  who: string;
  lines: readonly FormLine[];
  /** Where to go next on this site. */
  links: ReadonlyArray<{ href: string; label: string }>;
  /**
   * What one receipt month of our USCIS sample mixes, for a form whose cases come in kinds that move at different
   * speeds. USCIS's status page never says which kind a case is, so a month's shares are every kind together, and
   * a share of the I-765's months was read as the work permit beside a pending I-485 (Dec 1 2026). `noun` and `kinds`
   * say so in words; `line` is this page's line whose median the month's share points to, and `paper` the posted
   * time beside it (lib/uscisMonthShare.ts sampleMix).
   */
  /** `premium`: that premium cases count in each month too, decided in weeks, so the newest months run ahead of a
   *  regular case (a reader asking about regular processing reads the bars as theirs otherwise). */
  sampleMix?: { noun: string; kinds: string; line?: string; paper?: "ead" | "ap"; premium?: string };
  /**
   * USCIS's quarterly workbook has no row of its own for this form, so `lines` is empty and the page leads with the time
   * USCIS posts for it, office by office. Its page draws no quarterly chart and never says the workbook hasn't arrived.
   */
  postedOnly?: true;
  /**
   * USCIS posts no processing time for this form and its quarterly workbook prints no usable median, so the page says
   * that and leads with what's waiting and what USCIS completed in the newest quarter.
   */
  noTime?: true;
  /** Our receipt checks see none of this form's decisions, so its page draws nothing from them. */
  noSample?: true;
  /**
   * What the workbook's Approved and Denied columns hold, where the form's own footnote says they aren't plain approvals
   * and denials. Absent: "approved" and "denied".
   */
  outcomeWords?: { granted: string; refused: string };
  /**
   * Other codes USCIS posts this form's times under, listed beside its own: a supplement filed on an approved form is
   * posted as a form of its own ("I-600A3", Supplement 3 to the I-600A, on USCIS's I-600A page).
   */
  alsoPosted?: readonly string[];
  /** Words people search with, for the site search. */
  terms: string;
}

const TIMELINE = { href: "/tools/green-card-timeline", label: "Plan the whole green card, step by step" };
/** A visa's own processing time page, from the form its petition or application is filed on. */
const visaTime = (page: { href: string }, label: string) => ({ href: page.href, label });

const HUB = { href: "/uscis-processing-times", label: "Every form's median, side by side" };
// The forms a marriage to a citizen runs through: the three roads, their forms in order and their fees.
const MARRIAGE = { href: "/guides/marrying-a-us-citizen", label: "Marrying a US citizen: K-1, spouse visa or green card in the US" };
// The form a sponsored spouse fills in for the I-130.
const I130A = { href: "/guides/form-i-130a", label: "Form I-130A: what your spouse fills in, and who signs it" };
const EXPEDITE = { href: "/guides/uscis-expedite-request", label: "Ask USCIS to expedite: the five reasons, and how" };
const DERIVED = { href: "/guides/naturalized-or-derived-citizen", label: "Naturalized or derived citizen: which one you are" };
// A form our USCIS sample reads: your own receipt, and the receipt month USCIS has reached for the form (N27 B.3).
const PAROLE = { href: "/humanitarian-parole", label: "Humanitarian parole: what's open and what ended" };
const REFUGEES = { href: "/refugee-admissions", label: "Refugee admissions: the ceiling and who has arrived" };
const LOOKUP = { href: "/uscis-case-status", label: "Check your own receipt, and get an email when it changes" };
const REACHED = { href: "/uscis-receipt-blocks#reached-title", label: "Which receipt month USCIS has reached" };
// People with your priority date, on the timelines page (N27 Q.2): asked about the I-485, the work permit beside it.
// The road past a green card, and the forms that follow another one.
const N400_EARLY = { href: "/tools/n400-early-filing", label: "The first day you can file your N-400 for citizenship" };
const N400_DAYS = { href: "/tools/n400-physical-presence", label: "Count your days outside the US for the N-400" };
const formLink = (slug: string, label: string) => ({ href: `/uscis-processing-times/${slug}`, label });
const ADJUST = formLink("i-485", "The I-485, the green card application that can follow");
const EB5_DATES = { href: "/visa-bulletin", label: "When an EB-5 priority date is current, from the visa bulletin" };
const I829_NEXT = formLink("i-829", "The I-829, which removes the conditions on an investor's card");
const N600_PROOF = formLink("n-600", "The N-600, a certificate of citizenship");
const YOUR_DATE = { href: "/green-card-timelines#your-date", label: "How far people with your priority date have got" };

const PAGES: readonly FormPage[] = [
  {
    slug: "i-140",
    form: "I-140",
    sampleMix: {
      noun: "I-140",
      kinds: "EB-1, EB-2 (the NIW too) and EB-3",
      premium: "Premium cases count too: USCIS decides those within 15 business days (45 for the NIW and multinational executives and managers), so the newest months run ahead of a regular case.",
    },
    name: "Immigrant Petition for Alien Workers",
    // 8 CFR 204.5(c) and (k)(1): who may file. https://www.law.cornell.edu/cfr/text/8/204.5
    who: "An employer files it to sponsor a worker for a green card, usually after DOL certifies the PERM. Extraordinary ability (EB-1A) and national interest waiver applicants can file their own, and USCIS's notices go to whoever filed.",
    lines: [{ key: "all", label: "Every I-140", inSentence: "I-140s", titles: ["Immigrant Petition for Alien Workers"] }],
    links: [
      { href: "/premium-processing", label: "Premium processing by form: days, fee and refund" },
      { href: "/niw-processing-time", label: "The NIW's posted time at every posting, premium processing and people's reports" },
      { href: "/guides/eta-9089-expiration-and-i140-deadline", label: "When to file the I-140, and its deadline" },
      { href: "/tools/perm-deadline-calculator", label: "The PERM filing window that comes before it" },
      { href: "/i140-awaiting-visa", label: "Approved I-140s waiting for a visa number" },
      LOOKUP,
      REACHED,
      TIMELINE,
    ],
    terms: "i-140 i140 immigrant petition employer green card petition processing time backlog pending waiting how many queue wait calculator tracker premium clock",
  },
  {
    slug: "i-485",
    form: "I-485",
    sampleMix: { noun: "I-485", kinds: "employment, family, asylum, refugee and every other basis", line: "employment" },
    name: "Application to Register Permanent Residence or Adjust Status",
    // 8 CFR 245.2(a)(2) (a visa number first), 209.1 and 209.2 (a year after admission or the grant). https://www.law.cornell.edu/cfr/text/8/245.2 https://www.law.cornell.edu/cfr/text/8/209.2
    who: "The person files it inside the U.S. to become a permanent resident, once a visa number is open to them. Refugees and people granted asylum need no visa number: they file after a year.",
    lines: [
      {
        key: "employment",
        label: "Employment-based",
        inSentence: "employment-based I-485s",
        titles: ["Application to Register Permanent Residence or Adjust Status (Employment)"],
        factsheet: "Employment-based adjustment applications",
      },
      {
        key: "family",
        label: "Family-based",
        inSentence: "family-based I-485s",
        titles: ["Application to Register Permanent Residence or Adjust Status (Family)"],
        factsheet: "Family-based adjustment applications",
      },
      {
        key: "asylum",
        label: "Based on asylum",
        inSentence: "I-485s based on asylum",
        titles: ["Application to Register Permanent Residence or Adjust Status (Asylum)"],
        factsheet: "Based on grant of asylum more than 1 year ago",
      },
      {
        key: "refugee",
        label: "Based on refugee admission",
        inSentence: "I-485s based on refugee admission",
        titles: ["Application to Register Permanent Residence or Adjust Status (Refugee)"],
        factsheet: "Based on refugee admission more than 1 year ago",
      },
      { key: "cuban", label: "Cuban Adjustment Act", inSentence: "I-485s under the Cuban Adjustment Act", titles: ["Application to Register Permanent Residence or Adjust Status (Cuban)"] },
      { key: "other", label: "Every other basis", inSentence: "I-485s on every other basis", titles: ["Application to Register Permanent Residence or Adjust Status (Other)"] },
    ],
    links: [
      { href: "/i485-by-field-office", label: "The I-485 at each field office" },
      { href: "/tools/i485-queue-position", label: "How many people are ahead of you in line" },
      YOUR_DATE,
      LOOKUP,
      REACHED,
      TIMELINE,
      N400_EARLY,
      EXPEDITE,
    ],
    terms: "i-485 i485 adjustment of status green card application aos processing time backlog pending waiting how many",
  },
  {
    slug: "i-765",
    form: "I-765",
    sampleMix: {
      noun: "work permit",
      kinds: "asylum, DACA, OPT, H-4, parole and a pending I-485",
      line: "adjustment",
      paper: "ead",
      premium: "Students' OPT and STEM OPT work permits can pay for premium: USCIS decides those within 30 business days, so the newest months can run ahead of other work permits.",
    },
    name: "Application for Employment Authorization",
    who: "The work permit (EAD): filed with or after a pending I-485, by asylum applicants, by H-4 and L-2 spouses and others.",
    lines: [
      {
        key: "adjustment",
        label: "With a pending I-485",
        inSentence: "I-765s filed with a pending I-485",
        titles: ["Application for Employment Authorization (Adjustment Of Status)"],
        factsheet: "Based on a pending I-485 adjustment application",
      },
      {
        key: "other",
        label: "Every other basis (H-4, L-2 and others)",
        inSentence: "I-765s on every other basis (H-4, L-2 and others)",
        titles: ["Application for Employment Authorization (All Other)"],
        factsheet: "All other applications for employment authorization",
      },
      {
        key: "asylum",
        label: "With a pending asylum application",
        inSentence: "I-765s filed with a pending asylum application",
        titles: ["Application for Employment Authorization (Asylum)"],
        factsheet: "Based on a pending asylum application",
      },
    ],
    links: [{ href: "/premium-processing", label: "Premium processing by form: days, fee and refund" },{ href: "/tools/ead-extension", label: "Whether a renewal extends your work permit" }, YOUR_DATE, LOOKUP, REACHED, TIMELINE, PAROLE, EXPEDITE],
    terms: "i-765 i765 ead work permit employment authorization h-4 ead processing time backlog pending waiting how many",
  },
  {
    slug: "i-131",
    form: "I-131",
    sampleMix: { noun: "I-131", kinds: "advance parole, reentry permits, refugee travel documents and parole", line: "advance-parole", paper: "ap" },
    name: "Application for Travel Document",
    who: "Filed for advance parole (travel while an I-485 is pending), a reentry permit, a refugee travel document or parole.",
    lines: [
      {
        key: "advance-parole",
        label: "Advance parole, from inside the U.S.",
        inSentence: "I-131s for advance parole from inside the U.S.",
        titles: [
          "Application for Advance Parole Document for Aliens Inside the United States",
          "Application for Travel Document (Advance Parole)",
        ],
        factsheet: "Advance Parole Document",
      },
      {
        key: "parole-in-place",
        label: "Parole in place",
        inSentence: "I-131s for parole in place",
        titles: [
          "Application for Travel Document, Parole Documents, and Arrival/Departure Records (Parole in Place)",
          "Application for Travel Document (Parole-in-Place)",
        ],
        factsheet: "Parole in Place",
      },
      {
        key: "travel",
        label: "Travel documents and parole records",
        inSentence: "I-131s for travel documents and parole records",
        titles: ["Application for Travel Documents, Parole Documents, and Arrival/Departure Records"],
      },
      { key: "outside", label: "Parole, from outside the U.S.", inSentence: "I-131s for parole from outside the U.S.", titles: ["Application for Initial Parole Document for Aliens Outside the United States"] },
      { key: "travel-old", label: "Travel documents (until FY2025)", inSentence: "I-131s for travel documents (until FY2025)", titles: ["Application for Travel Document"], factsheet: "Travel Documents" },
      { key: "humanitarian-old", label: "Humanitarian parole (until FY2025)", inSentence: "I-131s for humanitarian parole (until FY2025)", titles: ["Application for Travel Document (Humanitarian Parole)"] },
    ],
    links: [
      { href: "/guides/ead-and-advance-parole-timelines", label: "The work permit and advance parole, step by step" },
      visaTime(VISA_TIME_PAGES.reentry, "A re-entry permit or refugee travel document: the posted time and the fees"),
      LOOKUP,
      REACHED,
      TIMELINE,
      PAROLE,
      EXPEDITE,
    ],
    terms: "i-131 i131 advance parole travel document reentry permit ap processing time backlog pending waiting how many",
  },
  {
    slug: "i-129",
    form: "I-129",
    sampleMix: {
      noun: "I-129",
      kinds: "H-1B, L-1, O-1 and other workers, new and extending",
      premium: "Premium cases count too: USCIS decides those within 15 business days, so the newest months run ahead of a regular case.",
    },
    name: "Petition for a Nonimmigrant Worker",
    who: "An employer files it for an H-1B, L-1, O-1 and other temporary workers, new or extending. USCIS's notices go to the employer or its lawyer, so ask them for a copy.",
    lines: [
      {
        key: "all",
        label: "Every I-129",
        inSentence: "I-129s",
        titles: ["Petition for a Nonimmigrant Worker"],
        factsheet: "Nonimmigrant Petition (non Premium filed)",
      },
    ],
    links: [
      { href: "/premium-processing", label: "Premium processing by form: days, fee and refund" },
      visaTime(VISA_TIME_PAGES.o1, "An O-1 petition's posted time at every posting, and premium processing"),
      visaTime(VISA_TIME_PAGES.l1, "L-1 petitions: posted time, visas issued and evidence requests"),
      visaTime(VISA_TIME_PAGES.e2, "E-1, E-2 and E-3 posted times"),
      visaTime(VISA_TIME_PAGES.tn, "TN petitions: posted time and premium processing"),
      visaTime(VISA_TIME_PAGES.p1, "P-1, P-2 and P-3 petitions: posted time and premium processing"),
      visaTime(VISA_TIME_PAGES.r1, "R-1 religious workers: posted time and premium processing"),
      { href: "/uscis-rfe-rates", label: "How often USCIS asks for more evidence on an I-129" },
      { href: "/h1b-employers", label: "The busiest H-1B employers" },
    ],
    terms: "i-129 i129 h-1b petition nonimmigrant worker l-1 o-1 processing time backlog pending waiting how many",
  },
  {
    slug: "i-539",
    form: "I-539",
    sampleMix: {
      noun: "I-539",
      kinds: "H-4 and L-2 spouses, visitors, students and others",
      premium: "Students and exchange visitors (F, M and J) can pay for premium: USCIS decides those within 30 business days, so the newest months can run ahead of other I-539s.",
    },
    name: "Application to Extend or Change Nonimmigrant Status",
    who: "Filed to extend a stay or change to another status, often by an H-4 or L-2 spouse beside the worker's I-129.",
    lines: [{ key: "all", label: "Every I-539", inSentence: "I-539s", titles: ["Application To Extend/Change Nonimmigrant Status"] }],
    links: [
      visaTime(VISA_TIME_PAGES.student, "A change to F-1, J-1 or M-1: the posted time and premium processing"),
      visaTime(VISA_TIME_PAGES.b2, "A B-2 extension: the posted time and its history"),
      { href: "/premium-processing", label: "Premium processing by form: days, fee and refund" },
      HUB,
    ],
    terms: "i-539 i539 extend change status h-4 extension processing time backlog pending waiting how many",
  },
  {
    slug: "i-130",
    form: "I-130",
    sampleMix: { noun: "I-130", kinds: "spouses, parents and children of citizens, and every other relative", line: "immediate" },
    name: "Petition for Alien Relative",
    who: "A citizen or permanent resident files it to sponsor a family member for a green card.",
    lines: [
      {
        key: "immediate",
        label: "Immediate relatives of citizens",
        inSentence: "I-130s for immediate relatives of citizens",
        titles: ["Petition for Alien Relative (Immediate Relative)"],
        factsheet: "Immediate Relative",
      },
      { key: "other", label: "Every other relative", inSentence: "I-130s for every other relative (all categories together)", titles: ["Petition for Alien Relative (All Other Relative)"] },
      { key: "all-old", label: "Every relative (one row until FY2024)", inSentence: "I-130s", titles: ["Petition for Alien Relative"] },
    ],
    links: [MARRIAGE, I130A, { href: "/visa-bulletin/family", label: "The family visa bulletin" }, { href: "/immigration-appeals#visa-petitions", label: "Appeals of denied I-130s" }, EXPEDITE, HUB],
    terms: "i-130 i130 family petition relative spouse parent processing time backlog pending waiting how many",
  },
  {
    slug: "i-360",
    form: "I-360",
    sampleMix: { noun: "I-360", kinds: "religious workers, VAWA self-petitioners, special immigrant juveniles and others" },
    name: "Petition for Amerasian, Widow(er), or Special Immigrant",
    who: "Filed for special immigrants: religious workers, VAWA self-petitioners, special immigrant juveniles and others.",
    lines: [{ key: "all", label: "Every I-360", inSentence: "I-360s", titles: ["Petition for Amerasian, Widow(er), or Special Immigrant"] }],
    links: [visaTime(VISA_TIME_PAGES.r1, "A religious worker's I-360: the posted time and its history"), { href: "/i140-awaiting-visa", label: "Approved petitions waiting for a visa number" }, HUB],
    terms: "i-360 i360 special immigrant religious worker sij vawa processing time backlog pending waiting how many",
  },
  {
    slug: "i-526",
    form: "I-526",
    name: "Immigrant Petition by Alien Investor",
    who: "An investor files it for an EB-5 green card, standalone or through a regional center (the I-526E).",
    lines: [
      { key: "standalone", label: "Standalone investor", inSentence: "I-526s by standalone investors", titles: ["Immigrant Petition by Standalone Investor"] },
      { key: "legacy", label: "Filed before the 2022 EB-5 law", inSentence: "I-526s filed before the 2022 EB-5 law", titles: ["Immigrant Petition by Alien Investor (Legacy)"] },
    ],
    links: [EB5_DATES, I829_NEXT, HUB],
    terms: "i-526 i526 eb-5 investor petition processing time backlog pending waiting how many",
  },
  {
    slug: "i-824",
    form: "I-824",
    name: "Application for Action on an Approved Application or Petition",
    // https://www.uscis.gov/sites/default/files/document/forms/i-824instr.pdf
    who: "Filed to ask USCIS to send an approval to a consulate, to notify the consulate for a family member following to join, or to issue a duplicate approval notice.",
    lines: [{ key: "all", label: "Every I-824", inSentence: "I-824s", titles: ["Application for Action on an Approved Application or Petition"] }],
    links: [{ href: "/consular-posts", label: "Each consulate's page" }, HUB],
    terms: "i-824 i824 action on approved petition follow to join processing time backlog pending waiting how many",
  },
  {
    slug: "i-290b",
    form: "I-290B",
    sampleMix: { noun: "I-290B", kinds: "appeals and motions on many forms' decisions" },
    name: "Notice of Appeal or Motion",
    who: "Filed to appeal a USCIS denial or to ask USCIS to reopen or reconsider its decision.",
    lines: [{ key: "all", label: "Every I-290B", inSentence: "I-290Bs", titles: ["Notice of Appeal or Motion"] }],
    links: [HUB],
    terms: "i-290b i290b appeal motion reopen reconsider processing time backlog pending waiting how many",
  },
  {
    slug: "i-751",
    form: "I-751",
    name: "Petition to Remove Conditions on Residence",
    // 8 CFR 216.4(a)(1), and the I-751's instructions for a waiver.
    // https://www.law.cornell.edu/cfr/text/8/216.4 https://www.uscis.gov/sites/default/files/document/forms/i-751instr.pdf
    who: "A conditional resident through marriage files it: with the spouse in the 90 days before the two-year card expires, or alone with a waiver (after a divorce, a death or abuse, for example) at any time after conditional residence begins and before removal.",
    lines: [{ key: "all", label: "Every I-751", inSentence: "I-751s", titles: ["Petition to Remove Conditions on Residence"] }],
    links: [MARRIAGE, N400_EARLY, HUB],
    terms: "i-751 i751 remove conditions conditional green card processing time backlog pending waiting how many",
  },
  {
    slug: "i-90",
    form: "I-90",
    name: "Application to Replace Permanent Resident Card",
    // https://www.uscis.gov/i-90
    who: "A permanent resident files it to renew or replace a green card. It doesn't remove the conditions on a two-year card: the I-751 (marriage) or I-829 (investment) does that.",
    lines: [
      {
        key: "all",
        label: "Every I-90",
        inSentence: "I-90s",
        titles: ["Application to Replace Permanent Resident Card"],
        factsheet: "Initial issuance, replacement or renewal",
      },
    ],
    links: [{ href: "/tools/green-card-renewal", label: "The first day you can renew: the renewal window" }, formLink("i-751", "The I-751, for conditions from a marriage"), formLink("i-829", "The I-829, for conditions from an investment"), N400_EARLY, HUB],
    terms: "i-90 i90 renew replace green card processing time backlog pending waiting how many",
  },
  {
    slug: "i-589",
    form: "I-589",
    noTime: true,
    outcomeWords: { granted: "granted", refused: "denied or sent to a judge" },
    name: "Application for Asylum and for Withholding of Removal",
    who: "Filed to ask for asylum in the United States, or for protection from removal.",
    lines: [{ key: "all", label: "Every I-589", inSentence: "I-589s", titles: ["Application for Asylum and for Withholding of Removal"] }],
    links: [
      { href: "/tools/asylum-clock", label: "When you can file for a work permit: the asylum clock" },
      { href: "/guides/asylum-sent-to-court-without-an-interview", label: "Sent to court without an interview: the July 2026 rule" },
      { href: "/tools/annual-asylum-fee", label: "Annual asylum fee: when it's due and how to pay" },
      { href: "/immigration-courts", label: "Asylum cases in immigration court" },
      REFUGEES,
      HUB,
    ],
    terms: "i-589 i589 asylum withholding of removal backlog pending waiting how many uscis grant rate approval rate asylum office",
  },
  {
    slug: "i-129f",
    form: "I-129F",
    name: "Petition for Alien Fiancé(e)",
    // https://www.uscis.gov/i-129f
    who: "A U.S. citizen files it for a fiancé(e) to come to marry (the K-1 visa), or for a spouse to wait in the U.S. while the I-130 is decided (the K-3).",
    lines: [{ key: "all", label: "Every I-129F", inSentence: "I-129Fs", titles: ["Petition for Alien Fiancé(e)"] }],
    links: [MARRIAGE, HUB],
    terms: "i-129f i129f fiance k-1 visa processing time backlog pending waiting how many",
  },
  {
    slug: "n-400",
    form: "N-400",
    name: "Application for Naturalization",
    who: "A permanent resident files it to become a U.S. citizen, usually after three or five years.",
    lines: [
      { key: "civilian", label: "Every N-400 but military", inSentence: "civilian N-400s", titles: ["Application for Naturalization"], factsheet: "Application for Naturalization" },
      { key: "military", label: "Military", inSentence: "military N-400s", titles: ["Application for Naturalization (Military)"] },
    ],
    links: [
      { href: "/n400-by-field-office", label: "When yours is likely decided, at your field office" },
      N400_DAYS,
      { href: "/guides/new-n-400-form", label: "What the new N-400 asks, and what to gather" },
      { href: "/guides/n-400-good-moral-character", label: "Benefits, child support, taxes and arrests: what can hurt an N-400" },
      HUB,
    ],
    terms: "n-400 n400 naturalization citizenship processing time backlog pending waiting how many",
  },
  {
    slug: "i-821",
    form: "I-821",
    name: "Application for Temporary Protected Status",
    // https://www.uscis.gov/i-821
    who: "A national of a country designated for TPS, or a person without nationality who last lived there, files it to register for Temporary Protected Status or to re-register.",
    lines: [{ key: "all", label: "Every I-821", inSentence: "I-821s", titles: ["Application for Temporary Protected Status"] }],
    links: [{ href: "/tps", label: "Every TPS country, the day its TPS ends, and re-registration" }, LOOKUP, HUB],
    terms: "i-821 i821 tps temporary protected status re-register re-registration processing time backlog pending waiting how many",
  },
  {
    slug: "i-821d",
    form: "I-821D",
    name: "Consideration of Deferred Action for Childhood Arrivals",
    who: "Filed to request Deferred Action for Childhood Arrivals (DACA), or to renew it.",
    lines: [{ key: "all", label: "Every I-821D", inSentence: "I-821Ds", titles: ["Consideration of Deferred Action for Childhood Arrivals"] }],
    links: [{ href: "/daca", label: "When to file a DACA renewal, from the day yours ends" }, LOOKUP, HUB],
    terms: "i-821d i821d daca deferred action childhood arrivals renewal processing time backlog pending waiting how many",
  },
  {
    slug: "i-829",
    form: "I-829",
    name: "Petition by Investor to Remove Conditions on Permanent Resident Status",
    who: "An EB-5 investor files it to remove the conditions on the two-year green card the investment brought.",
    lines: [{ key: "all", label: "Every I-829", inSentence: "I-829s", titles: ["Petition by Investor to Remove Conditions on Permanent Resident Status"] }],
    links: [LOOKUP, N400_EARLY, HUB],
    terms: "i-829 i829 eb-5 eb5 investor remove conditions conditional green card processing time backlog pending waiting how many",
  },
  {
    slug: "i-526e",
    form: "I-526E",
    name: "Immigrant Petition by Regional Center Investor",
    who: "An investor files it for an EB-5 green card by investing through a regional center.",
    lines: [{ key: "all", label: "Every I-526E", inSentence: "I-526Es", titles: ["Immigrant Petition by Regional Center Investor"] }],
    links: [EB5_DATES, I829_NEXT, LOOKUP, HUB],
    terms: "i-526e i526e eb-5 eb5 regional center investor petition processing time backlog pending waiting how many",
  },
  {
    slug: "i-601a",
    form: "I-601A",
    name: "Application for Provisional Unlawful Presence Waiver",
    // INA 212(a)(9)(B)(v), 8 U.S.C. 1182. https://www.law.cornell.edu/uscode/text/8/1182
    // https://www.uscis.gov/family/family-of-us-citizens/provisional-unlawful-presence-waivers
    who: "An immigrant visa applicant files it inside the U.S., before leaving for the visa interview, to waive the unlawful presence bar. It takes extreme hardship to a spouse or parent who's a U.S. citizen or permanent resident.",
    lines: [{ key: "all", label: "Every I-601A", inSentence: "I-601As", titles: ["Application for Provisional Unlawful Presence Waiver"] }],
    links: [LOOKUP, HUB],
    terms: "i-601a i601a provisional waiver unlawful presence stateside waiver processing time backlog pending waiting how many",
  },
  {
    slug: "i-730",
    form: "I-730",
    name: "Refugee/Asylee Relative Petition",
    // 8 CFR 207.7(d) and 208.21(c). https://www.law.cornell.edu/cfr/text/8/207.7 https://www.law.cornell.edu/cfr/text/8/208.21
    who: "A refugee or asylee files it for a spouse or unmarried child under 21 to join them, within two years of arriving or being granted asylum. USCIS can extend that for humanitarian reasons.",
    lines: [{ key: "all", label: "Every I-730", inSentence: "I-730s", titles: ["Refugee/Asylee Relative Petition"] }],
    links: [LOOKUP, formLink("i-485", "The I-485, the green card application after a year"), REFUGEES, HUB],
    terms: "i-730 i730 refugee asylee relative petition follow to join spouse child processing time backlog pending waiting how many",
  },
  {
    slug: "i-914",
    form: "I-914",
    name: "Application for T Nonimmigrant Status",
    who: "A victim of human trafficking files it for T nonimmigrant status (the T visa).",
    lines: [{ key: "all", label: "Every I-914", inSentence: "I-914s", titles: ["Application for T Nonimmigrant Status"] }],
    links: [LOOKUP, ADJUST, HUB],
    terms: "i-914 i914 t visa t nonimmigrant trafficking victim processing time backlog pending waiting how many",
  },
  {
    slug: "i-918",
    form: "I-918",
    name: "Petition for U Nonimmigrant Status",
    who: "A victim of a qualifying crime files it for U nonimmigrant status (the U visa), for themselves and eligible family members.",
    lines: [{ key: "all", label: "Every I-918", inSentence: "I-918s", review: true, titles: ["Petition for U Nonimmigrant Status"] }],
    links: [LOOKUP, formLink("i-929", "The I-929, for a family member who never held U status"), ADJUST, HUB],
    terms: "i-918 i918 u visa u nonimmigrant crime victim processing time backlog pending waiting how many",
  },
  {
    slug: "n-565",
    form: "N-565",
    name: "Application for Replacement Naturalization/Citizenship Document",
    who: "Filed to replace a naturalization or citizenship certificate, or another citizenship document USCIS issued.",
    lines: [{ key: "all", label: "Every N-565", inSentence: "N-565s", titles: ["Application for Replacement Naturalization/Citizenship Document"] }],
    links: [LOOKUP, HUB],
    terms: "n-565 n565 replace naturalization certificate citizenship certificate lost processing time backlog pending waiting how many",
  },
  {
    slug: "n-336",
    form: "N-336",
    name: "Request for a Hearing on a Decision in Naturalization Proceedings",
    // 8 CFR 336.2(a), 33 days when mailed (103.8(b)). https://www.law.cornell.edu/cfr/text/8/336.2
    who: `Filed to ask for a hearing before a USCIS officer after USCIS denies a Form N-400. USCIS must get it ${HEARING_IN_TIME}`,
    lines: [
      {
        key: "all",
        label: "Every N-336",
        inSentence: "N-336s",
        titles: ["Req. for a Hearing on a Decision in Natz. Proceedings (Under Sect. 336 of the INA)"],
      },
    ],
    links: [{ href: "/uscis-processing-times/n-400", label: "How long the N-400 takes" }, LOOKUP, HUB],
    terms: "n-336 n336 naturalization hearing appeal denied citizenship n-400 denied processing time backlog pending waiting how many",
  },
  {
    slug: "n-648",
    form: "N-648",
    noTime: true,
    name: "Medical Certification for Disability Exceptions",
    who: "Filed with a Form N-400, or later, to ask for an exception to the English and civics tests because of a disability or impairment.",
    lines: [{ key: "all", label: "Every N-648", inSentence: "N-648s", titles: ["Medical Certification for Disability Exceptions"] }],
    links: [{ href: "/uscis-processing-times/n-400", label: "How long the N-400 takes" }, HUB],
    terms: "n-648 n648 medical certification disability exception citizenship test waiver english civics backlog pending waiting how many",
  },
  {
    slug: "n-600",
    form: "N-600",
    name: "Application for Certificate of Citizenship",
    who: "Filed for a Certificate of Citizenship by someone who became a citizen through a U.S. citizen parent, or by a parent or guardian for a child under 18.",
    lines: [{ key: "all", label: "Every N-600", inSentence: "N-600s", titles: ["Application for Certificate of Citizenship"] }],
    links: [DERIVED, LOOKUP, HUB],
    terms: "n-600 n600 certificate of citizenship citizen parent child proof processing time backlog pending waiting how many",
  },
  {
    slug: "i-102",
    form: "I-102",
    name: "Application for Replacement/Initial Nonimmigrant Arrival-Departure Document",
    who: "A nonimmigrant files it for a new or replacement arrival-departure record (Form I-94 or I-95).",
    lines: [
      { key: "all", label: "Every I-102", inSentence: "I-102s", titles: ["Application for Replacement/Initial Nonimmigrant Arrival-Departure Document"] },
    ],
    links: [LOOKUP, HUB],
    terms: "i-102 i102 i-94 i94 replace arrival departure record lost processing time backlog pending waiting how many",
  },
  {
    slug: "i-600",
    form: "I-600",
    name: "Petition to Classify Orphan as an Immediate Relative",
    who: "A U.S. citizen adopting from a country outside the Hague Adoption Convention files it for the child to immigrate as an immediate relative.",
    lines: [{ key: "all", label: "Every I-600", inSentence: "I-600s", titles: ["Petition to Classify Orphan as an Immediate Relative"] }],
    links: [LOOKUP, N600_PROOF, HUB],
    terms: "i-600 i600 adoption orphan petition non-hague processing time backlog pending waiting how many",
  },
  {
    slug: "i-800",
    form: "I-800",
    name: "Petition to Classify Convention Adoptee as an Immediate Relative",
    who: "A U.S. citizen adopting from a Hague Adoption Convention country files it, after an approved I-800A, for the child to immigrate as an immediate relative.",
    lines: [{ key: "all", label: "Every I-800", inSentence: "I-800s", titles: ["Petition to Classify Convention Adoptee as an Immediate Relative"] }],
    links: [LOOKUP, N600_PROOF, HUB],
    terms: "i-800 i800 adoption hague convention adoptee petition processing time backlog pending waiting how many",
  },
  {
    slug: "i-817",
    form: "I-817",
    name: "Application for Family Unity Benefits",
    who: "Filed to apply for Family Unity Program benefits for the first time, or to extend them.",
    lines: [{ key: "all", label: "Every I-817", inSentence: "I-817s", titles: ["Application for Family Unity Benefits"] }],
    links: [LOOKUP, HUB],
    terms: "i-817 i817 family unity program benefits processing time backlog pending waiting how many",
  },
  {
    slug: "i-929",
    form: "I-929",
    name: "Petition for Qualifying Family Member of a U-1 Nonimmigrant",
    who: "A U-1 nonimmigrant who has a green card, or a pending I-485, files it for a family member who never held U status.",
    lines: [{ key: "all", label: "Every I-929", inSentence: "I-929s", titles: ["Petition for Qualifying Family Member of a U-1 Nonimmigrant"] }],
    links: [LOOKUP, ADJUST, HUB],
    terms: "i-929 i929 u visa family member u-1 green card processing time backlog pending waiting how many",
  },
  {
    slug: "i-956",
    form: "I-956",
    name: "Application for Regional Center Designation",
    who: "An organization files it to be designated as an EB-5 regional center, or to change its designation.",
    lines: [{ key: "all", label: "Every I-956", inSentence: "I-956s", titles: ["Application for Regional Center Designation"] }],
    links: [formLink("i-526e", "The I-526E, filed by a regional center's investors"), HUB],
    terms: "i-956 i956 eb-5 eb5 regional center designation processing time backlog pending waiting how many",
  },
  {
    slug: "i-956f",
    form: "I-956F",
    name: "Application for Approval of an Investment in a Commercial Enterprise",
    who: "A regional center files it for approval of each EB-5 investment offering made through a new commercial enterprise.",
    lines: [{ key: "all", label: "Every I-956F", inSentence: "I-956Fs", titles: ["Application for Approval of Investment in a Commercial Enterprise"] }],
    links: [formLink("i-526e", "The I-526E, filed by a regional center's investors"), HUB],
    terms: "i-956f i956f eb-5 eb5 regional center project approval commercial enterprise processing time backlog pending waiting how many",
  },
  {
    slug: "g-325a",
    form: "G-325A",
    name: "Biographic Information (for Deferred Action)",
    // https://www.uscis.gov/g-325a
    who: "Filed to request deferred action in cases other than DACA, VAWA, A-3, G-5, T and U, for example for a special immigrant juvenile, a military family member or in a labor investigation.",
    lines: [{ key: "all", label: "Every G-325A", inSentence: "G-325As", titles: ["Biographic Information (for Deferred Action)"] }],
    links: [formLink("i-765", "The I-765, for a work permit"), HUB],
    terms: "g-325a g325a deferred action sij special immigrant juvenile military labor investigation processing time backlog pending waiting how many",
  },
  // The forms USCIS posts a time for, office by office, but gives no row of their own in its quarterly workbook
  // (read Dec 14 2026: its December 9, 2026 posting, and the FY2026 Q3 workbook).
  {
    slug: "i-129cw",
    form: "I-129CW",
    postedOnly: true,
    name: "Petition for a CNMI-Only Nonimmigrant Transitional Worker",
    who: "An employer files it for a worker who doesn't qualify for another work visa, to work for a time in the Northern Mariana Islands (CNMI) as a CW-1 worker.",
    lines: [],
    links: [LOOKUP, HUB],
    terms: "i-129cw i129cw cw-1 cw1 cnmi northern mariana islands saipan transitional worker processing time how long",
  },
  {
    slug: "i-212",
    form: "I-212",
    postedOnly: true,
    name: "Application for Permission to Reapply for Admission into the United States After Deportation or Removal",
    who: "Someone barred after a deportation or removal (INA section 212(a)(9)(A) or (C)) files it to ask for permission to reapply for admission, so they can return lawfully.",
    lines: [],
    links: [LOOKUP, formLink("i-601", "The I-601 waiver of inadmissibility"), HUB],
    terms: "i-212 i212 permission to reapply consent to reapply deportation removal waiver processing time how long",
  },
  {
    slug: "i-407",
    form: "I-407",
    postedOnly: true,
    name: "Record of Abandonment of Lawful Permanent Resident Status",
    who: "A permanent resident files it to give up that status voluntarily, and USCIS updates its records to show they no longer hold it.",
    lines: [],
    links: [{ href: searchRows("uscis-i407-offices"), label: "I-407s processed at USCIS's offices abroad, fiscal 2017 to 2020" }, LOOKUP, HUB],
    terms: "i-407 i407 abandon give up green card permanent resident status record of abandonment processing time how long",
  },
  {
    slug: "i-600a",
    form: "I-600A",
    postedOnly: true,
    alsoPosted: ["I-600A3"],
    name: "Application for Advance Processing of an Orphan Petition",
    who: "A U.S. citizen planning to adopt an orphan from a country outside the Hague Adoption Convention files it first, for USCIS to decide whether they're suitable and eligible to adopt.",
    lines: [],
    links: [{ href: "/uscis-processing-times/i-600", label: "The I-600 orphan petition that follows it" }, LOOKUP, HUB],
    terms: "i-600a i600a adoption orphan advance processing non-hague suitability supplement 3 extension processing time how long",
  },
  {
    slug: "i-601",
    form: "I-601",
    postedOnly: true,
    name: "Application for Waiver of Grounds of Inadmissibility",
    who: "Someone who is inadmissible files it to ask for a waiver of certain grounds, when seeking an immigrant visa, a green card or certain other statuses or benefits.",
    lines: [],
    links: [{ href: "/uscis-processing-times/i-601a", label: "The provisional waiver, filed before leaving for the visa interview" }, LOOKUP, HUB],
    terms: "i-601 i601 waiver of inadmissibility grounds of inadmissibility hardship waiver processing time how long",
  },
  {
    slug: "i-192",
    form: "I-192",
    postedOnly: true,
    noTime: true,
    noSample: true,
    name: "Application for Advance Permission to Enter as a Nonimmigrant",
    // https://www.uscis.gov/i-192
    who: "Someone who is inadmissible but already has the right documents, or who is applying or petitioning for T or U nonimmigrant status, files it to ask for permission to enter the United States temporarily.",
    lines: [],
    links: [{ href: "/uscis-processing-times/i-601", label: "The I-601, the waiver for a visa or green card applicant" }, LOOKUP, HUB],
    terms: "i-192 i192 advance permission to enter as a nonimmigrant inadmissibility waiver nonimmigrant waiver processing time backlog how many",
  },
  {
    slug: "i-612",
    form: "I-612",
    postedOnly: true,
    name: "Application for Waiver of the Foreign Residence Requirement (under Section 212(e) of the Immigration and Nationality Act, as Amended)",
    // 8 CFR 212.7(c)(5) and 22 CFR 41.63. https://www.law.cornell.edu/cfr/text/8/212.7 https://www.law.cornell.edu/cfr/text/22/41.63
    who: "A J-1 exchange visitor files it to waive the two-year home residence requirement, because of exceptional hardship to a U.S. citizen or permanent resident spouse or child, or fear of persecution. The other grounds start at the State Department.",
    lines: [],
    links: [LOOKUP, HUB],
    terms: "i-612 i612 j-1 j1 two-year home residence requirement 212(e) waiver exceptional hardship persecution processing time how long",
  },
  {
    slug: "i-765v",
    form: "I-765V",
    postedOnly: true,
    name: "Application for Employment Authorization for Abused Nonimmigrant Spouse",
    who: "The abused spouse of an A, E-3, G or H nonimmigrant, who came with or later joined that spouse in the U.S., files it for a work permit.",
    lines: [],
    links: [LOOKUP, formLink("i-765", "The I-765, the work permit on every other basis"), HUB],
    terms: "i-765v i765v abused spouse battered spouse work permit ead e-3 h-4 nonimmigrant processing time how long",
  },
  {
    slug: "i-800a",
    form: "I-800A",
    postedOnly: true,
    alsoPosted: ["I-800A3"],
    name: "Application for Determination of Suitability to Adopt a Child from a Convention Country",
    who: "A U.S. citizen who wants to adopt a child living in a Hague Adoption Convention country files it first, for USCIS to decide whether they're eligible and suitable to adopt.",
    lines: [],
    links: [{ href: "/uscis-processing-times/i-800", label: "The I-800 petition that follows it" }, LOOKUP, HUB],
    terms: "i-800a i800a adoption hague convention suitability supplement 3 extension processing time how long",
  },
  {
    slug: "n-600k",
    form: "N-600K",
    postedOnly: true,
    name: "Application for Citizenship and Issuance of Certificate Under Section 322",
    who: "Filed for a child who regularly lives outside the U.S., to apply for citizenship and a certificate based on a U.S. citizen parent (INA section 322).",
    lines: [],
    links: [LOOKUP, HUB],
    terms: "n-600k n600k citizenship child abroad section 322 certificate citizen parent processing time how long",
  },
];

/** A form with its own case status tracker lists it first, in place of the lookup link. */
export const FORM_PAGES: readonly FormPage[] = PAGES.map((p) => {
  const tracker = trackerHref(p.form);
  if (!tracker) return p;
  return { ...p, links: [{ href: tracker, label: `${p.form} case status, and what each status means` }, ...p.links.filter((l) => l !== LOOKUP)] };
});

/** Said beside every median that stops at a first review: the I-918's bona fide determination. */
export const REVIEW_IS_NO_DECISION = "That review, the bona fide determination, isn't the decision.";

/** Said under a chart of such a line: USCIS changed what its median counts in FY2022. */
export const REVIEW_SINCE = "Since FY2022 USCIS has counted this median to a first review, the bona fide determination. Earlier medians count to a decision.";

/** What half a line's cases were within its median, said after their name. */
export const halfSooner = (line: Pick<FormLine, "review">): string => (line.review ? "had a first review sooner" : "were decided sooner");

/**
 * The form page's first figure in words: "USCIS decided half its I-765s filed with a pending I-485 within 6.4 months
 * in FY2026 Q3, its median." Built from the line's own phrase, never its label.
 */
export function medianSentence(line: Pick<FormLine, "inSentence" | "review">, months: string, quarter: string): string {
  if (line.review) return `USCIS gave half its ${line.inSentence} a first review within ${months} in ${quarter}, its median. ${REVIEW_IS_NO_DECISION}`;
  return `USCIS decided half its ${line.inSentence} within ${months} in ${quarter}, its median.`;
}

export function formPage(slug: string): FormPage | null {
  return FORM_PAGES.find((p) => p.slug === slug) ?? null;
}

/** One of USCIS's quarterly rows for a form, as the page reads it. */
export interface FormQuarterRow {
  fy: number;
  quarter: number;
  quarterEnd: string;
  title: string;
  received: number | null;
  approved: number | null;
  denied: number | null;
  completed: number | null;
  pending: number | null;
  medianMonths: number | null;
}

export interface Slot {
  fy: number;
  quarter: number;
  /** No workbook for this quarter is held. */
  gap: boolean;
}

const indexOf = (fy: number, quarter: number) => fy * 4 + (quarter - 1);

/** Every quarter from the first held to the last, in order, with the ones not held marked as gaps. */
export function quarterSlots(rows: readonly { fy: number; quarter: number }[]): Slot[] {
  if (rows.length === 0) return [];
  const held = new Set(rows.map((r) => indexOf(r.fy, r.quarter)));
  const lo = Math.min(...held);
  const hi = Math.max(...held);
  const out: Slot[] = [];
  for (let i = lo; i <= hi; i++) out.push({ fy: Math.floor(i / 4), quarter: (i % 4) + 1, gap: !held.has(i) });
  return out;
}

export interface LinePoint {
  slot: Slot;
  row: FormQuarterRow | null;
}

/**
 * One line over the quarters it existed: from the first quarter USCIS printed
 * any of its titles to the last. A quarter in that span without the row is a
 * gap when no workbook is held for it, and a missing row (null) when the
 * workbook is held but lacks the row.
 */
export function lineSeries(rows: readonly FormQuarterRow[], line: FormLine, slots: readonly Slot[]): LinePoint[] {
  const titles = new Set(line.titles);
  const mine = rows.filter((r) => titles.has(r.title));
  if (mine.length === 0) return [];
  const at = new Map(mine.map((r) => [indexOf(r.fy, r.quarter), r]));
  const lo = Math.min(...at.keys());
  const hi = Math.max(...at.keys());
  return slots
    .filter((s) => indexOf(s.fy, s.quarter) >= lo && indexOf(s.fy, s.quarter) <= hi)
    .map((s) => ({ slot: s, row: at.get(indexOf(s.fy, s.quarter)) ?? null }));
}

export interface FormTotal {
  slot: Slot;
  received: number | null;
  approved: number | null;
  denied: number | null;
  completed: number | null;
  pending: number | null;
}

/**
 * Every row of the form summed per quarter: the form's whole workload. A count
 * USCIS withheld on any row leaves that quarter's sum unknown (null), never a
 * sum that silently left a row out.
 */
export function formTotals(rows: readonly FormQuarterRow[], slots: readonly Slot[]): FormTotal[] {
  const byQuarter = new Map<number, FormQuarterRow[]>();
  for (const r of rows) {
    const k = indexOf(r.fy, r.quarter);
    byQuarter.set(k, [...(byQuarter.get(k) ?? []), r]);
  }
  const sum = (list: FormQuarterRow[], key: "received" | "approved" | "denied" | "completed" | "pending") =>
    list.some((r) => r[key] === null) ? null : list.reduce((n, r) => n + (r[key] ?? 0), 0);
  return slots.map((slot) => {
    const list = slot.gap ? [] : byQuarter.get(indexOf(slot.fy, slot.quarter)) ?? [];
    if (list.length === 0) return { slot, received: null, approved: null, denied: null, completed: null, pending: null };
    return {
      slot,
      received: sum(list, "received"),
      approved: sum(list, "approved"),
      denied: sum(list, "denied"),
      completed: sum(list, "completed"),
      pending: sum(list, "pending"),
    };
  });
}

/** The share of decided cases approved, or null without both counts or with none decided. */
export function approvedShare(t: { approved: number | null; denied: number | null }): number | null {
  if (t.approved === null || t.denied === null) return null;
  return approvedShareOfDecisions(t.approved, t.denied);
}

/** "FY2026 Q3" for a column's short label. */
export function slotShort(s: { fy: number; quarter: number }): string {
  return `FY${String(s.fy).slice(2)} Q${s.quarter}`;
}

/** A quarter another figure is compared with, named by its own months: "FY26 Q3, Apr to Jun 2026". */
export function slotNamed(s: { fy: number; quarter: number }): string {
  return `${slotShort(s)}, ${quarterMonths(s.fy, s.quarter)}`;
}
