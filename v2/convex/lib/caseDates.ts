/**
 * What a case's deadlines are drawn from, as the calendar and the timeline
 * queries send it to the browser, and as Google Calendar sync reads it.
 *
 * Every field the central deadline rules read is here: the dates, whether the
 * job is professional, the additional recruitment steps, and the windows the
 * server stores on save. A copy that leaves one out puts the case's deadlines
 * on a different footing from the dashboard's (Oct 21 2026: the calendar page
 * had no professional flag or additional steps, and Google Calendar sync had
 * no PWD determination date or denial dates).
 */

import { dolReviewOf } from "./perm/calculators/denialReview";
import { auditFieldsOf } from "./perm/deadlines/auditAnswer";
import { pwdRfiFieldsOf } from "./perm/deadlines/pwdRfi";
import type { Doc, Id } from "../_generated/dataModel";
import type { CaseDataForCalendar } from "./calendarTypes";
import { givenNameOf } from "./caseLabel";
import { outsideNamesOf } from "./calendarNames";
import { filingNumbersOf, type FilingNumberField } from "./perm/filed";
import { GREEN_CARD_DATE_FIELDS, needsLaborCertification, type GreenCardDateField } from "./perm/greenCard";
import { workVisaFieldsOf, type WorkVisaStored } from "./perm/workVisa";
import { laterDecisionsShown } from "./laterDecisions";
import { dolRequestsLeft, requestsLeft } from "./perm/openRequests";
import { dolReviewDaysOf, dolReviewStepsOpen, type DolReviewDayField } from "./dolReviewSteps";
import { stepDetailsOpen } from "./stepDetails";
import { I539_DATE_FIELDS, i539Open, type I539DateField } from "./i539";
import { PERSONAL_DOC_DATE_FIELDS, personalDocDatesOpen, type PersonalDocDateField } from "./personalDocDates";
import { i751FieldsOf, type I751InputField } from "./perm/deadlines/i751Deadlines";
import { k1FieldsOf } from "./perm/deadlines/k1Deadlines";
import { n400FieldsOf, type N400Dates } from "./perm/deadlines/n400Deadlines";
import { optFieldsOf, type OptInputField } from "./perm/deadlines/optDeadlines";
import { premiumFieldsOf, type PremiumFormDates } from "./perm/calculators/casePremium";

/** An I-751 case's receipt, filing day and conditional card's end, as the calendar rows carry them (i751Deadlines.ts). */
export type CaseI751Dates = Pick<Doc<"cases">, I751InputField>;

/** Those an I-751 case holds; nothing for any other case. */
export function caseI751Dates(caseDoc: Doc<"cases">): CaseI751Dates {
  return caseDoc.caseBasis === "i751" ? i751FieldsOf(caseDoc) : {};
}

/** What a naturalization case's first day to file is counted from, as the calendar rows carry it (n400Deadlines.ts). */
export type CaseN400Dates = N400Dates;

/** Those a naturalization case holds; nothing for any other case. */
export function caseN400Dates(caseDoc: Doc<"cases">): CaseN400Dates {
  return n400FieldsOf(caseDoc);
}

/** What an OPT case's days are drawn from, as the calendar rows carry it (optDeadlines.ts); nothing for any other case. */
export type CaseOptDates = Partial<Record<OptInputField, string>>;

export function caseOptDates(caseDoc: Doc<"cases">): CaseOptDates {
  return optFieldsOf(caseDoc);
}

/**
 * What an O-1's, an H-1B's, an H-2B's or an OPT case's premium clock reads, as the in-app calendar's rows carry it
 * (perm/calculators/casePremium.ts); nothing for any other case. Never on a calendar outside the app (calendarSyncCase):
 * its Privacy Policy line doesn't name that day there.
 */
export type CasePremiumDates = PremiumFormDates;

export function casePremiumDates(caseDoc: Doc<"cases">): CasePremiumDates {
  return premiumFieldsOf(caseDoc);
}

/** An H-1B or H-2 case's kind and its own fields, as the calendar rows carry them; nothing for a green card case. */
export type CaseWorkVisaFields = WorkVisaStored;

