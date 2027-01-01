/**
 * The green card tab's per-step estimates for the I-485 and the work permit: three kinds of figure, each named, read
 * against the case's own dates in the browser.
 *
 * - The agency: USCIS's posted processing time, within which it decided 8 cases in 10.
 * - Our count: the share approved so far of the online cases USCIS received in the case's own month, from the receipt
 *   numbers we check on USCIS's Case Status page, with its 95% margin.
 * - People's reports: how long the cases people reported took, the median and the middle half.
 *
 * The figures come from /api/step-estimates (src/lib/caseStepFigures.ts builds them from the readers the public pages
 * use), which takes no case data: the case's dates never leave the page. Pure, so the tests read it directly.
 */

import type { CaseMonth } from "@/lib/uscisMonthPace";
import { addDays, format, parseISO } from "date-fns";

import { boundEnd, boundStart, monthWords } from "@convex/lib/months";
import type { ExpectedWindow } from "@convex/lib/expectedStage";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { takesVisaNumber } from "@convex/lib/road/visaFinalAction";
import { daysBetween } from "@convex/lib/time";
import { otherCaseForm } from "@convex/lib/perm/greenCard";
import { otherClassesOf } from "@convex/lib/otherForm";
import { casePremium, i140PremiumClock, i140PremiumCounts, petitionFormOf, premiumUsualDays, requestNoticeOf, rfeFormOf, type CasePremium, type PremiumCountedFrom, type RfeEntryForm } from "@convex/lib/perm";
import { kindNote, petitionKindOf } from "@convex/lib/petitionKind";
import { i485PostedKey, i485PostedRow, petitionPostedKey, petitionPostedRow, postedAtOffice, type I485PostedRow } from "@/lib/caseInquiry";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatWholeShare } from "@/lib/format";
import { I485_KINDS_LINE, mixesKinds } from "@/lib/i485Kinds";
import type { JobOrderTiming } from "@/lib/jobOrderTiming";
import { FILED_WITH_WORDS, filedWithOf, type FiledWith } from "@/lib/i485FiledWith";
import { outlookView, type FormOutlook } from "@/lib/monthAhead";
import { estimateN400Line, yearSpeed } from "@/lib/n400Line";
import { countryMonths, officeQuarters, type N400Counts } from "@/lib/n400Offices";
import { halfRange, nearlyAllDecided, savedCaseWords } from "@/lib/n400Words";
import { readerToday } from "@/lib/readerToday";
import { typicalWords, waitSentences, type WaitFigure } from "@/lib/stepTimes";
import { averageWords, shareBeyond, windowText, withinWords, type ReportedBins } from "@/lib/reportedSummary";
import { SOURCE_VIEWS } from "@/lib/sourceView";
import type { SourceKind } from "@/lib/sourceKind";
import { isoDayOrNull } from "@convex/lib/dateValidation";
import { plainCountWords } from "@convex/lib/format";

/**
 * The steps an estimate dates: the I-485 and its work permit, a family road's I-130 and an employment road's petition
 * (the I-140, or an investor's I-526), each by USCIS's posted time for the case's own category (`petitions` below), a
 * TPS road's two pending steps, its I-821 and its work permit (I-765), whose posted times differ by country (`tps`
 * below), a DACA road's two, its I-821D and its work permit (`daca` below), a naturalization road's N-400, by the
 * case's field office (`n400` below), an O-1 road's I-129 (`o1` below), an OPT road's I-765 (`opt` below), and an
 * I-751 road's petition (`i751` below) and a case on any other form (`other` below).
 */
export type EstimateStep = "i485" | "ead" | "ap" | "i130" | "i821" | "tpsEad" | "i140" | "i821d" | "dacaEad" | "n400" | "o1" | "opt" | "i751" | "h4" | "h4Stay" | "k1" | "other";

/** The steps whose measured figure says what's ahead for the filing month. */
export type AheadStep = "i485" | "ead";

export interface OfficialTime {
  /** USCIS's posted months, the shortest and the longest across the offices it posts the step under. */
  min: number;
  max: number;
  postedOn: string;
  /** Where USCIS posts it: "field offices", or one office's name. */
  where: string;
}

export interface SampleMonthFigure {
  /** "2026-08": the month USCIS received the cases. */
  month: string;
  counted: number;
  share: number;
  low: number;
  high: number;
  /** Still waiting, or on an evidence request; absent on an answer kept from before it was sent. */
  open?: number;
}

export interface ReportedStep {
  median: number | null;
  p25: number | null;
  p75: number | null;
  n: number;
  windowDays: number | null;
  /** The same people's average, and the days nine in ten were done within; absent before Dec 21 2026. */
  mean?: number | null;
  p90?: number | null;
  /** The same people's days in buckets, for a bar chart; absent before Dec 21 2026. */
  bins?: ReportedBins | null;
  /** How many of them had it within each number of months: [months, people]; absent before Dec 22 2026. */
  within?: readonly (readonly [number, number])[] | null;
  /** Who isn't in the figure (StepFigure.open and openLonger); absent under 5. */
  open?: number | null;
  openLonger?: number | null;
}

export interface StepFigureSet {
  official: OfficialTime | null;
  /** `filedWith` is set when the months are one kind of I-485's (figuresForCase). */
  measured: { asOf: string; months: SampleMonthFigure[]; filedWith?: FiledWith } | null;
  community: ReportedStep | null;
  /**
   * People's reports of a step that no posted time or our own count dates from them (an N-400, an I-751, a K-1's petition):
   * shown beside the step, never read for a window.
   */
  reports?: ReportedStep | null;
}

/** One field office's own reported figures (src/lib/db/reportedSummary.ts getOfficeSummary), sent when the page asks
 *  for the office its case is at. */
export interface OfficeStepFigures {
  code: string;
  name: string;
  /** "I-485 filed to green card" at this office. */
  i485: ReportedStep | null;
  /** "Interview to green card" at this office. */
  interview: ReportedStep | null;
  /** "Move to a field office to green card" at this office (absent from payloads made before it). */
  transfer?: ReportedStep | null;
}

/**
 * USCIS's posted times for a TPS road, by country (its two-letter code): the I-821, a first application where USCIS
 * posts one and its re-registration otherwise; and the work permit (I-765) where USCIS posts TPS's own category for the
 * country, with "other" for USCIS's "All other applications for employment authorization", where every other TPS work
 * permit falls. Every country's comes, so no case's country leaves the page.
 */
export interface TpsStepFigures {
  i821: Record<string, OfficialTime>;
  ead: Record<string, OfficialTime>;
}

/**
 * USCIS's posted times for a DACA road: the I-821D by its kind (a first request, or a renewal), and the work permit
 * filed with it (I-765 category (c)(33)). Each is null where USCIS prints a note and no time
 * (src/lib/caseStepFigures.ts dacaPostedTimes).
 */
export interface DacaStepFigures {
  i821d: { initial: OfficialTime | null; renewal: OfficialTime | null };
  ead: OfficialTime | null;
}

/**
 * People's reported I-140s (scripts/lib_reported_summary.py), in the four lanes that differ most: premium or regular,
 * a national interest waiver or a PERM-based EB-2 or EB-3. EB-1 petitions have no lane: on Dec 14 2026 no EB-1 kind
 * held 20 regular petitions decided in a year (EB-1A 2, EB-1B 4, EB-1C none), so a regular one is dated by USCIS's
 * posted time for its kind.
 */
export interface I140Lanes {
  premium: ReportedStep | null;
  regular: ReportedStep | null;
  premiumNiw: ReportedStep | null;
  regularNiw: ReportedStep | null;
}

/** One fiscal quarter of USCIS's N-400 office file at one office, civilian and military together; null where withheld. */
export interface N400QuarterCounts {
  fy: number;
  quarter: number;
  received: number | null;
  approved: number | null;
  denied: number | null;
  pending: number | null;
}

