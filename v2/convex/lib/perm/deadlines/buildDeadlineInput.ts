/**
 * The one way to turn a case's raw dates into the input the deadline rules read.
 *
 * The filing window and recruitment window are derived dates. The server keeps
 * them on the case record; a page holding raw dates (a form, the calendar) has
 * to compute them. Before this existed, the next-up box computed them itself
 * and the calendar did not compute them at all, so the calendar could not ask
 * the deadline rules anything and kept its own idea of what was overdue.
 *
 * Empty strings and nulls count as "no date", the way a form holds them.
 *
 * @module
 */

import type { CaseDataForDeadlines } from "./types";
import {
  calculateFilingWindowFromCase,
  calculateRecruitmentWindowCloses,
  getFirstRecruitmentDate,
  getReadyToFileDate,
} from "../dates/filingWindow";
import { pwdFilingLimitFromCase } from "../dates/pwdValidity";
import { filingNumbersOf } from "../filed";
import { workVisaFieldsOf } from "../workVisa";
import { auditFieldsOf } from "./auditAnswer";
import { pwdRfiFieldsOf } from "./pwdRfi";
import { renewalFieldsOf } from "./renewalDeadlines";
import { personalDocFieldsOf } from "./personalDocDeadlines";
import { i751FieldsOf } from "./i751Deadlines";
import { k1FieldsOf } from "./k1Deadlines";
import { n400FieldsOf } from "./n400Deadlines";
import { optFieldsOf } from "./optDeadlines";
import { dolRequestsLeft, requestsLeft } from "../openRequests";
import { dolReviewDaysOf } from "../../dolReviewSteps";
import { premiumFieldsOf } from "../calculators/casePremium";
import { dolReviewOf } from "../calculators/denialReview";

/** Every field optional and nullable, the way case data arrives from a page. */
export type LooseDeadlineCaseData = {
  [K in keyof CaseDataForDeadlines]?: CaseDataForDeadlines[K] | null;
};

const date = (v: string | null | undefined): string | undefined => v || undefined;

/**
 * Build the deadline-rule input from case dates. The filing and recruitment
 * windows come from the case record when it carries them (the server stores
 * them on save) and are computed from the recruitment dates when it does not.
 */