/** The dates past the I-140 (the I-485 or consulate, the card), as the calendar and timeline rows carry them. */
export type CaseGreenCardDates = Pick<Doc<"cases">, GreenCardDateField>;

export function caseGreenCardDates(caseDoc: Doc<"cases">): CaseGreenCardDates {
  const out: CaseGreenCardDates = {};
  for (const f of GREEN_CARD_DATE_FIELDS) {
    if (caseDoc[f] !== undefined) out[f] = caseDoc[f];
  }
  return out;
}

/** The day of a family case's I-130 interview, for the app's own timeline and calendar (lib/stepDetails.ts). */
export type CaseI130Interview = Pick<Doc<"cases">, "i130InterviewDate">;
export const caseI130Interview = (caseDoc: Doc<"cases">): CaseI130Interview =>
  caseDoc.i130InterviewDate !== undefined ? { i130InterviewDate: caseDoc.i130InterviewDate } : {};

/** The days the person's own passport, I-94 and visa stamp end, as the calendar rows carry them (lib/personalDocDates.ts). */
export type CasePersonalDocDates = Pick<Doc<"cases">, PersonalDocDateField>;

/**
 * The three days the case holds, while their switch is on; none while it's off, so a day kept before the switch went
 * off reaches no calendar, no reminder and no deadline list.
 */
export function casePersonalDocDates(caseDoc: Doc<"cases">, open: boolean = personalDocDatesOpen()): CasePersonalDocDates {
  const out: CasePersonalDocDates = {};
  if (!open) return out;
  for (const f of PERSONAL_DOC_DATE_FIELDS) {
    if (caseDoc[f] !== undefined) out[f] = caseDoc[f];
  }
  return out;
}

/** The days of the person's own I-539 the case holds, as the calendar rows carry them, while its switch is on (lib/i539.ts). */
export type CaseI539Dates = Pick<Doc<"cases">, I539DateField>;
export function caseI539Dates(caseDoc: Doc<"cases">, open: boolean = i539Open()): CaseI539Dates {
  const out: CaseI539Dates = {};
  if (!open) return out;
  for (const f of I539_DATE_FIELDS) {
    if (caseDoc[f] !== undefined) out[f] = caseDoc[f];
  }
  return out;
}

export type CaseDeadlineDates = Pick<
  Doc<"cases">,
  | "pwdFilingDate"
  | "pwdDeterminationDate"
  | "pwdExpirationDate"
  | "pwdRfiReceivedDate"
  | "pwdRfiDueDate"
  | "pwdRfiSubmittedDate"
  | "jobOrderStartDate"
  | "jobOrderEndDate"
  | "sundayAdFirstDate"
  | "sundayAdSecondDate"
  | "sundayAdSecondInJournal"
  | "noSundayPaper"
  | "additionalRecruitmentStartDate"
  | "additionalRecruitmentEndDate"
  | "noticeOfFilingStartDate"
  | "noticeOfFilingEndDate"
  | "eta9089FilingDate"
  | "eta9089AuditDate"
  | "eta9089AuditDueDate"
  | "eta9089AuditResponseDate"
  | "eta9089CertificationDate"
  | "eta9089ExpirationDate"
  | "eta9089DenialDate"
  | "eta9089ReconsiderationDate"
  | "eta9089ReconsiderationDeniedDate"
  | "eta9089BalcaRequestDate"
  | "i140FilingDate"
  | "i140ReceiptDate"
  | "i140ApprovalDate"
  | "i140DenialDate"
  | "isProfessionalOccupation"
  | "additionalRecruitmentMethods"
  | "filingWindowOpens"
  | "filingWindowCloses"
  | "recruitmentWindowCloses"
  | FilingNumberField
  | DolReviewDayField
>;

/**
 * A case whose category needs no labor certification (perm/greenCard.ts) carries its I-140's dates and none of the
 * PERM dates it may have kept when its category changed: they're hidden, so no calendar entry, timeline row or
 * deadline is drawn from them.
 */