export interface StepFiguresPayload {
  steps: Record<EstimateStep, StepFigureSet>;
  /** Each step's form this month so far at USCIS; absent when it couldn't be read. */
  thisMonth?: Partial<Record<EstimateStep, CaseMonth | null>>;
  /** The I-140's reported lanes; the case's own lane is chosen by bestWindow. */
  i140?: I140Lanes | null;
  /** The usual business days to a premium I-140's approval, first and last (premiumSpeed.ts); null before the count's first run. */
  premiumI140?: [number, number] | null;
  /** How long an H-2A job order waits until its application can be filed. */
  jobOrder?: JobOrderTiming | null;
  /** People's reported days from answering an I-140's request for evidence to its approval (the "rfe-decision" side figure). */
  rfeDecision?: ReportedStep | null;
  /** The I-485's own, "i485-rfe-decision": an answered I-485 request is never dated by the I-140's. */
  i485RfeDecision?: ReportedStep | null;
  /** People's reported days from the I-485's approval to the card in the mail (the "gc-card" step). */
  cardMail?: ReportedStep | null;
  /** USCIS's posted times for a work visa's petition (the I-129, a CW-1's I-129CW), by the visa: an H-1B's kinds as their shortest and longest. */
  petitionVisas?: Partial<Record<"h1b" | "h2a" | "h2b" | "cw1", OfficialTime>>;
  /**
   * People's reported days from the I-485's filing to the biometrics appointment (the "i485-bio" step), with the day
   * the figures were counted. USCIS posts no time for the step and publishes no queue, so this is its only estimate.
   * Null when too few people reported it.
   */
  biometrics?: (ReportedStep & { asOf: string }) | null;
  /** People's reported days from an H-1B petition's filing to its approval, with premium processing and without. */
  h1b?: { premium: ReportedStep | null; regular: ReportedStep | null } | null;
  /** A TPS road's posted times, by country; null when USCIS's posting couldn't be read or isn't current. */
  tps?: TpsStepFigures | null;
  /** A DACA road's posted times; null when USCIS's posting couldn't be read or isn't current. */
  daca?: DacaStepFigures | null;
  /**
   * USCIS's posted N-400 time at the field office the page asked for (the case's i485FieldOffice, the one field both
   * roads keep it in); null with no office asked, none posted there, or a posting that isn't current.
   */
  n400?: { office: string; time: OfficialTime } | null;
  /**
   * What the public office page's sum needs (src/lib/n400Line.ts), for the case's own field office alone: the filing
   * day stays in the page, where the sum runs. Sent for a naturalization road with a known office; null when the
   * counts can't be read.
   */
  n400Line?: { office: string; name: string; counts: N400Counts } | null;
  /**
   * Where the filing months of a step's form stand months from now (estimateMonthsAhead); the case's month is picked in
   * the page. Only the two forms the card draws a measured figure for.
   */
  ahead?: Partial<Record<AheadStep, FormOutlook | null>>;
  /** The I-485's sample figures and months ahead again for each petition it can be filed with (figuresForCase). */
  i485ByKind?: Partial<Record<FiledWith, { measured: StepFigureSet["measured"]; ahead: FormOutlook | null }>>;
  /** USCIS's posted time for O petitions on Form I-129 (src/lib/o1Posted.ts O_POSTED); null when it can't be read. */
  o1?: OfficialTime | null;
  /** USCIS's posted time for an F-1 student's work permit, I-765 category (c)(3); null when it can't be read. */
  opt?: OfficialTime | null;
  /** USCIS's posted time for the I-751, removing the conditions on a green card; null when it can't be read. */
  i751?: OfficialTime | null;
  /** USCIS's posted times for an H-4 spouse's work permit, filed with the H-4 extension or on its own. */
  h4?: OfficialTime | null;
  /** USCIS's posted times for an I-539 to H-4 status, extending it or changing to it. */
  h4Stay?: OfficialTime | null;
  /** USCIS's posted time for a K-1's I-129F. */
  k1?: OfficialTime | null;
  /** USCIS's posted time for the other form a case is on; sent only when the page asked for one. */
  other?: OfficialTime | null;
  /**
   * USCIS's posted times for the petitions, every category's, by `${form}|${category}` (src/lib/caseInquiry.ts
   * petitionPostedKey): the I-130 by family category, the I-140 by preference category, the I-526 and the I-526E. The
   * case's own row is picked in the page (petitionPostedRow), so no category leaves it. Null when the posting can't be
   * read or isn't current.
   */
  petitions?: Record<string, OfficialTime> | null;
  /**
   * USCIS's posted I-485 times, by its category, and by category and office (src/lib/caseInquiry.ts i485PostedKey):
   * every category across the offices it's posted under, the employment-based one at the field offices and at the
   * service centers, and the family-based one at the field office the page asked for. The case's own row is picked in
   * the page (i485PostedRow). Null when the posting can't be read or isn't current.
   */
  i485Posted?: Record<string, OfficialTime> | null;
  /**
   * USCIS's quarterly N-400 counts at the field office the page asked for (src/lib/officeFormCounts.ts officeFormHere): its newest
   * quarter and the one right before. Sent for a naturalization road only; null with no office asked, or one the
   * newest file doesn't list.
   */
  n400Quarter?: { office: string; name: string; now: N400QuarterCounts; before: N400QuarterCounts | null } | null;
  /** USCIS's median months for the DACA requests (I-821D) it completed in its newest quarter; sent for a DACA road only. */
  dacaQuarter?: { fy: number; quarter: number; medianMonths: number } | null;
  /** The same for DACA's work permits (I-765); sent for a DACA road only. */
  dacaEadQuarter?: { fy: number; quarter: number; medianMonths: number } | null;
  /**
   * USCIS's median months for the I-130s it completed in its newest quarter, which it prints on two lines: a citizen's
   * immediate relatives, and every other relative. Sent for a family road only.
   */
  i130Quarter?: { fy: number; quarter: number; immediate: number | null; other: number | null } | null;
  /** The case's own field office, when the page named one and it holds figures. */
  office?: OfficeStepFigures | null;
  /** The sources that couldn't be read just now. */
  unreadable: ("posted" | "sample" | "reported")[];
}

/** Each kind's name, as the site's sources switch says it (src/lib/sourceView.ts). */
export const KIND_LABELS = Object.fromEntries(
  SOURCE_VIEWS.flatMap((v) => (v.kind ? [[v.kind, v.label]] : [])),
) as Record<SourceKind, string>;

/** The case's dates these read. */
export interface EstimateCaseDates {
  i485FilingDate?: string | null;
  i485ReceiptDate?: string | null;
  i485ApprovalDate?: string | null;
  i485DenialDate?: string | null;
  eadFilingDate?: string | null;
  eadApprovalDate?: string | null;
  eadDenialDate?: string | null;
  apDenialDate?: string | null;
  apFilingDate?: string | null;
  apApprovalDate?: string | null;
  cardProducedDate?: string | null;
  cardReceivedDate?: string | null;
  i485BiometricsDate?: string | null;
  i485InterviewDate?: string | null;
  i485TransferDate?: string | null;
  /**
   * Whether the priority date is current on the newest Final Action chart, once a caller read it
   * (src/lib/visaAvailability.ts). Null is a caller that asked and wasn't told (a shared case's page): not read yet.
   */
  visaCurrent?: boolean | null;
  /** The bulletin was asked for this case and isn't read, still out or failed (useVisaCurrent). */
  visaUnread?: boolean;
  i140FilingDate?: string | null;
  i140ReceiptDate?: string | null;
  i140ApprovalDate?: string | null;
  i140DenialDate?: string | null;
  i140PremiumProcessing?: boolean | null;
  /** Premium asked for after filing: the day USCIS received the I-907, which starts the premium clock. */
  i140I907ReceivedDate?: string | null;
  /** "EB-2-NIW" picks the waiver's lanes and its 45-day premium clock. */
  i140Category?: string | null;
  /** Which kind of petition an EB-4 or H-1B case is, and what says it's an H-1B (convex/lib/petitionKind.ts). */
  petitionKind?: string | null;
  caseType?: string | null;
  // A work visa's petition (VISA_PETITION_DATES): its filing, its decision and an approval taken back.
  h1bFilingDate?: string | null;
  h1bApprovalDate?: string | null;
  h1bDenialDate?: string | null;
  h2PetitionFilingDate?: string | null;
  h2PetitionApprovalDate?: string | null;
  h2PetitionDenialDate?: string | null;
  petitionRevokedDate?: string | null;
  /** The subclass ("EB-1C"): the multinational manager's premium clock is 45 business days too. */
  ebCategory?: string | null;
  // A family road's I-130, and the category its posted time is read for (convex/lib/perm/greenCard.ts FAMILY_CATEGORIES).
  i130FilingDate?: string | null;
  i130ReceiptDate?: string | null;
  i130ApprovalDate?: string | null;
  i130DenialDate?: string | null;
  familyCategory?: string | null;
  caseBasis?: string | null;
  /** What USCIS's record says of each receipt: an investor's petition is told apart by the form it's filed under. */
  receiptChecks?: unknown;
  /**
   * Requests for evidence (the case's rfeEntries): one received after a step's filing switches its estimate. An entry
   * names its form; one that names none was entered in the I-140's tab and is the I-140's.
   */
  rfeEntries?: readonly { form?: string | null; notice?: string | null; receivedDate?: string | null; responseSubmittedDate?: string | null }[] | null;
  // A TPS road's I-821 and its country (convex/lib/tps.ts); its work permit uses the ead fields above.
  i821FilingDate?: string | null;
  i821ApprovalDate?: string | null;
  i821DenialDate?: string | null;
  tpsCountry?: string | null;
  // A DACA road's I-821D and its kind (convex/lib/daca.ts); its work permit uses the ead fields above.
  i821dFilingDate?: string | null;
  i821dApprovalDate?: string | null;
  i821dDenialDate?: string | null;
  dacaRequestType?: string | null;
  // A naturalization road's N-400 (convex/lib/naturalization.ts) and the field office its posted time is read for.
  n400FilingDate?: string | null;
  n400ApprovalDate?: string | null;
  n400DenialDate?: string | null;
  n400OathDate?: string | null;
  n400InterviewDate?: string | null;
  i485FieldOffice?: string | null;
  // An O-1 road's I-129 (convex/lib/o1Road.ts): its filing, premium processing, a request for evidence and the decision.
  o1FilingDate?: string | null;
  o1Premium?: string | null;
  o1RfeIssuedDate?: string | null;
  o1RfeResponseDate?: string | null;
  o1ApprovalDate?: string | null;
  o1DenialDate?: string | null;
  o1ValidUntilDate?: string | null;
  o1VisaIssuedDate?: string | null;
  // The day an O-1's or an OPT work permit's premium processing started (convex/lib/premiumForms.ts).
  premiumStartDate?: string | null;
  // An OPT road's I-765 (convex/lib/optRoad.ts): its filing and decision, and the card that can't come without one.
  optFilingDate?: string | null;
  optApprovalDate?: string | null;
  optDenialDate?: string | null;
  optCardReceivedDate?: string | null;
  optStartDate?: string | null;
  // A case on any other form (convex/lib/otherForm.ts): the form, its filing and its decision.
  otherForm?: string | null;
  otherClass?: string | null;
  otherFilingDate?: string | null;
  otherApprovalDate?: string | null;
  otherDenialDate?: string | null;
  // An I-751 road's petition (convex/lib/i751Road.ts): its filing and decision.
  i751FilingDate?: string | null;
  i751ApprovalDate?: string | null;
  i751DenialDate?: string | null;
  // An H-4 road's I-765 (convex/lib/h4Road.ts): its filing and decision, and the card that can't come without one.
  h4FilingDate?: string | null;
  h4ApprovalDate?: string | null;
  h4DenialDate?: string | null;
  h4CardReceivedDate?: string | null;
  h4CardEndDate?: string | null;
  // An H-4 status case's I-539 (convex/lib/h4Status.ts).
  i539FilingDate?: string | null;
  i539ApprovalDate?: string | null;
  i539DenialDate?: string | null;
  // A K-1 road's I-129F (convex/lib/k1Road.ts): its filing and decision, and what can't come without one.
  k1FilingDate?: string | null;
  k1ApprovalDate?: string | null;
  k1DenialDate?: string | null;
  k1NvcReceivedDate?: string | null;
  k1InterviewDate?: string | null;
  k1VisaIssuedDate?: string | null;
  k1EntryDate?: string | null;
}