export function buildDeadlineInput(c: LooseDeadlineCaseData): CaseDataForDeadlines {
  const recruitment = {
    sundayAdFirstDate: date(c.sundayAdFirstDate),
    sundayAdSecondDate: date(c.sundayAdSecondDate),
    ...(c.sundayAdSecondInJournal ? { sundayAdSecondInJournal: true } : {}),
    ...(c.noSundayPaper ? { noSundayPaper: true } : {}),
    jobOrderStartDate: date(c.jobOrderStartDate),
    jobOrderEndDate: date(c.jobOrderEndDate),
    noticeOfFilingStartDate: date(c.noticeOfFilingStartDate),
    noticeOfFilingEndDate: date(c.noticeOfFilingEndDate),
    additionalRecruitmentStartDate: date(c.additionalRecruitmentStartDate),
    additionalRecruitmentEndDate: date(c.additionalRecruitmentEndDate),
  };
  const pwdExpirationDate = date(c.pwdExpirationDate);
  const pwdDeterminationDate = date(c.pwdDeterminationDate);
  const isProfessionalOccupation = c.isProfessionalOccupation || undefined;
  const additionalRecruitmentMethods = c.additionalRecruitmentMethods || undefined;

  const firstRecruit = getFirstRecruitmentDate({ ...recruitment, isProfessionalOccupation, additionalRecruitmentMethods });
  // The PWD expiry caps the windows only while it still limits the case.
  const pwdLimit = pwdFilingLimitFromCase({
    ...recruitment,
    additionalRecruitmentMethods,
    pwdDeterminationDate,
    pwdExpirationDate,
    isProfessionalOccupation: !!isProfessionalOccupation,
  });
  const recruitWindow = firstRecruit ? calculateRecruitmentWindowCloses(firstRecruit, pwdLimit) : null;
  const filingWindow = calculateFilingWindowFromCase({
    ...recruitment,
    additionalRecruitmentMethods,
    pwdDeterminationDate,
    pwdExpirationDate,
    isProfessionalOccupation: !!isProfessionalOccupation,
  });
  const waitOver = date(c.filingWindowOpens) || filingWindow?.opens;

  return {
    _id: c._id || undefined,
    caseNumber: c.caseNumber || undefined,
    // The numbers that say a filing was made when its day isn't typed (filed.ts), each only when the case has it.
    ...filingNumbersOf(c),
    employerName: c.employerName || undefined,
    beneficiaryIdentifier: c.beneficiaryIdentifier || undefined,
    caseBasis: c.caseBasis || undefined,
    ebCategory: c.ebCategory || undefined,
    caseStatus: c.caseStatus || undefined,
    progressStatus: c.progressStatus || undefined,
    deletedAt: c.deletedAt ?? undefined,
    pwdExpirationDate,
    pwdDeterminationDate,
    // DOL's request for information on the wage request (pwdRfi.ts), each day only when the case has it.
    ...pwdRfiFieldsOf(c),
    eta9089FilingDate: date(c.eta9089FilingDate),
    // DOL's audit letter and its answer (auditAnswer.ts), each day only when the case has it.
    ...auditFieldsOf(c),
    eta9089CertificationDate: date(c.eta9089CertificationDate),
    eta9089ExpirationDate: date(c.eta9089ExpirationDate),
    eta9089DenialDate: date(c.eta9089DenialDate),
    eta9089ReconsiderationDate: date(c.eta9089ReconsiderationDate),
    eta9089ReconsiderationDeniedDate: date(c.eta9089ReconsiderationDeniedDate),
    eta9089BalcaRequestDate: date(c.eta9089BalcaRequestDate),
    ...dolReviewOf(c),
    i140FilingDate: date(c.i140FilingDate),
    // The I-140's premium clock (calculators/premiumClock.ts), each only when the case has it.
    ...(c.i140PremiumProcessing ? { i140PremiumProcessing: true } : {}),
    ...(date(c.i140I907ReceivedDate) ? { i140I907ReceivedDate: date(c.i140I907ReceivedDate) } : {}),
    ...(date(c.i140ReceiptDate) ? { i140ReceiptDate: date(c.i140ReceiptDate) } : {}),
    ...(date(c.i140ApprovalDate) ? { i140ApprovalDate: date(c.i140ApprovalDate) } : {}),
    ...(date(c.i140DenialDate) ? { i140DenialDate: date(c.i140DenialDate) } : {}),
    ...(c.i140Category ? { i140Category: c.i140Category } : {}),
    // Without a request its form's decision ended (../openRequests.ts): the rules below ask only for an answer.
    rfiEntries: c.rfiEntries ? dolRequestsLeft(c, c.rfiEntries) : undefined,
    rfeEntries: c.rfeEntries ? requestsLeft(c, c.rfeEntries) : undefined,
    ...recruitment,
    isProfessionalOccupation,
    additionalRecruitmentMethods,
    // The server keeps these on the case record, recomputed on every save, so a
    // stored value wins; a page holding only raw dates gets them computed.
    // The window's first day is the first one the filing can go in: a posting still up then holds it.
    filingWindowOpens: waitOver && getReadyToFileDate({ ...recruitment, isProfessionalOccupation, additionalRecruitmentMethods }, waitOver),
    filingWindowCloses: date(c.filingWindowCloses) || filingWindow?.closes,
    recruitmentWindowCloses: date(c.recruitmentWindowCloses) || recruitWindow?.closes,
    // An H-1B or H-2 case's kind and its own fields, each only when it has a value; nothing for a green card case.
    ...workVisaFieldsOf(c),
    // The I-485's filing and decision and the two cards' expiries (renewalDeadlines.ts), each only when it has a value.
    ...renewalFieldsOf(c),
    // The person's own passport, I-94 and visa stamp, and the days that make them a resident (personalDocDeadlines.ts).
    ...personalDocFieldsOf(c),
    // An I-751 case's receipt, filing day and conditional card's end (i751Deadlines.ts).
    ...i751FieldsOf(c),
    // A K-1 case's day of entry and wedding (k1Deadlines.ts); nothing for any other case.
    ...k1FieldsOf(c),
    // What a naturalization case's first day to file is counted from (n400Deadlines.ts); nothing for any other case.
    ...n400FieldsOf(c),
    // What an OPT case's days are drawn from (optDeadlines.ts); nothing for any other case.
    ...optFieldsOf(c),
    // What an O-1's, an H-1B's, an H-2B's or an OPT case's premium clock is drawn from (calculators/casePremium.ts).
    ...premiumFieldsOf(c),
    // A PERM's wage review and supervised recruitment (dolReviewDeadlines.ts), each day only when the case has it.
    ...dolReviewDaysOf(c),
  };
}