export function caseDeadlineDates(caseDoc: Doc<"cases">): CaseDeadlineDates {
  if (!needsLaborCertification(caseDoc)) {
    return {
      i140FilingDate: caseDoc.i140FilingDate,
      i140ReceiptDate: caseDoc.i140ReceiptDate,
      i140ApprovalDate: caseDoc.i140ApprovalDate,
      i140DenialDate: caseDoc.i140DenialDate,
      ...filingNumbersOf({ ...caseDoc, caseNumber: undefined, eta9089CaseNumber: undefined }),
      // A PERM's recruitment facts, hidden with its dates.
      isProfessionalOccupation: false,
      additionalRecruitmentMethods: [],
    };
  }
  return {
    // PWD dates
    pwdFilingDate: caseDoc.pwdFilingDate,
    pwdDeterminationDate: caseDoc.pwdDeterminationDate,
    pwdExpirationDate: caseDoc.pwdExpirationDate,
    // DOL's request for information on the wage request, each day only when the case has it (perm/deadlines/pwdRfi.ts)
    ...pwdRfiFieldsOf(caseDoc),
    // Recruitment dates
    jobOrderStartDate: caseDoc.jobOrderStartDate,
    jobOrderEndDate: caseDoc.jobOrderEndDate,
    sundayAdFirstDate: caseDoc.sundayAdFirstDate,
    sundayAdSecondDate: caseDoc.sundayAdSecondDate,
    sundayAdSecondInJournal: caseDoc.sundayAdSecondInJournal,
    noSundayPaper: caseDoc.noSundayPaper,
    additionalRecruitmentStartDate: caseDoc.additionalRecruitmentStartDate,
    additionalRecruitmentEndDate: caseDoc.additionalRecruitmentEndDate,
    noticeOfFilingStartDate: caseDoc.noticeOfFilingStartDate,
    noticeOfFilingEndDate: caseDoc.noticeOfFilingEndDate,
    // ETA 9089 dates
    eta9089FilingDate: caseDoc.eta9089FilingDate,
    // DOL's audit letter and its answer, each day only when the case has it (perm/deadlines/auditAnswer.ts)
    ...auditFieldsOf(caseDoc),
    // The wage review and supervised recruitment, while their switch is on (lib/dolReviewSteps.ts)
    ...(dolReviewStepsOpen() ? dolReviewDaysOf(caseDoc) : {}),
    eta9089CertificationDate: caseDoc.eta9089CertificationDate,
    eta9089ExpirationDate: caseDoc.eta9089ExpirationDate,
    eta9089DenialDate: caseDoc.eta9089DenialDate,
    eta9089ReconsiderationDate: caseDoc.eta9089ReconsiderationDate,
    eta9089ReconsiderationDeniedDate: caseDoc.eta9089ReconsiderationDeniedDate,
    eta9089BalcaRequestDate: caseDoc.eta9089BalcaRequestDate,
    // I-140 dates
    i140FilingDate: caseDoc.i140FilingDate,
    i140ReceiptDate: caseDoc.i140ReceiptDate,
    i140ApprovalDate: caseDoc.i140ApprovalDate,
    i140DenialDate: caseDoc.i140DenialDate,
    // The numbers that say a filing was made when its day isn't typed (perm/filed.ts), each only when the case has it
    ...filingNumbersOf(caseDoc),
    // What the rules need besides the dates
    isProfessionalOccupation: caseDoc.isProfessionalOccupation,
    additionalRecruitmentMethods: caseDoc.additionalRecruitmentMethods,
    filingWindowOpens: caseDoc.filingWindowOpens,
    filingWindowCloses: caseDoc.filingWindowCloses,
    recruitmentWindowCloses: caseDoc.recruitmentWindowCloses,
  };
}