export interface StepEstimate {
  kind: SourceKind;
  label: string;
  value: string;
  note: string;
}

const DAYS_PER_MONTH = 30.44;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const day = (d: string | null | undefined): string | null => (d && ISO.test(d) ? d : null);
const plusDays = (iso: string, n: number) => format(addDays(parseISO(iso), Math.round(n)), "yyyy-MM-dd");
const shown = (iso: string) => format(parseISO(iso), "MMM d, yyyy");

/** The I-485s a case's posted time covers, in a sentence, by USCIS's category code. */
const I485_POSTED_GROUP: Record<I485PostedRow["category"], string> = {
  "131A": "employment-based I-485s",
  "131A-FAM": "family-based I-485s",
  "131B": "I-485s based on asylum",
};

/** What USCIS's posted time for a step covers, in a sentence: a case's I-485 by the case's own basis. */
export const postedGroup = (step: EstimateStep, c: EstimateCaseDates): string => {
  const kind = step === "i140" ? petitionKindOf(c) : null;
  if (kind) return kind.posted;
  const row = step === "i485" ? i485PostedRow(c as Record<string, unknown>) : null;
  return row ? I485_POSTED_GROUP[row.category] : wordsOf(step, c).posted;
};

/** "at the field offices", "at Service Center Operations (SCOPS)", "at the National Benefits Center". */
const atPlace = (where: string): string =>
  `at ${where === "field offices" ? "the field offices" : /^(field offices and )?Service Center Operations/.test(where) ? where.replace(/^field offices/, "the field offices") : `the ${where}`}`;

/** Our sample's work permit applications: USCIS's status page doesn't show the category. */
const WORK_PERMITS_SAMPLED = withIoeNumbers("work permit applications (I-765, every category)");

/** What each step is called in a sentence, by kind. */
const WORDS: Record<Exclude<EstimateStep, "other">, { posted: string; sample: string; reported: string; done: string }> = {
  i485: {
    posted: "employment-based I-485s",
    sample: withIoeNumbers("I-485s"),
    reported: "from filing to approval",
    done: "approved",
  },
  ead: {
    posted: "a work permit based on a pending I-485 (category (c)(9))",
    sample: WORK_PERMITS_SAMPLED,
    reported: "from the I-485's filing to the work permit",
    done: "in hand",
  },
  ap: {
    posted: "a travel document (advance parole) on Form I-131",
    sample: `${withIoeNumbers("I-131s")}, every kind,`,
    reported: "from the I-485's filing to the travel document",
    done: "in hand",
  },
  i130: {
    posted: "I-130 petitions in your category",
    sample: withIoeNumbers("I-130s"),
    reported: "from filing to approval",
    done: "approved",
  },
  i821: {
    posted: "TPS applications (I-821) from the country",
    sample: withIoeNumbers("I-821s"),
    reported: "from filing to decision",
    done: "decided",
  },
  i140: {
    posted: "I-140 petitions in your category",
    sample: withIoeNumbers("I-140s"),
    reported: "from filing to decision",
    done: "decided",
  },
  tpsEad: {
    posted: "a work permit based on TPS",
    sample: WORK_PERMITS_SAMPLED,
    reported: "from filing to the work permit",
    done: "in hand",
  },
  i821d: {
    posted: "DACA requests (I-821D) of your kind",
    sample: withIoeNumbers("I-821Ds"),
    reported: "from filing to decision",
    done: "decided",
  },
  dacaEad: {
    posted: "a work permit filed with an I-821D (category (c)(33))",
    sample: WORK_PERMITS_SAMPLED,
    reported: "from filing to the work permit",
    done: "in hand",
  },
  n400: {
    posted: "N-400s",
    sample: withIoeNumbers("N-400s"),
    reported: "from filing to decision",
    done: "decided",
  },
  o1: {
    posted: "O petitions on Form I-129",
    sample: withIoeNumbers("I-129s"),
    reported: "from filing to decision",
    done: "decided",
  },
  opt: {
    posted: "a work permit for an F-1 student (category (c)(3))",
    sample: WORK_PERMITS_SAMPLED,
    reported: "from filing to decision",
    done: "decided",
  },
  k1: {
    posted: "I-129F fiancé(e) petitions",
    sample: withIoeNumbers("I-129Fs"),
    reported: "from filing to decision",
    done: "decided",
  },
  h4Stay: {
    posted: "an I-539 to extend or change to H-4 status",
    sample: `${withIoeNumbers("I-539s")}, every status,`,
    reported: "from filing to decision",
    done: "decided",
  },
  h4: {
    posted: "a work permit for an H-4 spouse (category (c)(26))",
    sample: WORK_PERMITS_SAMPLED,
    reported: "from filing to decision",
    done: "decided",
  },
  i751: {
    posted: "I-751s, removing the conditions on a green card",
    sample: withIoeNumbers("I-751s"),
    reported: "from filing to decision",
    done: "decided",
  },
};

/** A step's words; another form's name it by its number. */
function wordsOf(step: EstimateStep, c: EstimateCaseDates): (typeof WORDS)["i485"] {
  if (step !== "other") return WORDS[step];
  const form = otherCaseForm(c);
  return { posted: `${form}s`, sample: withIoeNumbers(`${form}s`), reported: "from filing to approval", done: "approved" };
}

/**
 * The step's own dates: when it was filed (the sample's month and the posted clock start there), when the people's
 * median starts (the I-485's filing for both steps, the way people report them), and whether it's decided, which drops
 * the case's own reading.
 */
function caseClock(step: EstimateStep, c: EstimateCaseDates) {
  // A TPS road's steps count from their own filing; nobody's reports date them.
  if (step === "i821") return { filed: day(c.i821FilingDate), reportedFrom: null, decided: Boolean(c.i821ApprovalDate || c.i821DenialDate) };
  if (step === "tpsEad") return { filed: day(c.eadFilingDate), reportedFrom: null, decided: Boolean(c.eadApprovalDate || c.eadDenialDate) };
  // So do a DACA road's.
  if (step === "i821d") return { filed: day(c.i821dFilingDate), reportedFrom: null, decided: Boolean(c.i821dApprovalDate || c.i821dDenialDate) };
  if (step === "dacaEad") return { filed: day(c.eadFilingDate), reportedFrom: null, decided: Boolean(c.eadApprovalDate || c.eadDenialDate) };
  // And a naturalization road's N-400: the oath can't come without its approval.
  if (step === "n400") return { filed: day(c.n400FilingDate), reportedFrom: null, decided: Boolean(c.n400ApprovalDate || c.n400DenialDate || c.n400OathDate) };
  // And an O-1 road's I-129: the period on the approval notice, or a stamped visa, can't come without its approval.
  if (step === "o1") {
    return { filed: day(c.o1FilingDate), reportedFrom: null, decided: Boolean(c.o1ApprovalDate || c.o1DenialDate || c.o1ValidUntilDate || c.o1VisaIssuedDate) };
  }
  // And an OPT road's I-765: the card can't come without its approval.
  if (step === "opt") {
    return { filed: day(c.optFilingDate), reportedFrom: null, decided: Boolean(c.optApprovalDate || c.optDenialDate || c.optCardReceivedDate || c.optStartDate) };
  }
  // And an H-4 road's.
  if (step === "h4") {
    return { filed: day(c.h4FilingDate), reportedFrom: null, decided: Boolean(c.h4ApprovalDate || c.h4DenialDate || c.h4CardReceivedDate || c.h4CardEndDate) };
  }
  if (step === "h4Stay") return { filed: day(c.i539FilingDate), reportedFrom: null, decided: Boolean(c.i539ApprovalDate || c.i539DenialDate) };
  // And a K-1 road's I-129F: the visa and everything after it can't come without its approval.
  if (step === "k1") {
    return {
      filed: day(c.k1FilingDate),
      reportedFrom: null,
      decided: Boolean(c.k1ApprovalDate || c.k1DenialDate || c.k1NvcReceivedDate || c.k1InterviewDate || c.k1VisaIssuedDate || c.k1EntryDate),
    };
  }
  // Another form's: reports date it from its own filing.
  if (step === "other") {
    const filed = day(c.otherFilingDate);
    return { filed, reportedFrom: filed, decided: Boolean(c.otherApprovalDate || c.otherDenialDate) };
  }
  // And an I-751 road's petition.
  if (step === "i751") return { filed: day(c.i751FilingDate), reportedFrom: null, decided: Boolean(c.i751ApprovalDate || c.i751DenialDate) };
  if (step === "i140") {
    const filed = day(c.i140FilingDate) ?? day(c.i140ReceiptDate);
    return { filed, reportedFrom: filed, decided: Boolean(c.i140ApprovalDate || c.i140DenialDate) };
  }
  // A family road's I-130, counted from its own filing, the way people report it.
  if (step === "i130") {
    const filed = day(c.i130FilingDate) ?? day(c.i130ReceiptDate);
    return { filed, reportedFrom: filed, decided: Boolean(c.i130ApprovalDate || c.i130DenialDate) };
  }
  const i485Filed = day(c.i485FilingDate) ?? day(c.i485ReceiptDate);
  if (step === "i485") {
    const decided = Boolean(c.i485ApprovalDate || c.i485DenialDate || c.cardProducedDate || c.cardReceivedDate);
    return { filed: i485Filed, reportedFrom: i485Filed, decided };
  }
  // The travel document counts from its own filing; people report it from the I-485's, as they do the work permit.
  if (step === "ap") return { filed: day(c.apFilingDate), reportedFrom: i485Filed, decided: Boolean(c.apApprovalDate || c.apDenialDate) };
  return { filed: day(c.eadFilingDate), reportedFrom: i485Filed, decided: Boolean(c.eadApprovalDate || c.eadDenialDate) };
}

const UNAVAILABLE = (kind: SourceKind, what: string): StepEstimate => ({
  kind,
  label: KIND_LABELS[kind],
  value: "Not available",
  note: `${what} can't be read just now.`,
});

/**
 * USCIS's posted time counted from the case's own filing: the days the step's decision likely falls between, while
 * it's filed and not decided (null otherwise, or with no posted time). One rule for the green card tab's figure and the
 * road's line under the step (src/lib/caseRoadView.ts).
 */
export function officialWindow(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates): { from: string; to: string } | null {
  const o = officialTimeFor(step, figures, c);
  const { filed, decided } = caseClock(step, c);
  if (!o || !filed || decided) return null;
  return { from: plusDays(filed, o.min * DAYS_PER_MONTH), to: plusDays(filed, o.max * DAYS_PER_MONTH) };
}

/**
 * Whether a step is under way: filed (by a day the case holds) and not decided. A road's posted times are fetched only
 * while one of its dated steps is.
 */
export function estimatePending(step: EstimateStep, c: EstimateCaseDates): boolean {
  const { filed, decided } = caseClock(step, c);
  return !!filed && !decided;
}

/**
 * USCIS's posted time for the kind of petition a case holds (convex/lib/petitionKind.ts): an EB-4's I-360, or an H-1B's
 * I-129. Read here and never by the rule for the day to ask USCIS (caseInquiry.ts): the kind is kept only to show this.
 */
function kindTime(figures: StepFiguresPayload | null, c: EstimateCaseDates): OfficialTime | null {
  const kind = petitionKindOf(c);
  return kind ? figures?.petitions?.[petitionPostedKey({ form: kind.form, category: kind.subtype })] ?? null : null;
}

/**
 * "USCIS's posted time (as of Dec 15, 2026) for religious workers' I-360s is 15.5 months: it decided 8 in 10 within that."
 * `dated`: said under the day it works out to, which has already named the posting and the 8 in 10.
 */
export function postedKindWords(figures: StepFiguresPayload | null, c: EstimateCaseDates, day: (iso: string) => string, dated = false): string | null {
  const kind = petitionKindOf(c);
  const time = kindTime(figures, c);
  if (!kind || !time) return null;
  const value = time.min === time.max ? plainCountWords(time.max, "month") : `${time.min} to ${plainCountWords(time.max, "month")} by office`;
  const note = kindNote(kind);
  if (dated) return `USCIS's posted time for ${kind.posted} is ${value}.${note ? ` ${note}` : ""}`;
  return `${postedTimeWords(time.postedOn, day)} for ${kind.posted} is ${value}: it decided 8 in 10 within that.${note ? ` ${note}` : ""}`;
}

/**
 * USCIS's posted time for a step: the step's own, or for a petition (an I-130, an I-140 or an I-526) the one posted
 * for the case's own category (src/lib/caseInquiry.ts petitionPostedRow: none while the category isn't saved, or for
 * an I-360, which is timed by the kind the case holds: kindTime), or for a TPS road's step the one posted for the case's country (the
 * work permit's TPS category for the country, else USCIS's "All other applications"), or for a DACA road's I-821D the
 * one posted for its kind, a first request or a renewal (none while the kind isn't saved: the two differ), or for a
 * naturalization road's N-400 the one posted at the case's own field office (none at any other office's), or for an
 * I-485 the one posted for the case's own basis, at its office where USCIS posts it by office (i485PostedRow).
 */
export function officialTimeFor(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates): OfficialTime | null {
  if (step === "i130" || step === "i140") {
    const row = petitionPostedRow(c as Record<string, unknown>);
    if (row) return row.step === step ? figures.petitions?.[petitionPostedKey(row)] ?? null : null;
    return step === "i140" ? kindTime(figures, c) : null;
  }
  if (step === "i485") {
    const row = i485PostedRow(c as Record<string, unknown>);
    if (!row) return null;
    const posted = figures.i485Posted;
    const at = (office: string | null) => posted?.[i485PostedKey({ category: row.category, office })];
    if (posted) return (row.office ? postedAtOffice(row.office, at) : undefined) ?? at(null) ?? null;
    // An answer kept from before the times came by category holds one for its employment or family group alone.
    return row.category === "131B" || c.caseBasis === "k1" ? null : figures.steps.i485.official;
  }
  const country = typeof c.tpsCountry === "string" ? c.tpsCountry : "";
  if (step === "i821") return figures.tps?.i821[country] ?? null;
  if (step === "tpsEad") return figures.tps?.ead[country] ?? figures.tps?.ead.other ?? null;
  if (step === "i821d") {
    const kind = c.dacaRequestType;
    return kind === "renewal" || kind === "initial" ? figures.daca?.i821d[kind] ?? null : null;
  }
  if (step === "dacaEad") return figures.daca?.ead ?? null;
  if (step === "n400") return figures.n400 && figures.n400.office === c.i485FieldOffice ? figures.n400.time : null;
  if (step === "o1") return figures.o1 ?? null;
  if (step === "opt") return figures.opt ?? null;
  if (step === "i751") return figures.i751 ?? null;
  if (step === "h4") return figures.h4 ?? null;
  if (step === "h4Stay") return figures.h4Stay ?? null;
  if (step === "k1") return figures.k1 ?? null;
  if (step === "other") return figures.other ?? null;
  return figures.steps[step]?.official ?? null;
}

/** The day a step's form was filed, where its posted time starts. */
export const filedOn = (step: EstimateStep, c: EstimateCaseDates): string | null => caseClock(step, c).filed;

/** A pending step's days since its filing beside USCIS's posted time for it; null when it's decided, undated or not posted. */
export function postedStanding(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates, today: string): { days: number; time: OfficialTime } | null {
  const { filed, decided } = caseClock(step, c);
  const time = officialTimeFor(step, figures, c);
  if (!time || !filed || decided) return null;
  const days = daysBetween(filed, today);
  return days < 0 ? null : { days, time };
}

/** The fewest people a field office's figure needs before it dates a case, and the fewest for the national figure. */
export const OFFICE_MIN_PEOPLE = 8;
export const REPORTED_MIN_PEOPLE = 20;

export type WindowBasis = "office-interview" | "office-transfer" | "office" | "reported" | "premium" | "rfe" | "posted" | "office-line";