/** One case as the calendar query sends it. */
export function calendarCaseRow(caseDoc: Doc<"cases">) {
  return {
    id: caseDoc._id,
    employerName: caseDoc.employerName,
    beneficiaryIdentifier: caseDoc.beneficiaryIdentifier ?? "",
    ...givenNameOf(caseDoc),
    positionTitle: caseDoc.positionTitle,
    caseStatus: caseDoc.caseStatus,
    progressStatus: caseDoc.progressStatus,
    // Employment or family: a family case has no PERM or I-140 deadline (perm/deadlines). The preference category:
    // one that needs no labor certification has no PERM deadline either.
    caseBasis: caseDoc.caseBasis,
    ebCategory: caseDoc.ebCategory,
    ...caseDeadlineDates(caseDoc),
    // Where DOL's record puts a denied PERM, which can end its deadline (perm/calculators/denialReview.ts)
    ...dolReviewOf(caseDoc),
    ...caseGreenCardDates(caseDoc),
    ...caseI130Interview(caseDoc),
    // A decision after a filing was in (lib/laterDecisions.ts), on the app's own calendar alone
    ...laterDecisionsShown(caseDoc),
    // The person's own passport, I-94 and visa stamp, while their switch is on (lib/personalDocDates.ts)
    ...casePersonalDocDates(caseDoc),
    ...caseI539Dates(caseDoc),
    // An I-751 case's 90 days to file and its conditional card's end (perm/deadlines/i751Deadlines.ts)
    ...caseI751Dates(caseDoc),
    // Another form's appointment and the decision that ends it (lib/calendarEventExtractor.ts)
    ...(caseDoc.caseBasis === "other"
      ? { otherBiometricsDate: caseDoc.otherBiometricsDate, otherApprovalDate: caseDoc.otherApprovalDate, otherDenialDate: caseDoc.otherDenialDate }
      : {}),
    // A K-1 case's day of entry and wedding, on the app's own calendar alone (perm/deadlines/k1Deadlines.ts)
    ...k1FieldsOf(caseDoc),
    // What a naturalization case's first day to file is counted from (perm/deadlines/n400Deadlines.ts)
    ...caseN400Dates(caseDoc),
    // What an OPT case's days are drawn from (perm/deadlines/optDeadlines.ts)
    ...caseOptDates(caseDoc),
    // What a premium clock on a form other than the I-140 is drawn from (perm/calculators/casePremium.ts)
    ...casePremiumDates(caseDoc),
    // An H-1B or H-2 case's dates are its own fields (perm/workVisa.ts)
    ...workVisaFieldsOf(caseDoc),
    // RFI/RFE entries - default to empty arrays
    // Without a request its form's decision ended (perm/openRequests.ts)
    rfiEntries: dolRequestsLeft(caseDoc, caseDoc.rfiEntries ?? []),
    rfeEntries: requestsLeft(caseDoc, caseDoc.rfeEntries ?? []),
  };
}