/** A pending step's likely decision, the source that dated it, and that source in a sentence. */
export interface BestWindow extends ExpectedWindow {
  from: string;
  basis: WindowBasis;
  note: string;
  /** On a window from USCIS's posted time, the day USCIS posted it. */
  postedOn?: string;
  /** The likeliest day in it, where the estimate names one. */
  likely?: string;
  /** Its days stand for months: they're said as months. */
  byMonth?: true;
  /** Its slowest speed reaches no month within the sum's ten years: `to` is the latest one named, or later. */
  openEnd?: true;
}

/** The last day of a month, "2026-09" is "2026-09-30". */
const lastDayOf = (month: string): string => plusDays(boundEnd(month), -1);

/**
 * A saved N-400 dated as the public office page dates it (estimateN400Line): from the soonest speed's half month to the
 * latest's, with the last year's as the likely one; where the slowest speed reaches no half within ten years, to the
 * latest month a speed names, or later. Null without the office's counts for the case's own office, without a filing day
 * or with an interview day saved, and wherever the page itself names no month: a filing before the counted months,
 * nearly everyone decided, or a last year's speed that doesn't reach half.
 */
function n400LineWindow(figures: StepFiguresPayload, c: EstimateCaseDates, filed: string): BestWindow | null {
  const held = figures.n400Line;
  if (!held || held.office !== c.i485FieldOffice || c.n400InterviewDate || filed < boundStart(held.counts.country.first)) return null;
  const line = estimateN400Line(officeQuarters(held.counts, held.office), countryMonths(held.counts.country), filed);
  if (!line || nearlyAllDecided(line)) return null;
  const range = halfRange(line);
  const half = yearSpeed(line)?.half;
  if (!range || !half) return null;
  const posted = officialTimeFor("n400", figures, c);
  return {
    from: boundStart(range.from),
    to: lastDayOf(range.to ?? range.latest),
    likely: lastDayOf(half),
    byMonth: true,
    ...(range.to === null ? { openEnd: true as const } : {}),
    basis: "office-line",
    note: savedCaseWords(line, filed, held.name, posted ? { months: posted.max, day: shown(posted.postedOn) } : null),
  };
}

/**
 * USCIS's posted time named with the day USCIS posted it: every line and label that rests on one says it this way,
 * because the times change about monthly and a reader checks the figure against that posting.
 */
export const postedTimeWords = (postedOn: string | null | undefined, day: (iso: string) => string): string =>
  postedOn ? `USCIS's posted time (as of ${day(postedOn)})` : "USCIS's posted time";

/** A step's window by USCIS's posted time, with the day it was posted; null without one. */
function postedWindow(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates): BestWindow | null {
  const w = officialWindow(step, figures, c);
  const postedOn = officialTimeFor(step, figures, c)?.postedOn;
  return w ? { ...w, basis: "posted", note: `${postedTimeWords(postedOn, shown)}, counted from your filing`, postedOn } : null;
}

/** The middle half of a reported step, counted from a day; null without enough people or a spread. */
function reportedSpan(s: ReportedStep | null | undefined, start: string | null, min: number): { from: string; to: string } | null {
  if (!s || !start || s.n < min || s.median === null) return null;
  return { from: plusDays(start, s.p25 ?? s.median), to: plusDays(start, s.p75 ?? s.median) };
}

/**
 * Whether USCIS's posted time for the same group allows what people reported. Reports come from people who have heard,
 * so they lean to the quick cases: when USCIS says 8 in 10 took longer than nine in ten of those people did, the
 * people are a faster group than the case's, and they don't date it. (Dec 25 2026: 104 reported I-130s had three in
 * four decided by day 245; in our receipt sample 34% were at that age, and USCIS's shortest I-130 time is 27.5 months.)
 * True without a posted time for that very group: an all-offices figure says nothing against one quick office.
 */
function reportsStand(s: ReportedStep | null | undefined, posted: OfficialTime | null | undefined): boolean {
  return !posted || !s || typeof s.p90 !== "number" || s.p90 >= posted.min * DAYS_PER_MONTH;
}

/**
 * The same rule for a comparison (src/lib/stepPeers.ts): whether people who reported this step may stand for a case.
 * `ownOffice`: they're the people at the case's own office, held against that office's own time where USCIS posts one.
 * An I-130 whose category isn't known has no time to hold them against, and no comparison.
 */
export function reportsAgree(step: "i130" | "i140" | "i485" | "ead" | "ap", p90: number, ownOffice: boolean, figures: StepFiguresPayload, c: EstimateCaseDates): boolean {
  const posted = step === "i485" && ownOffice ? officeOwnTime(figures, c) : officialTimeFor(step, figures, c);
  return posted ? p90 >= posted.min * DAYS_PER_MONTH : step !== "i130";
}

/** USCIS's posted I-485 time for the case's category at its very office; null where it posts one for every office together. */
function officeOwnTime(figures: StepFiguresPayload, c: EstimateCaseDates): OfficialTime | null {
  const row = i485PostedRow(c as Record<string, unknown>);
  return row?.office ? figures.i485Posted?.[i485PostedKey({ category: row.category, office: row.office })] ?? null : null;
}

/** The form each step's own request for evidence is on (convex/lib/perm/rfeForms.ts). */
const RFE_STEP_FORM: Partial<Record<EstimateStep, RfeEntryForm>> = {
  i140: "I-140",
  i485: "I-485",
  ead: "I-765",
  ap: "I-131",
  tpsEad: "I-765",
  dacaEad: "I-765",
  opt: "I-765",
  h4: "I-765",
  k1: "I-129F",
  o1: "I-129",
  n400: "N-400",
  i751: "I-751",
  i821: "I-821",
  i821d: "I-821D",
};

/**
 * A pending I-485 whose priority date isn't current: USCIS can't approve it until a visa number is available (8 CFR
 * 245.2(a)(5)(ii)), whatever the days since filing say. False until a caller has read the bulletin for the case.
 */
export function i485WaitsForVisa(c: EstimateCaseDates): boolean {
  return c.visaCurrent === false && estimatePending("i485", c);
}

/** The bulletin was asked for and isn't read: a day given now could be one it rules out a moment later. */
function visaNotRead(c: EstimateCaseDates): boolean {
  return c.visaUnread === true || (c.visaCurrent === null && takesVisaNumber(c));
}

/**
 * When a pending step is likely decided, from the best figure that holds enough people, in this order: the case's own
 * field office after its interview, the office from the filing, everyone's reports from the filing, and USCIS's posted
 * time last (it covers every office together, lags, and counts 8 cases in 10). A narrower group with enough recent
 * people describes this case better than a national figure; one with too few is passed over, never stretched, and one
 * USCIS's own figure for the same group contradicts is passed over too (reportsStand). An I-130's reports rarely name
 * their category, and the categories differ by years, so they never date one whose posted time isn't known. Every
 * screen that dates the step reads this, so they name one window.
 */
export function bestWindow(
  step: EstimateStep,
  figures: StepFiguresPayload,
  c: EstimateCaseDates,
  today: string = readerToday(),
): BestWindow | null {
  const { filed, reportedFrom, decided } = caseClock(step, c);
  if (decided || !filed) return null;
  if (step === "i485" && (visaNotRead(c) || i485WaitsForVisa(c))) return null;
  // A request for evidence after the filing takes the step out of the normal group: dated from the answer by the
  // people whose case met one, or not at all until it's answered (the home says when the answer is due).
  // The people counted are the I-140's and the I-485's: a work permit or travel document that met one isn't dated.
  // A premium I-140 keeps premium's own clock through a request: stopped while it waits, a new period from the answer,
  // and so does an OPT work permit with premium processing.
  const premium = step === "opt" ? premiumOn("opt", c, today) : null;
  if (premium) return premiumWindow(premium);
  // An O-1's petition keeps its own rule for a request (o1Window): premium's new period, else dated by the posted time.
  const rfeForm = step === "o1" || (step === "i140" && i140PremiumCounts(c)) ? undefined : RFE_STEP_FORM[step];
  const rfe = rfeForm ? rfeSince(c, rfeForm, filed, today) : null;
  // The people counted answered a request for evidence, so an answered notice of intent to deny isn't dated by them.
  if (rfe) return rfe.answered && !rfe.notice && (step === "i140" || step === "i485") ? rfeWindow(step === "i140" ? figures.rfeDecision : figures.i485RfeDecision, rfe.answered) : null;
  if (step === "i140") return i140Window(figures, c, filed, today);
  if (step === "o1") return o1Window(figures, c, filed, today);
  if (step === "n400") return n400LineWindow(figures, c, filed) ?? postedWindow(step, figures, c);
  const office = step === "i485" ? figures.office ?? null : null;
  const interview = day(c.i485InterviewDate);
  // "24 people's reported cases at Tampa": the window is the middle half of those cases, named by its count alone.
  const people = (n: number, where: string) => `${formatInt(n)} people's reported ${n === 1 ? "case" : "cases"}${where}`;
  if (office) {
    const afterInterview = interview ? reportedSpan(office.interview, interview, OFFICE_MIN_PEOPLE) : null;
    if (afterInterview) {
      return { ...afterInterview, basis: "office-interview", note: `${people(office.interview!.n, ` at ${office.name}`)}, counted from your interview` };
    }
    // Moved to the office: the people there who reported the same move, counted from the person's own move.
    const moved = day(c.i485TransferDate);
    const afterMove = moved ? reportedSpan(office.transfer, moved, OFFICE_MIN_PEOPLE) : null;
    if (afterMove) {
      return { ...afterMove, basis: "office-transfer", note: `${people(office.transfer!.n, ` at ${office.name}`)}, counted from your move to ${office.name}` };
    }
    const ownTime = officeOwnTime(figures, c);
    const fromFiling = reportsStand(office.i485, ownTime) ? reportedSpan(office.i485, filed, OFFICE_MIN_PEOPLE) : null;
    if (fromFiling) return { ...fromFiling, basis: "office", note: people(office.i485!.n, ` at ${office.name}`) };
    // Too few at the office to stand alone: its figure weighted with everyone's by how many people stand behind it.
    const wide = figures.steps[step]?.community;
    const blended = reportsStand(wide, ownTime) ? blendSpan(office.i485, wide, filed) : null;
    if (blended) {
      return { ...blended, basis: "office", note: `${formatInt(office.i485!.n)} people's reported cases at ${office.name}, weighted with everyone's` };
    }
  }
  const posted = officialTimeFor(step, figures, c);
  if (step === "i130" && !posted) return null;
  const all = figures.steps[step]?.community;
  const everyone = reportsStand(all, posted) ? reportedSpan(all, reportedFrom, REPORTED_MIN_PEOPLE) : null;
  // People report the I-485's papers from the I-485's filing, and an I-130 from its own.
  if (everyone) {
    const n = all!.n;
    return { ...everyone, basis: "reported", note: step === "i130" ? people(n, "") : `${people(n, "")}, counted from your I-485 filing` };
  }
  return postedWindow(step, figures, c);
}

/** The fewest people a narrow group needs before it counts at all, blended or alone. */
const BLEND_MIN_PEOPLE = 3;

/**
 * A narrow group with too few people to stand alone, blended with the wide one it belongs to (shrinkage: each figure
 * weighted by the people behind it, the wide one counting as OFFICE_MIN_PEOPLE people), so five reports at a field
 * office move the estimate part of the way toward that office and eight take it there. Null unless the narrow group
 * has BLEND_MIN_PEOPLE to OFFICE_MIN_PEOPLE - 1 people and the wide one stands on its own.
 */
function blendSpan(narrow: ReportedStep | null | undefined, wide: ReportedStep | null | undefined, start: string): { from: string; to: string } | null {
  if (!narrow || !wide || narrow.median === null || wide.median === null) return null;
  if (narrow.n < BLEND_MIN_PEOPLE || narrow.n >= OFFICE_MIN_PEOPLE || wide.n < REPORTED_MIN_PEOPLE) return null;
  const w = narrow.n / (narrow.n + OFFICE_MIN_PEOPLE);
  const mix = (a: number | null, b: number | null) => w * (a ?? narrow.median!) + (1 - w) * (b ?? wide.median!);
  return { from: plusDays(start, mix(narrow.p25, wide.p25)), to: plusDays(start, mix(narrow.p75, wide.p75)) };
}

/** The step's form's newest request for evidence received on or after the filing: its answer's day, if answered. */
function rfeSince(c: EstimateCaseDates, form: RfeEntryForm, filed: string, today: string): { answered: string | null; notice: boolean } | null {
  const after = (c.rfeEntries ?? []).filter((e) => {
    if (rfeFormOf(e) !== form) return false;
    const got = day(e?.receivedDate);
    return got !== null && got >= filed && got <= today;
  });
  if (after.length === 0) return null;
  const newest = after.reduce((a, b) => ((day(b.receivedDate) ?? "") > (day(a.receivedDate) ?? "") ? b : a));
  return { answered: day(newest.responseSubmittedDate), notice: requestNoticeOf(newest) !== null };
}

/** Days from an answer to approval, from the people whose same form met a request for evidence (8 or more). */
function rfeWindow(r: ReportedStep | null | undefined, answered: string): BestWindow | null {
  const span = reportedSpan(r, answered, OFFICE_MIN_PEOPLE);
  if (!span || !r) return null;
  return { ...span, basis: "rfe", note: `${formatInt(r.n)} people's reported cases approved after answering a request for evidence, counted from your answer` };
}

/**
 * A pending I-140: premium processing's own clock first (USCIS acts within 15 business days, 45 for a national interest
 * waiver or a multinational manager, 8 CFR 106.4(f)(1); a request for evidence stops it), else the middle half of the
 * people who reported the same lane (regular, waiver or PERM-based) once 20 or more did, else USCIS's posted time for
 * the case's own category (an EB-1 kind, the waiver, an investor's I-526), the order the I-485 is dated in.
 */
function i140Window(figures: StepFiguresPayload, c: EstimateCaseDates, filed: string, today: string): BestWindow | null {
  if (i140PremiumCounts(c)) {
    // The one premium clock (convex/lib/perm i140PremiumClock): from the day USCIS received the I-907 when premium was
    // asked for after filing, else the receipt (the filing while there's none), 45 business days for EB-1C or a waiver,
    // stopped by an I-140 request and started again from the answer. A petition upgraded after filing whose I-907 day
    // isn't on the case would read a day already past, so a passed day (or a stopped clock) says nothing rather than
    // something wrong.
    const clock = i140PremiumClock(
      {
        ...c,
        i140FilingDate: filed,
        rfeEntries: (c.rfeEntries ?? []).flatMap((e) => (e.receivedDate ? [{ ...e, receivedDate: e.receivedDate }] : [])),
      },
      today,
    );
    if (!clock || clock.phase !== "running" || !clock.periodStart || !clock.deadline) return null;
    const from = clock.restarts > 0 ? "your answer" : c.i140I907ReceivedDate ? "USCIS receiving the I-907" : "filing";
    // Its usual first day is counted from USCIS's own approvals each night, so a premium petition can be said to be near.
    const opens = premiumUsualDays({ ...c, caseType: null }, figures.premiumI140, today)?.[0];
    return { from: clock.periodStart, to: clock.deadline, opens, basis: "premium", note: `Under premium processing, USCIS decides within ${clock.days} business days of ${from}, unless USCIS requests further evidence` };
  }
  const lane = i140LaneOf(figures, c);
  const span = lane ? reportedSpan(lane.step, filed, REPORTED_MIN_PEOPLE) : null;
  if (span && lane) return { ...span, basis: "reported", note: `${formatInt(lane.step.n)} people's reported ${lane.who}` };
  return postedWindow("i140", figures, c);
}

/**
 * An O-1's or an OPT road's premium clock (convex/lib/perm casePremium, the one rule), whichever road its dates are read
 * under here. The step names the road, so a case read without its kind still reads as that road's.
 */
function premiumOn(road: "o1" | "opt", c: EstimateCaseDates, today: string): CasePremium | null {
  return casePremium({ ...c, caseType: null, caseBasis: road }, today);
}

/** What the clock counted from, in the window's note. */
const PREMIUM_FROM_WORDS: Record<PremiumCountedFrom, string> = {
  answer: "your answer",
  i907: "USCIS receiving the I-907",
  clock: "its premium clock starting",
  receipt: "filing",
  filing: "filing",
};

/** A premium clock's window while it runs: a stopped clock, or a day already past, says nothing, as on the I-140. */
function premiumWindow({ clock, from }: CasePremium): BestWindow | null {
  if (clock.phase !== "running" || !clock.periodStart || !clock.deadline) return null;
  return { from: clock.periodStart, to: clock.deadline, basis: "premium", note: `Under premium processing, USCIS decides within ${clock.days} business days of ${PREMIUM_FROM_WORDS[from]}, unless USCIS requests further evidence` };
}

/**
 * A pending O-1 petition. A request for evidence with no answer sent stops every clock, so nothing dates it. With
 * premium processing, its own clock: USCIS acts within 15 business days (8 CFR 106.4(e)(6)) of receiving the I-907, or
 * of the filing while the case holds no such day, and of the answer to a request for evidence, where a new period starts
 * (106.4(f)(3)). Without it, USCIS's posted time for O petitions, from the filing.
 */
function o1Window(figures: StepFiguresPayload, c: EstimateCaseDates, filed: string, today: string): BestWindow | null {
  const asked = day(c.o1RfeIssuedDate);
  const answered = day(c.o1RfeResponseDate);
  if (asked && asked >= filed && !(answered && answered >= asked)) return null;
  const request = rfeSince(c, "I-129", filed, today);
  if (request && !request.answered) return null;
  if (c.o1Premium === "yes") {
    const premium = premiumOn("o1", c, today);
    return premium ? premiumWindow(premium) : null;
  }
  return postedWindow("o1", figures, c);
}

/**
 * The reported I-140s a case's petition is like: premium or regular, a national interest waiver or a PERM-based EB-2
 * or EB-3, with those people in a few words. Null for EB-1 (no lane of its own), for a petition that isn't an I-140
 * (an EB-4's I-360, an EB-5's I-526), or when nothing was read.
 */