/** One case as Google Calendar sync reads it. */
export function calendarSyncCase(caseDoc: Doc<"cases">): CaseDataForCalendar {
  const { pwdFilingDate: _filed, i140ReceiptDate: _receipt, i140ApprovalDate: _approved, i140DenialDate: _denied, ...dates } =
    caseDeadlineDates(caseDoc);
  return {
    _id: caseDoc._id as Id<"cases">,
    caseNumber: caseDoc.caseNumber,
    // Its names, without one that would tell whoever shares the calendar about an asylum, court, TPS or DACA case; the
    // name its owner gave it goes only while its switch is on (lib/calendarNames.ts).
    ...outsideNamesOf(caseDoc),
    caseStatus: caseDoc.caseStatus,
    progressStatus: caseDoc.progressStatus,
    deletedAt: caseDoc.deletedAt,
    ...dates,
    ...dolReviewOf(caseDoc),
    caseBasis: caseDoc.caseBasis,
    ebCategory: caseDoc.ebCategory,
    // The I-140's premium clock, for USCIS's premium day (perm/calculators/premiumClock.ts)
    i140PremiumProcessing: caseDoc.i140PremiumProcessing,
    i140I907ReceivedDate: caseDoc.i140I907ReceivedDate,
    i140ReceiptDate: caseDoc.i140ReceiptDate,
    i140ApprovalDate: caseDoc.i140ApprovalDate,
    i140DenialDate: caseDoc.i140DenialDate,
    i140Category: caseDoc.i140Category,
    // An H-1B or H-2 case's dates are its own fields (perm/workVisa.ts)
    ...workVisaFieldsOf(caseDoc),
    // The I-485's filing and the two cards' expiries, for the work permit and travel document dates
    // (perm/deadlines/renewalDeadlines.ts)
    i485FilingDate: caseDoc.i485FilingDate,
    i485ReceiptDate: caseDoc.i485ReceiptDate,
    eadExpirationDate: caseDoc.eadExpirationDate,
    apExpirationDate: caseDoc.apExpirationDate,
    // The person's own passport, I-94 and visa stamp while their switch is on, and the day they entered on the immigrant
    // visa, which ends them (perm/deadlines/personalDocDeadlines.ts)
    ...casePersonalDocDates(caseDoc),
    ...caseI539Dates(caseDoc),
    usEntryDate: caseDoc.usEntryDate,
    // An I-751 case's 90 days to file and its conditional card's end (perm/deadlines/i751Deadlines.ts)
    ...caseI751Dates(caseDoc),
    // Another form's appointment and the decision that ends it (lib/calendarEventExtractor.ts)
    ...(caseDoc.caseBasis === "other"
      ? { otherBiometricsDate: caseDoc.otherBiometricsDate, otherApprovalDate: caseDoc.otherApprovalDate, otherDenialDate: caseDoc.otherDenialDate }
      : {}),
    // What a naturalization case's first day to file is counted from (perm/deadlines/n400Deadlines.ts)
    ...caseN400Dates(caseDoc),
    // What an OPT case's days are drawn from (perm/deadlines/optDeadlines.ts)
    ...caseOptDates(caseDoc),
    // The green card's appointments, and the decisions that end them (and end the dates above)
    i485BiometricsDate: caseDoc.i485BiometricsDate,
    i485InterviewDate: caseDoc.i485InterviewDate,
    i485ApprovalDate: caseDoc.i485ApprovalDate,
    i485DenialDate: caseDoc.i485DenialDate,
    consularInterviewDate: caseDoc.consularInterviewDate,
    cardProducedDate: caseDoc.cardProducedDate,
    cardReceivedDate: caseDoc.cardReceivedDate,
    // An asylum case's appointments and an I-130's interview, with the decisions that end them: they leave for a calendar
    // outside the app only while their switch is on (lib/stepDetails.ts).
    ...(stepDetailsOpen()
      ? {
          asylumBiometricsDate: caseDoc.asylumBiometricsDate,
          asylumInterviewDate: caseDoc.asylumInterviewDate,
          asylumDecisionDate: caseDoc.asylumDecisionDate,
          i130InterviewDate: caseDoc.i130InterviewDate,
          i130ApprovalDate: caseDoc.i130ApprovalDate,
          i130DenialDate: caseDoc.i130DenialDate,
        }
      : {}),
    // An immigration court case's hearings (lib/courtHearings.ts): the calendar is one of their two uses.
    // Never what a hearing's adjournment did (lib/asylumCourt.ts): that's for the case's own page.
    courtHearings: caseDoc.courtHearings?.map(({ id, date, kind }) => ({ id, date, kind })),
    rfiEntries: caseDoc.rfiEntries && dolRequestsLeft(caseDoc, caseDoc.rfiEntries).map((entry) => ({
      id: entry.id,
      receivedDate: entry.receivedDate,
      responseDueDate: entry.responseDueDate,
      responseSubmittedDate: entry.responseSubmittedDate,
    })),
    rfeEntries: requestsLeft(caseDoc, caseDoc.rfeEntries ?? []).map((entry) => ({
      id: entry.id,
      receivedDate: entry.receivedDate,
      responseDueDate: entry.responseDueDate,
      responseSubmittedDate: entry.responseSubmittedDate,
      // An I-485's request never stops the I-140's premium clock (rfeForms.ts)
      ...(entry.form ? { form: entry.form } : {}),
      ...(entry.notice ? { notice: entry.notice } : {}),
    })),
    // The sample case is demo data: no events, so no calendar reminders.
    calendarSyncEnabled: caseDoc.isSample ? false : caseDoc.calendarSyncEnabled,
  };
}