export function i140LaneOf(figures: StepFiguresPayload, c: EstimateCaseDates): { step: ReportedStep; who: string } | null {
  if ((c.i140Category ?? c.ebCategory ?? "").startsWith("EB-1")) return null;
  if (petitionFormOf({ ebCategory: c.ebCategory as never }) !== "I-140") return null;
  const niw = c.i140Category === "EB-2-NIW" || c.ebCategory === "EB-2-NIW";
  const premium = Boolean(c.i140PremiumProcessing);
  const lanes = figures.i140;
  const step = !lanes ? null : niw ? (premium ? lanes.premiumNiw : lanes.regularNiw) : premium ? lanes.premium : lanes.regular;
  const kind = niw ? "national interest waiver petitions" : "PERM-based I-140 cases";
  return step ? { step, who: `${kind}, ${premium ? "with" : "without"} premium processing` } : null;
}

/** The steps people report by their filing day. */
export type ReportedGroupStep = "i130" | "i140" | "i485" | "ead" | "ap";

/**
 * The people whose reports a case's pending step is read against, with who they are in a few words: the case's own
 * I-140 lane, its field office's I-485s once enough people reported there, else everyone's with the same basis. Null
 * under the floor. One rule for the home's "people like you" and the case page's table of days.
 */
export function reportedGroupOf(step: ReportedGroupStep, figures: StepFiguresPayload, c: EstimateCaseDates): { step: ReportedStep; who: string } | null {
  const atOffice = figures.office?.i485 && figures.office.i485.n >= OFFICE_MIN_PEOPLE ? { step: figures.office.i485, who: `I-485s at ${figures.office.name}` } : null;
  if (step === "i485" && atOffice) return atOffice;
  const everyone: { step: ReportedStep | null; who: string } | null =
    step === "i140"
      ? i140LaneOf(figures, c)
      : step === "i130"
        ? { step: figures.steps.i130?.community ?? null, who: "I-130s" }
        : step === "i485"
          ? { step: figures.steps.i485.community, who: (c as { caseBasis?: unknown }).caseBasis === "family" ? "family-based I-485s" : "employment-based I-485s" }
          : { step: figures.steps[step]?.community ?? null, who: step === "ead" ? "work permits" : "travel documents" };
  return everyone?.step && everyone.step.n >= REPORTED_MIN_PEOPLE ? { step: everyone.step, who: everyone.who } : null;
}

export interface StepDayRow {
  name: string;
  /** The person's days so far, counted from the day the reports count from. */
  days: number;
  median: number;
  p75: number;
  n: number;
  who: string;
  step: ReportedGroupStep;
  /** Everyone's days in equal spans, where the reports are kept that way: what the histogram draws. */
  bins: ReportedBins | null;
  /** At least this percent of the `of` people were done in fewer days than the person has waited. */
  done?: { percent: number; of: number };
}

const DAY_ROW_NAMES: Record<ReportedGroupStep, string> = {
  i130: "I-130",
  i140: "I-140",
  i485: "I-485",
  ead: "Work permit, from the I-485's filing",
  ap: "Travel document, from the I-485's filing",
};

/** Each of `steps` the case is waiting on, as days: its own so far, the typical, and where the slowest quarter starts. */
export function stepDayRows(steps: readonly ReportedGroupStep[], figures: StepFiguresPayload | null, c: EstimateCaseDates, today: string): StepDayRow[] {
  if (!figures) return [];
  return steps.flatMap((step) => {
    const { filed, reportedFrom, decided } = caseClock(step, c);
    // A step with no filing of its own on the case isn't one it's waiting on.
    if (!filed || !reportedFrom || decided) return [];
    const g = reportedGroupOf(step, figures, c);
    const days = daysBetween(reportedFrom, today);
    if (!g || g.step.median === null || g.step.p75 === null || days < 0) return [];
    const done = shareBeyond(g.step.bins, days, "fewer");
    return [{ step, bins: g.step.bins ?? null, name: DAY_ROW_NAMES[step], days, median: g.step.median, p75: g.step.p75, n: g.step.n, who: g.who, ...(done && done.percent > 0 ? { done } : {}) }];
  });
}

/** The fewest finished H-1B cases with the same premium choice that date a person's own petition. */
export const OWN_H1B_FLOOR = 30;
/** An I-907 USCIS received this soon after the petition went in with it; a later one is an upgrade, with its own clock. */
const PREMIUM_WITH_FILING_DAYS = 7;

/**
 * The day by which half the reported H-1B petitions with this case's premium choice were approved, counted from this
 * case's filing, with how many that rests on; null when it can't be said. The choice is the saved I-907 day: none
 * saved means "without" only where the case can keep one (`premiumKept`), since before that nobody could say. Nothing
 * for an upgrade after filing (the reports count from the filing), once USCIS asked for evidence (its answer restarts
 * the wait), once decided, or under OWN_H1B_FLOOR finished cases.
 */
export function ownH1bPace(
  c: { h1bFilingDate?: unknown; premiumStartDate?: unknown; h1bApprovalDate?: unknown; h1bDenialDate?: unknown; rfeEntries?: unknown },
  h1b: StepFiguresPayload["h1b"],
  premiumKept: boolean,
): { by: string; days: number; n: number; premium: boolean } | null {
  const filed = isoDayOrNull(c.h1bFilingDate);
  if (!filed || !h1b || c.h1bApprovalDate || c.h1bDenialDate) return null;
  if (Array.isArray(c.rfeEntries) && c.rfeEntries.length > 0) return null;
  const asked = isoDayOrNull(c.premiumStartDate);
  if (!asked && !premiumKept) return null;
  if (asked && Math.abs(daysBetween(filed, asked)) > PREMIUM_WITH_FILING_DAYS) return null;
  const lane = asked ? h1b.premium : h1b.regular;
  if (!lane || lane.median === null || lane.n < OWN_H1B_FLOOR) return null;
  const days = Math.round(lane.median);
  return { by: plusDays(filed, days), days, n: lane.n, premium: asked !== null };
}

/** The days each work visa's petition keeps on a case: an H-1B's are its own, and an H-2 and a CW-1 share one set. */
const SEASONAL_PETITION = { filed: "h2PetitionFilingDate", approved: "h2PetitionApprovalDate", denied: "h2PetitionDenialDate" } as const;
export const VISA_PETITION_DATES = {
  h1b: { filed: "h1bFilingDate", approved: "h1bApprovalDate", denied: "h1bDenialDate" },
  h2a: SEASONAL_PETITION,
  h2b: SEASONAL_PETITION,
  cw1: SEASONAL_PETITION,
} as const;
type VisaWithPetition = keyof typeof VISA_PETITION_DATES;

/**
 * The work visa petition USCIS's posted time can date: filed and waiting. Null once decided or taken back, on premium
 * processing, which its own clock dates, or with a request for evidence, which stops the wait the posted time counts.
 */
export function visaPetitionPending(c: EstimateCaseDates): { visa: VisaWithPetition; filed: string } | null {
  if (!c.caseType || !(c.caseType in VISA_PETITION_DATES)) return null;
  const visa = c.caseType as VisaWithPetition;
  const dates = VISA_PETITION_DATES[visa];
  const filed = isoDayOrNull(c[dates.filed]);
  if (!filed || c[dates.approved] || c[dates.denied] || c.premiumStartDate || c.petitionRevokedDate || c.rfeEntries?.length) return null;
  return { visa, filed };
}

/**
 * When that petition is likely decided by USCIS's posted time for its visa. An H-1B's time differs by what the petition
 * asks for: a case that says which gets that kind's own time, and any other both ends.
 */
export function visaPetitionWindow(c: EstimateCaseDates, figures: StepFiguresPayload | null): (Omit<BestWindow, "note"> & { filed: string }) | null {
  const pending = visaPetitionPending(c);
  const time = pending ? (kindTime(figures, c) ?? figures?.petitionVisas?.[pending.visa]) : null;
  if (!pending || !time) return null;
  const at = (months: number) => plusDays(pending.filed, months * DAYS_PER_MONTH);
  return { from: at(time.min), to: at(time.max), basis: "posted", postedOn: time.postedOn, filed: pending.filed };
}

/** That window with the sentence that says it. */
export function visaPetitionWhen(c: Record<string, unknown>, figures: StepFiguresPayload | null, today: string, day: (iso: string) => string): { line: string; w: ExpectedWindow } | null {
  const w = visaPetitionWindow(c as EstimateCaseDates, figures);
  if (!w) return null;
  const { from, to } = w;
  const posted = postedTimeWords(w.postedOn, day);
  const said = (line: string) => ({ line, w });
  const within = postedKindWords(figures, c as EstimateCaseDates, day);
  if (within) return said(`${within} From this filing, that${to < today ? ` was ${day(to)}` : `'s ${from === to ? day(to) : `${day(from)} to ${day(to)}`}`}.`);
  if (to < today) return said(`By ${posted}, a decision was likely by ${day(to)}.`);
  if (from === to) return said(`By ${posted}, 8 in 10 are decided by ${day(to)}.`);
  return said(`By ${posted}, 8 in 10 are decided by ${day(from)} for the quickest kind of H-1B petition and by ${day(to)} for the slowest: a change of status, an extension or a visa from abroad.`);
}

/** DOL's legal limit on an LCA (20 CFR 655.740(a)(1)). */
export const LCA_LIMIT_LINE = "DOL decides an LCA within 7 working days of receiving it.";

/** That pace as a sentence up to its day, which the caller writes after it. */
export function h1bPaceLead(own: { by: string; days: number; n: number; premium: boolean }, today: string): string {
  return `Of ${formatInt(own.n)} people who shared their H-1B dates ${own.premium ? "with" : "without"} premium processing, half were approved within ${own.days} days. Counted from this filing, that ${own.by < today ? "was" : "is"} by`;
}

/**
 * The figures a case is read beside: once the kinds are held and the case's dates say what its I-485 was filed with,
 * the I-485's sample share and months ahead are that kind's own, and nothing where that kind's sum doesn't hold.
 */
export function figuresForCase(figures: StepFiguresPayload, c: EstimateCaseDates): StepFiguresPayload {
  const kind = filedWithOf(c);
  const own = kind ? figures.i485ByKind?.[kind] : undefined;
  if (!kind || !own) return figures;
  return {
    ...figures,
    steps: { ...figures.steps, i485: { ...figures.steps.i485, measured: own.measured && { ...own.measured, filedWith: kind } } },
    ahead: { ...figures.ahead, i485: own.ahead },
  };
}

/**
 * What's ahead for a pending step's filing month, to follow the measured figure; nothing while the visa bulletin holds
 * an I-485, where the pace of others' approvals says nothing about this one.
 */
function aheadWords(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates): string {
  const outlook = step === "i485" || step === "ead" ? figures.ahead?.[step] : null;
  const { filed, decided } = caseClock(step, c);
  if (!outlook || !filed || decided || (step === "i485" && (visaNotRead(c) || i485WaitsForVisa(c)))) return "";
  const headline = outlookView(outlook, filed.slice(0, 7))?.headline;
  if (!headline) return "";
  return ` ${headline}${headline.includes("pace") ? "" : " That's if USCIS keeps its recent pace."}`;
}

/** The step's three figures, the agency's first, each read against the case's own dates while the step is pending. */
export function stepEstimates(step: EstimateStep, payload: StepFiguresPayload, c: EstimateCaseDates, theirs = false): StepEstimate[] {
  const figures = figuresForCase(payload, c);
  const set = figures.steps[step];
  const words = wordsOf(step, c);
  const { filed, reportedFrom, decided } = caseClock(step, c);
  // Another form may simply have no figure: that's said as it is, apart from a figure that couldn't be read. A posted
  // time is per kind (a visa class, a subtype), so its absence is said of the kind.
  const needsClass = !c.otherClass && otherClassesOf(c.otherForm ?? "") !== null;
  const missing = (source: StepFiguresPayload["unreadable"][number], kind: SourceKind, what: string): StepEstimate =>
    step === "other" && !figures.unreadable.includes(source)
      ? { kind, label: KIND_LABELS[kind], value: "Not yet", note: source === "posted" ? (needsClass ? "Add the visa class to see the time USCIS posts." : "USCIS posts no time for this kind.") : "We have no figure for this form yet." }
      : UNAVAILABLE(kind, what);
  const out: StepEstimate[] = [];

  const o = officialTimeFor(step, figures, c);
  if (!o) {
    out.push(missing("posted", "official", "USCIS's posted time"));
  } else {
    const value = o.min === o.max ? plainCountWords(o.min, "month") : `${o.min} to ${o.max} months`;
    const w = officialWindow(step, figures, c);
    const from = w?.from ?? null;
    const to = w?.to ?? null;
    const yours = from && to ? ` Counted from your filing on ${shown(filed!)}, that's ${from === to ? shown(from) : `${shown(from)} to ${shown(to)}`}.` : "";
    out.push({
      kind: "official",
      label: KIND_LABELS.official,
      value,
      note: `USCIS's posted time for ${postedGroup(step, c)} ${atPlace(o.where)}, within which 8 cases in 10 were decided. Posted ${formatAsOf(o.postedOn) ?? o.postedOn}.${yours}`,
    });
  }

  const m = set.measured;
  if (!m || m.months.length === 0) {
    out.push(missing("sample", "measured", "Our count of the receipts we check"));
  } else {
    const own = filed ? m.months.find((x) => x.month === filed.slice(0, 7)) : undefined;
    const row = own ?? m.months[0]!;
    const low = formatWholeShare(row.low);
    const high = formatWholeShare(row.high);
    out.push({
      kind: "measured",
      label: KIND_LABELS.measured,
      value: formatWholeShare(row.share),
      note: `Approved so far, of the ${words.sample}${m.filedWith ? ` ${FILED_WITH_WORDS[m.filedWith]}` : ""} USCIS received in ${monthWords(row.month)}${own ? `, ${theirs ? "their" : "your"} month` : ""}. ${low === high ? "From" : `Margin ${low} to ${high}, from`} ${formatInt(row.counted)} ${row.counted === 1 ? "case" : "cases"} checked, as of ${formatAsOf(m.asOf) ?? m.asOf}.${step === "i485" && mixesKinds("I-485", row.month, m.filedWith) ? ` ${I485_KINDS_LINE}` : ""}${aheadWords(step, figures, c)}`,
    });
  }

  const r = set.community ?? set.reports;
  if (!r) {
    out.push(missing("reported", "community", "The cases people reported"));
  } else if (r.median === null || r.p25 === null || r.p75 === null) {
    out.push({
      kind: "community",
      label: KIND_LABELS.community,
      value: "Too few yet",
      note: `${formatInt(r.n)} ${r.n === 1 ? "case" : "cases"} reported in the last 12 months. A figure needs 5.`,
    });
  } else {
    const yours = reportedFrom && !decided ? ` At the typical pace, ${theirs ? "theirs" : "yours"} would be ${words.done} around ${shown(plusDays(reportedFrom, r.median))}.` : "";
    out.push({
      kind: "community",
      label: KIND_LABELS.community,
      value: `${formatInt(r.median)} days`,
      note: `How long the cases people reported took ${words.reported}: ${typicalWords(r.p25, r.p75)}${averageWords(r) ? `, ${averageWords(r)}` : ""}. From ${formatInt(r.n)} cases finished in ${windowText(r.windowDays)}.${waitingSentence(r)}${withinWords(r) ? ` ${withinWords(r)}` : ""}${yours}`,
    });
  }

  return out;
}

/** Who isn't in the figure, as a sentence after it; nothing where too few are waiting to count. */
const waitingSentence = (r: WaitFigure): string => {
  const said = waitSentences(r).waiting;
  return said ? ` ${said}` : "";
};

/**
 * What a pending step adds beside its posted time: the share approved of the cases USCIS received in the case's own
 * month, and how long people's reported cases took. Only the ones there's a figure for; a case with no filing day, or
 * one already decided, adds none.
 */
export function ownStepFigures(step: EstimateStep, figures: StepFiguresPayload, c: EstimateCaseDates, theirs: boolean): StepEstimate[] {
  const set = figuresForCase(figures, c).steps[step];
  if (!set) return [];
  const { filed, decided } = caseClock(step, c);
  if (!filed || decided) return [];
  const has: SourceKind[] = [
    ...(set.measured?.months.some((m) => m.month === filed.slice(0, 7)) ? (["measured"] as const) : []),
    ...((set.community ?? set.reports)?.median != null ? (["community"] as const) : []),
  ];
  return stepEstimates(step, figures, c, theirs).filter((e) => has.includes(e.kind));
}

/**
 * When the biometrics appointment tends to come, while the I-485 is filed and nothing later is saved: people's median
 * from filing, counted from the case's own receipt day. Null once the appointment, the interview or a decision is in,
 * and when too few people reported the step. A median day already past is never named as ahead.
 */
export function biometricsEstimate(figures: StepFiguresPayload, c: EstimateCaseDates, today: string): StepEstimate | null {
  const r = figures.biometrics;
  const filed = day(c.i485ReceiptDate) ?? day(c.i485FilingDate);
  if (!r || r.median === null || r.p25 === null || r.p75 === null || !filed) return null;
  if (c.i485BiometricsDate || c.i485InterviewDate || c.i485ApprovalDate || c.i485DenialDate) return null;
  const expected = plusDays(filed, r.median);
  const ago = daysBetween(filed, today);
  const yours = expected >= today
    ? ` At the typical pace, yours would be around ${shown(expected)}.`
    : ` Yours was filed ${formatInt(ago)} days ago, with no appointment saved here.`;
  return {
    kind: "community",
    label: KIND_LABELS.community,
    value: `${formatInt(r.median)} days`,
    note: `How long the cases people reported took from the I-485's filing to the biometrics appointment: ${typicalWords(r.p25, r.p75)}${averageWords(r) ? `, ${averageWords(r)}` : ""}. From ${formatInt(r.n)} cases finished in ${windowText(r.windowDays)}, as of ${shown(r.asOf)}.${waitingSentence(r)}${yours}`,
  };
}
