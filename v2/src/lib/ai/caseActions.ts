/**
 * The chat's write actions, in one place.
 *
 * Every change the assistant can make goes through two steps here:
 *
 * 1. `prepareAction` turns what the model asked for into the exact arguments
 *    of the Convex mutation, checks them against the case as it is now (the
 *    PERM rules, the stage the dates support, an open RFI already there), and
 *    either answers the model with what's missing or returns a plan: the
 *    arguments, a line per change in plain words, and the case it applies to.
 * 2. `runAction` runs a plan's stored arguments and reads the case back, so the
 *    result says what was actually saved, never what was asked for.
 *
 * Auto mode prepares and runs at once; confirm mode prepares, records the plan
 * as a card (convex/chatConfirmations.ts), and the approval route runs the
 * stored plan. Both paths share this file, so they can't drift apart again.
 *
 * Oct 12 2026: the chat told a user a case update had saved when the stage it
 * reported was overwritten by the dates (cases.update recomputes the stage),
 * the archive tool deleted cases outright, list fields replaced the whole list,
 * and the wage went in as cents. Each is fixed below, with a test.
 */

import { duplicateParts, shownWorker, WORKER_PLACEHOLDER } from '@convex/lib/caseLabel';
import { BULK_CHANGE_BATCH, BULK_DELETE_BATCH, inBatches } from '@/lib/cases/bulkBatches';
import { createHash } from 'node:crypto';
import {
  EB_CATEGORY_LABELS,
  FAMILY_CASES_OPEN,
  GREEN_CARD_FIELD_LABELS,
  GREEN_CARD_PATH_LABELS,
  ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  isEbCategory,
  isGreenCardPath,
  caseBasisOf,
  PERSONAL_ONLY_BASES,
} from '@convex/lib/perm/greenCard';
import { countryName } from '@/lib/countries';
import { format, parseISO } from 'date-fns';
import { fetchMutation, fetchQuery } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import type { Id } from '@convex/_generated/dataModel';
import { calculateRFIDueDate, RFI_DUE_DAYS, firstStageOf, petitionFormOf } from '@/lib/perm';
import { dolRequestsLeft, requestsLeft } from '@convex/lib/perm/openRequests';
import { GREEN_CARD_RFE_FORMS, rfeEntriesOn, rfeFormsFor, rfeFormWords, withoutOwnFilingRequests, type RfeEntryForm } from '@convex/lib/perm/rfeForms';
import { LATER_DECISION_DAYS_CLOSED, LATER_DECISION_FIELDS, LATER_DECISION_LABELS, LATER_DECISIONS_OPEN, laterDecisionsRefused, type LaterDecisionKind } from '@convex/lib/laterDecisions';
import { isValidISODate } from '@convex/lib/dateValidation';
import { captureError } from '@/lib/sentry';
import {
  prepareChangeClientLink,
  prepareLinkFamilyCase,
  prepareRestoreCase,
  prepareSetBulletinAlert,
  runChangeClientLink,
  runLinkFamilyCase,
  runRestoreCase,
  runSetBulletinAlert,
} from './undoActions';
import { prepareAnswerSuggestedDate, prepareStartFamilyCase, runAnswerSuggestedDate, runStartFamilyCase } from './familyActions';
import { givesADay, holdsToday, meansToReplace } from './theirWords';
import { caseDeleteWarning, caseRestoreLine } from '@/lib/cases/deleteWarning';
import { DATE_RANGE_METHODS, SUB_ENTRY_METHODS } from '@convex/lib/perm/recruitment/methodCategories';
import { methodFirstDay } from '@convex/lib/perm/dates/pwdValidity';
import { formatCaseStatus, formatProgressStatus } from '@convex/lib/notificationHelpers';
import { caseTypeOf, CASE_TYPE_LABELS, fieldsOutsideKind, WORK_VISA_DATE_FIELDS, WORK_VISA_FIELD_LABELS, workVisaFieldLabel, type CaseType } from '@convex/lib/perm/workVisa';
import { DOCUMENT_CATEGORY_LABELS } from '@convex/lib/documents';
import { ROAD_KIND_FIXED, roadUnderWay } from '@convex/lib/ownRoad';
import { caseRecruitmentSteps, recruitmentStep, stepAsOnCase } from '@convex/lib/perm/recruitment/steps';
import { numbersIn } from '@/lib/cases/caseNumbersIn';
import { recruitmentMethodProblems } from '@/lib/forms/case-form-schema';
import { readDolRecord } from '@/lib/db/dolRecord';
import { dolCarriedFields, workVisaCaseFor } from '@/lib/dolCarried';
import { SETTING_WORDS, settingValue } from './settingWords';
import { editRequests, requestsReplaced } from './requestEdits';
import {
  badId,
  caseLabel,
  CONVEX_ID,
  NOT_CONFIRMED,
  notFound,
  orNull,
  outcome,
  readCase,
  readCaseOrUnreadable,
  unreadable,
  UNREADABLE,
  type ActionOutcome,
  type Answer,
  type Args,
  type CaseDoc,
  type Prepared,
  changeText,
  type ChangeLine,
} from './actionBase';
import {
  prepareAddReminderRecipient,
  prepareExportCases,
  prepareFollowCase,
  prepareFollowReceipt,
  prepareInviteClient,
  prepareRemoveReminderRecipient,
  runAddReminderRecipient,
  runExportCases,
  runFollowCase,
  runFollowReceipt,
  runInviteClient,
  runRemoveReminderRecipient,
} from './reachActions';
import type {
  ArchiveCaseInput,
  BulkArchiveCasesInput,
  BulkCalendarSyncInput,
  BulkDeleteCasesInput,
  BulkMarkCasesInput,
  BulkUpdateStatusInput,
  CreateCaseInput,
  CreateJobDescriptionTemplateInput,
  DeleteCaseInput,
  DeleteJobDescriptionTemplateInput,
  DeleteNotificationInput,
  MarkNotificationReadInput,
  ReopenCaseInput,
  SyncToCalendarInput,
  UnsyncFromCalendarInput,
  UpdateCaseInput,
  UpdateJobDescriptionTemplateInput,
  UpdateSettingsInput,
  AddCasesByNumberInput,
  SetRoadGoalInput,
  LabelDocumentInput,
  ExportCasesInput,
  FollowCaseInput,
  FollowReceiptInput,
  InviteInput,
  RemoveReminderRecipientInput,
  RestoreCaseInput,
  SetBulletinAlertInput,
  ChangeClientLinkInput,
  StartFamilyCaseInput,
  AnswerSuggestedDateInput,
  LinkFamilyCaseInput,
} from './tools';

export { caseLabel, type Prepared } from './actionBase';

// =============================================================================
// Words
// =============================================================================

/** What a value that isn't there is called. */
const NOTHING = 'nothing';

export function day(d: unknown): string {
  if (typeof d !== 'string' || d.length === 0) return NOTHING;
  try {
    return format(parseISO(d), 'MMM d, yyyy');
  } catch {
    return d;
  }
}

export function dollars(n: unknown): string {
  if (typeof n !== 'number' || !Number.isFinite(n)) return NOTHING;
  return `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
}

export function stageWords(caseStatus: string, progressStatus: string, petitionForm?: string): string {
  if (caseStatus === 'closed') return 'Closed';
  if (caseStatus === 'complete') return 'Complete, the green card arrived';
  return `${formatCaseStatus(caseStatus, petitionForm)}, ${formatProgressStatus(progressStatus).toLowerCase()}`;
}

const WORK_VISA_DATES: ReadonlySet<string> = new Set(WORK_VISA_DATE_FIELDS);

/** The stage in words, or null for an H-1B or H-2 case: it has no PERM stage, and its stored one says "PWD". */
function shownStage(c: { caseStatus: string; progressStatus: string; caseType?: CaseType | null }, petitionForm?: string): string | null {
  return caseTypeOf(c) === 'green-card' || c.caseStatus === 'closed' ? stageWords(c.caseStatus, c.progressStatus, petitionForm) : null;
}

/** An H-1B or H-2 case's details as the case stores them, or what to ask when one isn't a day or isn't this kind's. */
function workVisaArgs(details: readonly { field: string; value: string }[] | undefined, kind: CaseType): Args | Answer {
  const out: Args = {};
  const outside = new Set(fieldsOutsideKind(kind));
  for (const { field, value: said } of details ?? []) {
    const value = said.trim();
    const name = workVisaFieldLabel(field as keyof typeof WORK_VISA_FIELD_LABELS, kind);
    const ask = (message: string): Answer => ({ kind: 'answer', response: { needsInfo: true, changed: false, message } });
    if (!value) return ask(`What should ${name} be? To empty it, use clearFields.`);
    if (outside.has(field)) return ask(`${name} isn't kept on a case of this kind (${CASE_TYPE_LABELS[kind]}). Which case did the person mean?`);
    if (WORK_VISA_DATES.has(field) && !isValidISODate(value)) return ask(`${name} needs a real day, as YYYY-MM-DD.`);
    out[field] = value;
  }
  return out;
}

/** Field names in the words the case form uses. */
export const FIELD_LABELS: Record<string, string> = {
  ...WORK_VISA_FIELD_LABELS,
  caseType: 'Kind of case',
  i140I907ReceivedDate: 'Premium request received',
  retainedPriorityDate: 'Priority date kept from an earlier petition',
  employerName: 'Employer',
  beneficiaryIdentifier: 'Foreign worker',
  positionTitle: 'Position title',
  caseStatus: 'Stage',
  progressStatus: 'Progress',
  priorityLevel: 'Priority',
  isProfessionalOccupation: 'Professional occupation',
  isFavorite: 'Bookmarked',
  isPinned: 'Pinned',
  calendarSyncEnabled: 'Calendar sync',
  showOnTimeline: 'Show on timeline',
  caseNumber: 'DOL case number',
  internalCaseNumber: 'Internal case number',
  pwdCaseNumber: 'PWD case number',
  eta9089CaseNumber: 'ETA 9089 case number',
  i140ReceiptNumber: 'I-140 receipt number',
  pwdFilingDate: 'PWD filing date',
  pwdDeterminationDate: 'PWD determination date',
  pwdExpirationDate: 'PWD expiration date',
  pwdWageLevel: 'Wage level',
  pwdWageAmount: 'Wage',
  jobOrderStartDate: 'Job order start',
  jobOrderEndDate: 'Job order end',
  jobOrderState: 'Job order state',
  sundayAdFirstDate: 'First Sunday ad',
  sundayAdSecondDate: 'Second Sunday ad',
  sundayAdNewspaper: 'Sunday ad newspaper',
  sundayAdSecondInJournal: 'Second ad in a professional journal',
  sundayAdJournalName: 'Professional journal',
  noSundayPaper: 'No Sunday newspaper in the area',
  noticeOfFilingStartDate: 'Notice of filing start',
  noticeOfFilingEndDate: 'Notice of filing end',
  recruitmentApplicantsCount: 'Applicants',
  recruitmentNotes: 'Recruitment notes',
  recruitmentSummaryCustom: 'Recruitment summary',
  eta9089FilingDate: 'ETA 9089 filing date',
  eta9089AuditDate: 'Audit letter date',
  eta9089AuditDueDate: 'Audit answer due',
  eta9089AuditResponseDate: 'Audit answered',
  eta9089CertificationDate: 'ETA 9089 certification date',
  eta9089ExpirationDate: 'ETA 9089 expiration date',
  eta9089DenialDate: 'ETA 9089 denial date',
  eta9089ReconsiderationDate: 'Reconsideration requested',
  eta9089ReconsiderationDeniedDate: 'Reconsideration denied',
  eta9089BalcaRequestDate: 'BALCA review requested',
  i140FilingDate: 'I-140 filing date',
  i140ReceiptDate: 'I-140 receipt date',
  i140ApprovalDate: 'I-140 approval date',
  i140DenialDate: 'I-140 denial date',
  i140Category: 'I-140 category',
  i140PremiumProcessing: 'Premium processing',
  i140ServiceCenter: 'Service center',
  // Past the I-140: the names the case form uses (convex/lib/perm/greenCard.ts)
  ...GREEN_CARD_FIELD_LABELS,
  ...LATER_DECISION_LABELS,
  jobDescription: 'Job description',
  jobDescriptionPositionTitle: 'Job description title',
  employerFein: 'Employer FEIN',
  socCode: 'SOC code',
  socTitle: 'SOC title',
  additionalRecruitmentMethods: 'Recruitment methods',
  rfiEntries: 'RFI',
  rfeEntries: 'RFE',
  notes: 'Notes',
};

const RECRUITMENT_METHOD_WORDS: Record<string, string> = {
  local_newspaper: 'Local or ethnic newspaper ad',
  radio_ad: 'Radio ad',
  tv_ad: 'TV ad',
  job_fair: 'Job fair',
  campus_placement: 'Campus placement office',
  trade_organization: 'Trade or professional organization',
  private_employment_firm: 'Private employment firm',
  employee_referral: 'Employee referral program',
  employer_website: "Employer's website",
  job_website_ad: 'Job website ad',
  on_campus_recruitment: 'On-campus recruitment',
};

function valueWords(field: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return NOTHING;
  if (value === WORKER_PLACEHOLDER) return shownWorker(value);
  if (field === 'pwdWageAmount') return dollars(value);
  if (field === 'employerFein') return 'a new value';
  if (field === 'jobDescription') return `${String(value).length.toLocaleString('en-US')} characters`;
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (field.endsWith('Date') || WORK_VISA_DATES.has(field)) return day(value);
  if (field === 'caseType') return CASE_TYPE_LABELS[value as CaseType] ?? String(value);
  if (field === 'caseStatus') return formatCaseStatus(String(value));
  if (field === 'ebCategory' && isEbCategory(value)) return EB_CATEGORY_LABELS[value];
  if (field === 'greenCardPath' && isGreenCardPath(value)) return GREEN_CARD_PATH_LABELS[value];
  if ((field === 'countryOfBirth' || field === 'chargeabilityCountry') && typeof value === 'string') return countryName(value);
  if (field === 'progressStatus') return formatProgressStatus(String(value));
  return String(value);
}

/** One field's change, its old and new values in words. */
function changeLine(field: string, was: unknown, now: unknown, label = FIELD_LABELS[field] ?? field): ChangeLine {
  const before = valueWords(field, was);
  const after = valueWords(field, now);
  return { label, was: before === NOTHING ? null : before, now: after === NOTHING ? null : after };
}

/** The deadlines a save works out from the case's dates (convex/cases.ts workedOutDays), in the words a lawyer uses. */
const WORKED_OUT_LABELS = {
  pwdExpirationDate: 'Wage determination expires',
  recruitmentWindowCloses: 'Recruitment has to finish by',
  filingWindowOpens: 'ETA 9089 can be filed from',
  filingWindowCloses: 'ETA 9089 has to be filed by',
  eta9089ExpirationDate: 'I-140 has to be filed by',
} as const;
type WorkedOut = { [F in keyof typeof WORKED_OUT_LABELS]?: string | null };

/** The days that say a deadline's own step is behind the case: nothing is left to do by it. */
const PAST_I140 = ['i140FilingDate', 'i140ApprovalDate', 'i485FilingDate'];
const PAST_PERM = ['eta9089FilingDate', 'eta9089CertificationDate', ...PAST_I140];

/**
 * The deadlines a change moves that nobody typed, a line each. One that first appears once its step is done stays off:
 * an interview day on an I-485 would otherwise bring up a wage determination's expiry from years ago.
 */
function workedOutLines(was: WorkedOut, now: WorkedOut, typed: Args, dates: object): ChangeLine[] {
  const has = (fields: string[]) => fields.some((f) => Boolean((dates as Record<string, unknown>)[f]));
  return (Object.keys(WORKED_OUT_LABELS) as (keyof WorkedOut)[]).flatMap((f) => {
    if (typed[f] !== undefined || (was[f] || undefined) === (now[f] || undefined)) return [];
    if (!was[f] && has(f === 'eta9089ExpirationDate' ? PAST_I140 : PAST_PERM)) return [];
    return [changeLine(f, was[f], now[f], WORKED_OUT_LABELS[f])];
  });
}

function methodWords(m: { method: string; date: string; startDate?: string; endDate?: string; description?: string; subEntries?: { date: string }[] }): string {
  const name = RECRUITMENT_METHOD_WORDS[m.method] ?? m.method;
  const when = m.endDate
    ? `${day(m.startDate || m.date)} to ${day(m.endDate)}`
    : m.subEntries?.length
      ? m.subEntries.map((a) => day(a.date)).join(', ')
      : day(m.date);
  return `${name}${m.description ? ` (${m.description})` : ''}, ${when}`;
}

// =============================================================================
// Hashing (duplicate cards)
// =============================================================================

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Args)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Identifies a change: the same tool with the same arguments hashes the same.
 * Generated ids and timestamps inside new list items are left out, so asking
 * twice for the same note or RFI counts as the same change.
 */
export function hashAction(toolName: string, args: Args): string {
  const stable = JSON.parse(
    JSON.stringify(args, (key, v) => (key === 'id' && typeof v === 'string' && /^(rfi|rfe|note)_/.test(v) ? undefined : key === 'createdAt' ? undefined : v)),
  );
  return createHash('sha256').update(`${toolName}\n${canonical(stable)}`).digest('hex');
}

/** The validator's "[V-RULE] field: message" reduced to the message. */
function plainProblems(errors: string[]): string[] {
  return errors.map((e) => e.replace(/^\[[^\]]+\]\s*[^:]+:\s*/, ''));
}

/** The date that moves a case to a stage, for asking the person. */
export function dateNeededFor(caseStatus: string, progressStatus?: string, petitionForm = 'I-140'): string {
  switch (caseStatus) {
    case 'pwd':
      return progressStatus === 'filed' ? 'the PWD filing date' : 'no dates: a case with none starts at PWD';
    case 'recruitment':
      if (progressStatus === 'waiting_period') return 'every recruitment date (the 30-day wait after the last one is the waiting period)';
      return 'the PWD determination date';
    case 'eta9089':
      if (progressStatus === 'filed') return 'the ETA 9089 filing date';
      if (progressStatus === 'rfi_rfe') return 'the date the RFI was received';
      if (progressStatus === 'under_review') return 'the ETA 9089 denial date and the date reconsideration or BALCA review was requested';
      return 'the recruitment dates (recruitment done and the 30-day wait over)';
    case 'i140':
      if (progressStatus === 'filed') return `the ${petitionForm} filing date`;
      if (progressStatus === 'approved') return `the ${petitionForm} approval date`;
      if (progressStatus === 'rfi_rfe') return 'the date the RFE was received';
      return 'the ETA 9089 certification date';
    case 'i485':
      if (progressStatus === 'approved') return 'the I-485 approval date, or the date the card was produced';
      if (progressStatus === 'under_review') return 'the I-485 interview date';
      if (progressStatus === 'filed') return 'the I-485 filing date';
      return `the adjustment path chosen (greenCardPath adjustment) with the ${petitionForm} approved`;
    case 'consular':
      if (progressStatus === 'approved') return 'the date the card was produced';
      if (progressStatus === 'under_review') return 'the consular interview date';
      if (progressStatus === 'filed') return 'the DS-260 submitted date';
      return `the National Visa Center case date, or the consular path chosen with the ${petitionForm} approved`;
    case 'complete':
      return 'the date the green card arrived';
    case 'closed':
      return 'nothing: closing a case is archiveCase';
    default:
      return 'the date for that step';
  }
}

// =============================================================================
// updateCase
// =============================================================================

const SCALAR_UPDATE_FIELDS = [
  'employerName',
  'positionTitle',
  'priorityLevel',
  'isProfessionalOccupation',
  'isFavorite',
  'isPinned',
  'calendarSyncEnabled',
  'showOnTimeline',
  'caseNumber',
  'internalCaseNumber',
  'pwdCaseNumber',
  'eta9089CaseNumber',
  'i140ReceiptNumber',
  'pwdFilingDate',
  'pwdDeterminationDate',
  'pwdExpirationDate',
  'pwdWageLevel',
  'pwdWageAmount',
  'jobOrderStartDate',
  'jobOrderEndDate',
  'jobOrderState',
  'sundayAdFirstDate',
  'sundayAdSecondDate',
  'sundayAdNewspaper',
  'sundayAdSecondInJournal',
  'sundayAdJournalName',
  'noSundayPaper',
  'noticeOfFilingStartDate',
  'noticeOfFilingEndDate',
  'recruitmentApplicantsCount',
  'recruitmentNotes',
  'recruitmentSummaryCustom',
  'eta9089FilingDate',
  'eta9089AuditDate',
  'eta9089AuditDueDate',
  'eta9089AuditResponseDate',
  'eta9089CertificationDate',
  'eta9089ExpirationDate',
  'eta9089DenialDate',
  'eta9089ReconsiderationDate',
  'eta9089ReconsiderationDeniedDate',
  'eta9089BalcaRequestDate',
  'i140FilingDate',
  'i140ReceiptDate',
  'i140ApprovalDate',
  'i140DenialDate',
  'i140Category',
  'i140PremiumProcessing',
  'i140ServiceCenter',
  'i140I907ReceivedDate',
  'retainedPriorityDate',
  'h1bRecapturedDays',
  'jobDescription',
  'jobDescriptionPositionTitle',
  'employerFein',
  'socCode',
  'socTitle',
  // A family case's I-130 and past the I-140 (its basis is chosen once, when the case is made)
  ...ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  'greenCardPath',
  'ebCategory',
  'familyCategory',
  ...LATER_DECISION_FIELDS,
] as const;

function newEntryId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

const isRangeMethod = (method: string) => (DATE_RANGE_METHODS as readonly string[]).includes(method);
const isAiringMethod = (method: string) => (SUB_ENTRY_METHODS as readonly string[]).includes(method);

/**
 * A recruitment method the way the case form stores it: a posting that runs
 * over a period (job website, employer website, private firm) keeps its dates
 * in startDate and endDate, a radio or TV ad keeps its airings in subEntries,
 * both with `date` empty; every other method has one date.
 */
export function toStoredMethod(m: { method: string; date: string; endDate?: string; description?: string }) {
  if (isRangeMethod(m.method)) {
    return { method: m.method, date: '', description: m.description ?? '', startDate: m.date, endDate: m.endDate ?? m.date };
  }
  if (isAiringMethod(m.method)) {
    return { method: m.method, date: '', description: m.description ?? '', subEntries: [{ date: m.date, ...(m.description ? { description: m.description } : {}) }] };
  }
  return { method: m.method, date: m.date, ...(m.description ? { description: m.description } : {}) };
}

const methodStart = (x: StoredMethod) => methodFirstDay(x) ?? '';

type StoredMethod = Parameters<typeof methodFirstDay>[0] & { method: string };
type Airings = { date: string; description?: string }[];
const airingsOf = (x: StoredMethod) => (x as { subEntries?: Airings }).subEntries ?? [];

/** Said beside an RFI's due day past the usual 30 days, so a mistyped one is caught before it's saved. */
const lateNote = (received: string, due: string) =>
  due > calculateRFIDueDate(received) ? ` (more than ${RFI_DUE_DAYS} days after it was received: check it against DOL's letter)` : '';

/**
 * Said of a day the assistant never reads or writes: it's kept for the person alone on a case whose kind is their own
 * business. It names no kind of case and never says whether a day is already there.
 */
export const ENTERED_ON_THE_CASE_PAGE =
  "Days like that one can't be read or saved from here on this case, and nothing here says whether one is saved. The person can enter it on the case's own page, in the step it belongs to. Nothing was changed.";

/** Why a later decision (convex/lib/laterDecisions.ts) can't be set or emptied from the chat, or null. */
function laterDecisionRefusal(params: UpdateCaseInput, current: CaseDoc): string | null {
  const cleared: readonly string[] = params.clearFields ?? [];
  if (!LATER_DECISION_FIELDS.some((f) => params[f] !== undefined || cleared.includes(f))) return null;
  if (!LATER_DECISIONS_OPEN) return LATER_DECISION_DAYS_CLOSED;
  if (PERSONAL_ONLY_BASES.has(caseBasisOf(current))) return ENTERED_ON_THE_CASE_PAGE;
  const kind: LaterDecisionKind = { caseType: current.caseType, caseBasis: current.caseBasis, ebCategory: params.ebCategory ?? current.ebCategory };
  return laterDecisionsRefused(params, true, kind, current);
}

/** Marks the newest open request answered on `on`; with none open, corrects the day of the newest answered one. */
function answerRequest(
  kind: 'RFI' | 'RFE',
  entries: { receivedDate: string; responseSubmittedDate?: string }[],
  on: string,
): { ask: string } | { line: string } {
  const newest = [...entries].sort((a, b) => b.receivedDate.localeCompare(a.receivedDate));
  const e = newest.find((x) => !x.responseSubmittedDate) ?? newest[0];
  if (!e) return { ask: `This case has no ${kind} to mark answered.` };
  if (on < e.receivedDate) return { ask: `The ${kind} response date is before the ${kind} was received.` };
  if (e.responseSubmittedDate === on) return { ask: `The ${kind} received ${day(e.receivedDate)} already shows as answered ${day(on)}.` };
  const line = `${kind} received ${day(e.receivedDate)}: answered ${e.responseSubmittedDate ? `${day(e.responseSubmittedDate)} to ` : ''}${day(on)}`;
  e.responseSubmittedDate = on;
  return { line };
}

/**
 * The mutation arguments and plain-words changes for an update, before the
 * stage and rule checks. Exported for tests; `prepareUpdateCase` is the entry.
 */
export function buildCaseUpdate(
  params: UpdateCaseInput,
  current: CaseDoc,
  now: number = Date.now(),
): { args: Args; changes: ChangeLine[] } | Answer {
  const args: Args = { id: current._id };
  const changes: ChangeLine[] = [];
  const cur = current as unknown as Args;
  const p = params as unknown as Args;

  const ask = (message: string): Answer => ({ kind: 'answer', response: { needsInfo: true, message, changed: false } });

  const refused = laterDecisionRefusal(params, current);
  if (refused) return ask(refused);

  for (const field of SCALAR_UPDATE_FIELDS) {
    const value = p[field];
    if (value === undefined) continue;
    if (value === cur[field]) continue;
    args[field] = value;
    changes.push(changeLine(field, cur[field], value));
  }
  if (params.foreignWorkerId !== undefined && params.foreignWorkerId !== current.beneficiaryIdentifier) {
    args.beneficiaryIdentifier = params.foreignWorkerId;
    changes.push(changeLine('beneficiaryIdentifier', current.beneficiaryIdentifier, params.foreignWorkerId, 'Foreign worker'));
  }

  const visa = workVisaArgs(params.workVisaDetails, caseTypeOf(current));
  if ('kind' in visa) return visa as unknown as Answer;
  for (const [field, value] of Object.entries(visa)) {
    if (value === cur[field]) continue;
    args[field] = value;
    changes.push(changeLine(field, cur[field], value));
  }

  for (const field of params.clearFields ?? []) {
    if (args[field] !== undefined) return ask(`${FIELD_LABELS[field] ?? field} was both set and cleared. Which did the person mean?`);
    if (cur[field] === undefined || cur[field] === null || cur[field] === '') continue;
    args[field] = null;
    changes.push(changeLine(field, cur[field], null));
  }

  // Recruitment methods: remove, then add, never replace the list.
  if (params.addRecruitmentMethods?.length || params.removeRecruitmentMethods?.length) {
    const list = [...(current.additionalRecruitmentMethods ?? [])];
    let changed = false;
    for (const r of params.removeRecruitmentMethods ?? []) {
      const i = list.findIndex((m) => m.method === r.method && (methodStart(m) === r.date || airingsOf(m).some((a) => a.date === r.date)));
      if (i < 0) return ask(`There's no ${RECRUITMENT_METHOD_WORDS[r.method] ?? r.method} on ${day(r.date)} on this case to remove.`);
      const left = airingsOf(list[i]!).filter((a) => a.date !== r.date);
      if (left.length > 0) {
        list[i] = { ...list[i]!, subEntries: left };
        changes.push(`Remove recruitment method: ${methodWords({ method: r.method, date: r.date })}`);
      } else {
        const [gone] = list.splice(i, 1);
        changes.push(`Remove recruitment method: ${methodWords(gone!)}`);
      }
      changed = true;
    }
    for (const m of params.addRecruitmentMethods ?? []) {
      const name = RECRUITMENT_METHOD_WORDS[m.method] ?? m.method;
      if (isRangeMethod(m.method) && !m.endDate) return ask(`When did the ${name} posting end? It runs over a period, so it needs a start and an end date.`);
      if (m.endDate && m.endDate < m.date) return ask(`The ${name} ends before it starts.`);
      const stored = toStoredMethod(m);
      // A second airing of an ad already there joins it, as in the form.
      const same = isAiringMethod(m.method) ? list.findIndex((x) => x.method === m.method) : -1;
      if (same >= 0) {
        if (airingsOf(list[same]!).some((a) => a.date === m.date)) continue;
        list[same] = { ...list[same]!, subEntries: [...airingsOf(list[same]!), ...airingsOf(stored as StoredMethod)] };
      } else {
        if (list.some((x) => x.method === m.method && methodStart(x) === m.date)) continue;
        list.push(stored);
      }
      changes.push(`Add recruitment method: ${methodWords(stored)}`);
      changed = true;
    }
    if (changed) args.additionalRecruitmentMethods = list;
  }

  // Requests taken off, and answered days taken back, first: a wrong one can go as the right one is added.
  if (params.removeRequests?.length || params.clearRequestAnswers?.length) {
    const edit = editRequests(current, params.removeRequests ?? [], params.clearRequestAnswers ?? [], caseBasisOf(current), petitionFormOf(current));
    if ('ask' in edit) return ask(edit.ask);
    const { changes: lines, ...lists } = edit;
    Object.assign(args, lists);
    changes.push(...lines);
  }

  // RFI: set the open one's due day, answer it, then add a new one. One open RFI at a time.
  if (params.addRfi || params.rfiResponseDueDate || params.rfiResponseSubmittedDate) {
    const list = ((args.rfiEntries ?? current.rfiEntries ?? []) as NonNullable<CaseDoc['rfiEntries']>).map((e) => ({ ...e }));
    if (params.rfiResponseDueDate) {
      const open = list.filter((e) => !e.responseSubmittedDate).sort((a, b) => b.receivedDate.localeCompare(a.receivedDate))[0];
      if (!open) return ask('This case has no open RFI to set a due date on.');
      if (params.rfiResponseDueDate <= open.receivedDate) return ask(`The RFI's due date has to be after the day it was received, ${day(open.receivedDate)}.`);
      if (params.rfiResponseDueDate !== open.responseDueDate) {
        changes.push({ label: `RFI received ${day(open.receivedDate)}: response due`, was: day(open.responseDueDate), now: `${day(params.rfiResponseDueDate)}${lateNote(open.receivedDate, params.rfiResponseDueDate)}` });
        open.responseDueDate = params.rfiResponseDueDate;
      }
    }
    if (params.rfiResponseSubmittedDate) {
      const answer = answerRequest('RFI', list, params.rfiResponseSubmittedDate);
      if ('ask' in answer) return ask(answer.ask);
      changes.push(answer.line);
    }
    if (params.addRfi) {
      // One its form's decision ended doesn't stand in the way (openRequests.ts), nor does adding an answered one.
      const stillOpen = params.addRfi.answeredDate ? undefined : dolRequestsLeft(current, list).find((e) => !e.responseSubmittedDate);
      if (stillOpen) {
        return ask(`This case already has an open RFI, received ${day(stillOpen.receivedDate)}. Ask whether it was answered (rfiResponseSubmittedDate) before adding another.`);
      }
      const due = params.addRfi.responseDueDate ?? calculateRFIDueDate(params.addRfi.receivedDate);
      if (due <= params.addRfi.receivedDate) return ask("The RFI's due date has to be after the day it was received.");
      if (params.addRfi.answeredDate && params.addRfi.answeredDate < params.addRfi.receivedDate) return ask('The RFI response date is before the RFI was received.');
      list.push({
        id: newEntryId('rfi'),
        receivedDate: params.addRfi.receivedDate,
        responseDueDate: due,
        ...(params.addRfi.title ? { title: params.addRfi.title } : {}),
        ...(params.addRfi.description ? { description: params.addRfi.description } : {}),
        ...(params.addRfi.answeredDate ? { responseSubmittedDate: params.addRfi.answeredDate } : {}),
        createdAt: now,
      });
      changes.push(`Add RFI received ${day(params.addRfi.receivedDate)}, response due ${day(due)}${params.addRfi.answeredDate ? `, answered ${day(params.addRfi.answeredDate)}` : ''}${lateNote(params.addRfi.receivedDate, due)}`);
    }
    args.rfiEntries = list;
  }

  // RFE: the same, with the due date from the USCIS notice.
  if (params.addRfe || params.rfeResponseSubmittedDate) {
    const list = ((args.rfeEntries ?? current.rfeEntries ?? []) as NonNullable<CaseDoc['rfeEntries']>).map((e) => ({ ...e }));
    // Each request belongs to its form: one naming none is the I-140's (convex/lib/perm/rfeForms.ts).
    // A green card case's forms, or an H-1B's or H-2's petition: a request on any other form isn't this case's.
    // On a case whose kind is the person's own business, the green card's forms alone, so no answer names its filing.
    const own = PERSONAL_ONLY_BASES.has(caseBasisOf(current)) ? GREEN_CARD_RFE_FORMS : rfeFormsFor(current);
    const petition = petitionFormOf(current);
    if (params.rfeForm && !own.includes(params.rfeForm)) {
      return ask(`This case can't have an RFE on the ${rfeFormWords(params.rfeForm, petition)}. It can have one on ${own.map((f) => `the ${rfeFormWords(f, petition)}`).join(' or ')}.`);
    }
    // Never a request the assistant doesn't read (rfeForms.ts), by name or by change.
    const readable = () => withoutOwnFilingRequests(caseBasisOf(current), list);
    const openOn = (form: RfeEntryForm) => rfeEntriesOn(readable(), form).filter((e) => !e.responseSubmittedDate);
    if (params.rfeResponseSubmittedDate) {
      const forms = params.rfeForm ? [params.rfeForm] : own.filter((f) => openOn(f).length > 0);
      if (forms.length > 1) return ask(`This case has an open RFE on each of these: ${forms.map((f) => `the ${rfeFormWords(f, petition)}`).join(', ')}. Ask which was answered (rfeForm).`);
      const answer = answerRequest('RFE', forms.length === 1 ? rfeEntriesOn(readable(), forms[0]!) : readable(), params.rfeResponseSubmittedDate);
      if ('ask' in answer) return ask(answer.ask);
      changes.push(answer.line);
    }
    if (params.addRfe) {
      const form: RfeEntryForm = params.rfeForm ?? own[0]!;
      const stillOpen = params.addRfe.answeredDate ? undefined : requestsLeft(current, openOn(form))[0];
      if (stillOpen) {
        return ask(`This case already has an open ${form} RFE, received ${day(stillOpen.receivedDate)}. Ask whether it was answered (rfeResponseSubmittedDate) before adding another.`);
      }
      if (params.addRfe.responseDueDate < params.addRfe.receivedDate) return ask('The RFE due date is before it was received.');
      if (params.addRfe.answeredDate && params.addRfe.answeredDate < params.addRfe.receivedDate) return ask('The RFE response date is before the RFE was received.');
      list.push({
        id: newEntryId('rfe'),
        receivedDate: params.addRfe.receivedDate,
        responseDueDate: params.addRfe.responseDueDate,
        ...(params.addRfe.title ? { title: params.addRfe.title } : {}),
        ...(params.addRfe.description ? { description: params.addRfe.description } : {}),
        ...(params.addRfe.answeredDate ? { responseSubmittedDate: params.addRfe.answeredDate } : {}),
        ...(form === 'I-140' ? {} : { form }),
        createdAt: now,
      });
      changes.push(`Add RFE received ${day(params.addRfe.receivedDate)}, response due ${day(params.addRfe.responseDueDate)}${params.addRfe.answeredDate ? `, answered ${day(params.addRfe.answeredDate)}` : ''}`);
    }
    args.rfeEntries = list;
  }

  // Notes: add one, or mark existing ones done or deleted.
  if (params.addNote || params.noteChanges?.length) {
    const list = (current.notes ?? []).map((n) => ({ ...n }));
    for (const ch of params.noteChanges ?? []) {
      const note = list.find((n) => n.id === ch.id);
      if (!note) return ask(`There's no note with id ${ch.id} on this case.`);
      if (note.status === ch.status) continue;
      note.status = ch.status;
      changes.push(`Note "${note.content.slice(0, 60)}": ${ch.status === 'done' ? 'done' : ch.status === 'deleted' ? 'deleted' : 'open again'}`);
    }
    if (params.addNote) {
      list.push({
        id: newEntryId('note'),
        content: params.addNote.content,
        createdAt: now,
        status: 'pending',
        ...(params.addNote.priority ? { priority: params.addNote.priority } : {}),
        ...(params.addNote.category ? { category: params.addNote.category } : {}),
        ...(params.addNote.dueDate ? { dueDate: params.addNote.dueDate } : {}),
      });
      changes.push(`Add note: "${params.addNote.content.slice(0, 80)}"${params.addNote.dueDate ? `, due ${day(params.addNote.dueDate)}` : ''}`);
    }
    args.notes = list;
  }

  // The stage set by hand, or handed back to the dates.
  if (params.setStageByHand) {
    if (!params.caseStatus && !params.progressStatus) return ask('Setting the stage by hand needs the stage. Which stage?');
    if (params.caseStatus === 'closed') return ask('To close a case use archiveCase.');
    args.caseStatus = params.caseStatus ?? current.caseStatus;
    args.progressStatus = params.progressStatus ?? current.progressStatus;
    args.progressStatusOverride = true;
  } else if (params.stageFollowsDates && current.progressStatusOverride) {
    args.progressStatusOverride = false;
    changes.push('Stage: follows the dates again');
  }

  return { args, changes };
}

/** The cards that are renewed, each new one approved on a day of its own. */
const RENEWED_CARDS: ReadonlySet<string> = new Set(['eadApprovalDate', 'apApprovalDate']);

/** Asks before one approval day takes another's place when the words only tell of an approval: it may be a second card. */
function approvedAlready(params: UpdateCaseInput, current: CaseDoc, newest: string): Answer | null {
  if (!newest.trim() || meansToReplace(newest)) return null;
  for (const field of SCALAR_UPDATE_FIELDS) {
    const [asked, saved] = [(params as Args)[field], (current as unknown as Args)[field]];
    if (!field.endsWith('ApprovalDate') || !asked || !saved || asked === saved) continue;
    return {
      kind: 'answer',
      response: {
        changed: false,
        needsInfo: true,
        message:
          `Nothing was changed: the case already holds ${FIELD_LABELS[field] ?? field} with the day ${day(saved)}. Say that saved day on its own first ("Your case already shows ... on ${day(saved)}"), then ask whether ${day(asked)} corrects it or ` +
          `${RENEWED_CARDS.has(field) ? "is a renewal's new card (then ask for the new card's last day too)" : 'is for another filing'}.`,
      },
    };
  }
  return null;
}

/** `newest` is the person's newest message. */
export async function prepareUpdateCase(params: UpdateCaseInput, token: string, newest = ''): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const current = await readCaseOrUnreadable(params.caseId, token);
  if (current === UNREADABLE) return unreadable();
  if (!current) return notFound();
  if (params.caseStatus === 'closed' && !params.setStageByHand) {
    return {
      kind: 'answer',
      response: { needsInfo: true, changed: false, message: 'Closing a case is archiveCase, not updateCase.' },
    };
  }

  const again = approvedAlready(params, current, newest);
  if (again) return again;

  const built = buildCaseUpdate(params, current);
  if ('kind' in built) return built;
  let { args } = built;
  const { changes } = built;

  const asksForStage = params.caseStatus !== undefined || params.progressStatus !== undefined;
  const wrongKind = outsideKindRefusal(args, caseTypeOf(current));
  if (wrongKind) return wrongKind;
  const lateStep = args.additionalRecruitmentMethods
    ? methodRefusal({ ...(current as unknown as Args), ...args }, current.additionalRecruitmentMethods ?? [])
    : null;
  if (lateStep) return lateStep;
  if (asksForStage && caseTypeOf(current) !== 'green-card') {
    return {
      kind: 'answer',
      response: { needsInfo: true, changed: false, message: `Nothing was changed. A case of this kind (${CASE_TYPE_LABELS[caseTypeOf(current)]}) has no PERM stage. Close it with archiveCase, or save the date that moves it.` },
    };
  }

  // A case whose stage was already set by hand: a stage request keeps it by hand.
  if (asksForStage && !params.setStageByHand && current.progressStatusOverride && params.stageFollowsDates !== true) {
    args = {
      ...args,
      caseStatus: params.caseStatus ?? current.caseStatus,
      progressStatus: params.progressStatus ?? current.progressStatus,
    };
  }

  const changesSomething = Object.keys(args).some((k) => k !== 'id');
  if (!changesSomething && !asksForStage) {
    return {
      kind: 'answer',
      response: { changed: false, message: 'Nothing to change: the case already has these values.' },
    };
  }

  let preview: { valid: boolean; errors: string[]; caseStatus: string; progressStatus: string; stageFollowsDates: boolean; workedOut?: WorkedOut };
  try {
    preview = await fetchQuery(api.cases.previewUpdate, args as Parameters<typeof fetchQuery<typeof api.cases.previewUpdate>>[1], { token });
  } catch (error) {
    return {
      kind: 'answer',
      response: {
        error: "The change couldn't be checked, so it wasn't made.",
        suggestion: error instanceof Error ? error.message : 'Try again.',
      },
    };
  }

  // A day it can't read is never described, not even by the rule it breaks (laterDecisionRefusal).
  if (!preview.valid && PERSONAL_ONLY_BASES.has(caseBasisOf(current)) && preview.errors.some((e) => e.startsWith('[V-LDC-'))) {
    return { kind: 'answer', response: { changed: false, error: "This date doesn't fit with what's on the case, so it wasn't saved. The case's own page says why when it's entered there." } };
  }
  if (!preview.valid) {
    return {
      kind: 'answer',
      response: {
        changed: false,
        error: "This change breaks a PERM rule, so it wasn't made.",
        problems: plainProblems(preview.errors),
        suggestion: 'Tell the person what the rule says and ask which date is right.',
      },
    };
  }

  // The petition's own form once the change is made: the change can set or clear the category that names it.
  const formAfter = petitionFormOf({ ...current, ...args } as typeof current);

  // The stage asked for must be the stage the dates give, unless set by hand.
  if (asksForStage && !params.setStageByHand && preview.stageFollowsDates) {
    const wantCase = params.caseStatus ?? preview.caseStatus;
    const wantProgress = params.progressStatus ?? preview.progressStatus;
    if (wantCase !== preview.caseStatus || wantProgress !== preview.progressStatus) {
      return {
        kind: 'answer',
        response: {
          needsInfo: true,
          changed: false,
          stageNow: stageWords(current.caseStatus, current.progressStatus, petitionFormOf(current)),
          stageTheDatesGive: stageWords(preview.caseStatus, preview.progressStatus, formAfter),
          message:
            `Nothing was changed. The stage follows the case's dates, and with ${changesSomething ? 'this change' : 'its dates'} the case is at ` +
            `${stageWords(preview.caseStatus, preview.progressStatus, formAfter)}. To show ${stageWords(wantCase, wantProgress, formAfter)}, ` +
            `I need ${dateNeededFor(wantCase, wantProgress, formAfter)}. Ask the person for it (never assume today). ` +
            'If they want the stage set by hand without the date, call updateCase again with setStageByHand: true.',
        },
      };
    }
    if (!changesSomething) {
      return {
        kind: 'answer',
        response: { changed: false, message: `The case is already at ${stageWords(preview.caseStatus, preview.progressStatus, formAfter)}.` },
      };
    }
  }

  if (preview.caseStatus !== current.caseStatus || preview.progressStatus !== current.progressStatus) {
    changes.push({
      label: 'Stage',
      was: stageWords(current.caseStatus, current.progressStatus, petitionFormOf(current)),
      now: `${stageWords(preview.caseStatus, preview.progressStatus, formAfter)}${preview.stageFollowsDates ? '' : ' (set by hand)'}`,
    });
  }
  if (preview.workedOut) changes.push(...workedOutLines(current, preview.workedOut, args, { ...current, ...args }));

  return {
    kind: 'plan',
    toolName: 'updateCase',
    args,
    description: `Update ${caseLabel(current)}`,
    changes,
    caseId: current._id,
    caseUpdatedAt: current.updatedAt,
    // A request taken off takes its deadline with it, so it asks even in auto mode.
    ...(params.removeRequests?.length
      ? { warning: 'A removed request takes its deadline and reminders with it.', permissionType: 'destructive' as const }
      : params.clearRequestAnswers?.length
        ? { warning: 'An open request brings its deadline and reminders back.', permissionType: 'destructive' as const }
        : {}),
  };
}

/** A stored list comes back with each entry's fields in another order, which isn't a difference. */
const inOrder = (_key: string, v: unknown): unknown =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b))) : v;

function sameValue(a: unknown, b: unknown): boolean {
  if (a === null || a === '') a = undefined;
  if (b === null || b === '') b = undefined;
  if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a ?? [], inOrder) === JSON.stringify(b ?? [], inOrder);
  return a === b;
}

async function runUpdateCase(args: Args, token: string): Promise<ActionOutcome> {
  const id = args.id as string;
  const before = await readCase(id, token).catch(orNull('readCaseLabel'));
  await fetchMutation(api.cases.update, args as Parameters<typeof fetchMutation<typeof api.cases.update>>[1], { token });
  const after = await readCaseOrUnreadable(id, token).then((c) => (c === UNREADABLE ? null : c));
  if (!after) {
    const message = "The update ran, but the case couldn't be read back to confirm it. Open the case to check.";
    return { ok: false, result: { success: false, caseId: id, message }, summary: message };
  }
  const saved: string[] = [];
  const notSaved: string[] = [];
  const got = after as unknown as Args;
  for (const [field, sent] of Object.entries(args)) {
    if (field === 'id' || field === 'progressStatusOverride') continue;
    if (field === 'caseStatus' || field === 'progressStatus') continue;
    const label = FIELD_LABELS[field] ?? field;
    if (sameValue(got[field], sent)) {
      if (Array.isArray(sent)) saved.push(label);
      else saved.push(`${label}: ${valueWords(field, got[field])}`);
    } else {
      notSaved.push(`${label} (asked for ${Array.isArray(sent) ? 'a change' : valueWords(field, sent)}, the case has ${Array.isArray(got[field]) ? 'something else' : valueWords(field, got[field])})`);
    }
  }
  if (args.caseStatus !== undefined && (after.caseStatus !== args.caseStatus || after.progressStatus !== args.progressStatus)) {
    notSaved.push(`Stage (asked for ${stageWords(String(args.caseStatus), String(args.progressStatus), petitionFormOf(after))})`);
  }
  const stage = shownStage(after, petitionFormOf(after));
  const stageMoved = before ? before.caseStatus !== after.caseStatus || before.progressStatus !== after.progressStatus : false;
  const label = caseLabel(after);
  const workedOut = before ? workedOutLines(before, after, args, after) : [];
  const replaced = before ? requestsReplaced(before, after, caseBasisOf(after), petitionFormOf(after)) : [];
  const message =
    `${notSaved.length === 0 ? 'Saved' : 'Partly saved'} on ${label}. ` +
    (replaced.length ? `${replaced.join('; ')}. ` : '') +
    (saved.length ? `${saved.join('; ')}. ` : '') +
    (workedOut.length ? `Worked out from the dates: ${workedOut.map(changeText).join('; ')}. ` : '') +
    (stage ? `Stage ${stageMoved ? 'now' : 'still'}: ${stage}${after.progressStatusOverride ? ' (set by hand)' : ''}.` : '').trim() +
    (notSaved.length ? ` Not saved: ${notSaved.join('; ')}.` : '');
  return {
    ok: notSaved.length === 0,
    result: {
      success: notSaved.length === 0,
      caseId: id,
      action: 'case_updated',
      saved,
      notSaved,
      ...(workedOut.length ? { workedOut: workedOut.map(changeText) } : {}),
      ...(stage ? { stage } : {}),
      stageSetByHand: Boolean(after.progressStatusOverride),
      ...(replaced.length ? { replaced } : {}),
      message,
    },
    summary: message,
  };
}

// =============================================================================
// createCase
// =============================================================================

/** createCase's arguments that aren't copied across as they are. */
const CREATE_HANDLED: ReadonlySet<string> = new Set([
  'employerName', 'positionTitle', 'foreignWorkerId', 'workVisaDetails', 'additionalRecruitmentMethods',
  'caseStatus', 'progressStatus', 'setStageByHand',
]);

/** Why the steps a change adds or alters would be refused by the case form, or null. Steps left as they were aren't judged. */
function methodRefusal(merged: Args, before: readonly unknown[]): Answer | null {
  const list = (merged.additionalRecruitmentMethods ?? []) as { method: string }[];
  const kept = new Set(before.map((m) => JSON.stringify(m)));
  const problems = recruitmentMethodProblems(merged as Parameters<typeof recruitmentMethodProblems>[0]).filter(
    (p) => !kept.has(JSON.stringify(list[p.index])),
  );
  if (problems.length === 0) return null;
  return {
    kind: 'answer',
    response: {
      changed: false,
      error: "This recruitment step's dates break a PERM rule, so nothing was changed.",
      problems: problems.map((p) => `${RECRUITMENT_METHOD_WORDS[list[p.index]!.method] ?? list[p.index]!.method}: ${p.message}`),
      suggestion: 'Tell the person what the rule says and ask which date is right.',
    },
  };
}

/**
 * Why a value can't go on a case of this kind, or null: the form clears these when an H-1B or H-2 kind is picked
 * (fieldsOutsideKind), and such a case has no PERM, RFI or recruitment at all.
 */
function outsideKindRefusal(args: Args, kind: CaseType): Answer | null {
  if (kind === 'green-card') return null;
  const outside = new Set(fieldsOutsideKind(kind));
  const field = Object.keys(args).find(
    (k) => args[k] !== null && args[k] !== undefined && (outside.has(k) || k.startsWith('eta9089') || k === 'rfiEntries' || k === 'additionalRecruitmentMethods'),
  );
  if (!field) return null;
  return {
    kind: 'answer',
    response: {
      needsInfo: true,
      changed: false,
      message: `Nothing was changed. ${FIELD_LABELS[field] ?? field} isn't kept on a case of this kind (${CASE_TYPE_LABELS[kind]}). Which case did the person mean?`,
    },
  };
}

export async function prepareCreateCase(params: CreateCaseInput, token: string): Promise<Prepared> {
  // A family-based case waits for its Privacy Policy line (FAMILY_CASES_OPEN, convex/lib/perm/greenCard.ts).
  if (params.caseBasis === 'family' && !FAMILY_CASES_OPEN) {
    return {
      kind: 'answer',
      response: {
        needsInfo: true,
        message: "Family-based cases aren't open in the app yet. Only employment-based cases can be added for now.",
      },
    };
  }
  // The employer and the job title are optional: a person's own case may have neither.
  const args: Args = {
    ...(params.employerName ? { employerName: params.employerName } : {}),
    ...(params.positionTitle ? { positionTitle: params.positionTitle } : {}),
    beneficiaryIdentifier: params.foreignWorkerId ?? '',
  };
  // Every other field the schema took is the mutation's own, so one added there is never dropped here.
  for (const [field, value] of Object.entries(params as unknown as Args)) {
    if (value !== undefined && !CREATE_HANDLED.has(field)) args[field] = value;
  }
  const visa = workVisaArgs(params.workVisaDetails, params.caseType ?? 'green-card');
  if ('kind' in visa) return visa as unknown as Answer;
  Object.assign(args, visa);
  if (params.additionalRecruitmentMethods?.length) {
    args.additionalRecruitmentMethods = params.additionalRecruitmentMethods.map(toStoredMethod);
  }
  const wrongKind = outsideKindRefusal(args, params.caseType ?? 'green-card');
  if (wrongKind) return wrongKind;
  const lateStep = methodRefusal(args, []);
  if (lateStep) return lateStep;
  if (params.setStageByHand) {
    if (params.caseStatus === 'closed') {
      return { kind: 'answer', response: { needsInfo: true, message: "A new case can't start closed." } };
    }
    args.caseStatus = params.caseStatus ?? firstStageOf({ caseBasis: params.caseBasis, ebCategory: params.ebCategory });
    args.progressStatus = params.progressStatus ?? 'working';
    args.progressStatusOverride = true;
  }

  let preview: { valid: boolean; errors: string[]; caseStatus: string; progressStatus: string };
  try {
    preview = await fetchQuery(api.cases.previewCreate, args as Parameters<typeof fetchQuery<typeof api.cases.previewCreate>>[1], { token });
  } catch (error) {
    return {
      kind: 'answer',
      response: { error: "The new case couldn't be checked, so it wasn't created.", suggestion: error instanceof Error ? error.message : 'Try again.' },
    };
  }
  if (!preview.valid) {
    return {
      kind: 'answer',
      response: {
        changed: false,
        error: "These dates break a PERM rule, so the case wasn't created.",
        problems: plainProblems(preview.errors),
        suggestion: 'Tell the person what the rule says and ask which date is right.',
      },
    };
  }
  const form = petitionFormOf({ ebCategory: params.ebCategory });
  if ((params.caseStatus || params.progressStatus) && !params.setStageByHand) {
    const wantCase = params.caseStatus ?? preview.caseStatus;
    const wantProgress = params.progressStatus ?? preview.progressStatus;
    if (wantCase !== preview.caseStatus || wantProgress !== preview.progressStatus) {
      return {
        kind: 'answer',
        response: {
          needsInfo: true,
          changed: false,
          message:
            `Nothing was created. A new case's stage follows its dates, and with these it starts at ${stageWords(preview.caseStatus, preview.progressStatus, form)}. ` +
            `To start at ${stageWords(wantCase, wantProgress, form)}, I need ${dateNeededFor(wantCase, wantProgress, form)}. Ask the person for it, or call createCase with setStageByHand: true if they want the stage set without dates.`,
        },
      };
    }
  }

  const changes: ChangeLine[] = [];
  for (const [field, value] of Object.entries(args)) {
    if (field === 'progressStatusOverride' || value === '' || value === undefined) continue;
    if (field === 'additionalRecruitmentMethods') {
      for (const m of value as Parameters<typeof methodWords>[0][]) changes.push(`Recruitment method: ${methodWords(m)}`);
      continue;
    }
    changes.push(`${FIELD_LABELS[field] ?? field}: ${valueWords(field, value)}`);
  }
  if ((params.caseType ?? 'green-card') === 'green-card') changes.push(`Stage: ${stageWords(preview.caseStatus, preview.progressStatus, form)}${params.setStageByHand ? ' (set by hand)' : ''}`);

  let warning: string | undefined;
  try {
    const dup = await fetchQuery(
      api.cases.checkDuplicates,
      { cases: [duplicateParts({ ...args, employerName: params.employerName, beneficiaryIdentifier: params.foreignWorkerId })] },
      { token },
    );
    const first = dup.duplicates[0];
    if (first) {
      warning = `There's already a case for ${first.employerName}${first.beneficiaryIdentifier ? ` and ${shownWorker(first.beneficiaryIdentifier)}` : ''}${first.existingPositionTitle ? ` (${first.existingPositionTitle})` : ''}. Creating this makes a second one.`;
    }
  } catch {
    // The duplicate check is advice; the create itself doesn't depend on it.
  }

  return {
    kind: 'plan',
    toolName: 'createCase',
    args,
    description: `Create a case: ${caseLabel({ employerName: params.employerName, beneficiaryIdentifier: params.foreignWorkerId ?? '', positionTitle: params.positionTitle })}`,
    changes,
    warning,
  };
}

async function runCreateCase(args: Args, token: string): Promise<ActionOutcome> {
  const id = await fetchMutation(api.cases.create, args as Parameters<typeof fetchMutation<typeof api.cases.create>>[1], { token });
  const after = await readCaseOrUnreadable(id, token).then((c) => (c === UNREADABLE ? null : c));
  const label = after ? caseLabel(after) : caseLabel({ employerName: typeof args.employerName === 'string' ? args.employerName : '' });
  const stage = after ? shownStage(after, petitionFormOf(after)) : 'unknown';
  const workedOut = after ? workedOutLines({}, after, args, after).map(changeText) : [];
  const message = `Created a case: ${label}.${stage ? ` Stage: ${stage}.` : ''}${workedOut.length ? ` Worked out from the dates: ${workedOut.join('; ')}.` : ''}`;
  return {
    ok: true,
    result: { success: true, caseId: id, action: 'case_created', ...(stage ? { stage } : {}), ...(workedOut.length ? { workedOut } : {}), message },
    summary: message,
  };
}

// =============================================================================
// Close, reopen, delete
// =============================================================================

async function prepareArchiveCase(params: ArchiveCaseInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const c = await readCaseOrUnreadable(params.caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  if (c.caseStatus === 'closed') {
    return { kind: 'answer', response: { changed: false, message: `${caseLabel(c, true)} is already closed.` } };
  }
  return {
    kind: 'plan',
    toolName: 'archiveCase',
    args: { ids: [c._id], status: 'closed', closureReason: params.reason ?? 'manual' },
    description: `Close ${caseLabel(c)}`,
    changes: [
      `Stage: ${stageWords(c.caseStatus, c.progressStatus, petitionFormOf(c))} to Closed`,
      'Everything on the case stays, and reopening it puts it back at the stage its dates support.',
    ],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

async function prepareReopenCase(params: ReopenCaseInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const c = await readCaseOrUnreadable(params.caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  if (c.caseStatus !== 'closed') {
    return { kind: 'answer', response: { changed: false, message: `${caseLabel(c, true)} isn't closed. It's at ${stageWords(c.caseStatus, c.progressStatus, petitionFormOf(c))}.` } };
  }
  return {
    kind: 'plan',
    toolName: 'reopenCase',
    args: { id: c._id },
    description: `Reopen ${caseLabel(c)}`,
    changes: ['Stage: Closed to the stage its dates support'],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

async function prepareDeleteCase(params: DeleteCaseInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const c = await readCaseOrUnreadable(params.caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  return {
    kind: 'plan',
    toolName: 'deleteCase',
    args: { id: c._id },
    description: `Delete ${caseLabel(c)}`,
    changes: [caseDeleteWarning(1)],
    warning: 'To keep the case and its documents as they are, close it instead.',
    permissionType: 'destructive',
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

// =============================================================================
// Calendar
// =============================================================================

const NOT_CONNECTED = "Google Calendar isn't connected, so there's nothing to sync to. Connect it in Settings, under Calendar sync.";
const SYNC_OFF = 'Calendar sync is switched off for the whole account (Settings, Calendar sync). Turn it on there first.';

async function prepareCalendar(caseId: string, enable: boolean, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(caseId)) return badId('case');
  const c = await readCaseOrUnreadable(caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  if (enable) {
    const profile = await fetchQuery(api.users.currentUserProfile, {}, { token }).catch(orNull('currentUserProfile'));
    if (profile && !profile.googleCalendarConnected) {
      return {
        kind: 'answer',
        response: { changed: false, message: NOT_CONNECTED },
      };
    }
    if (profile && profile.calendarSyncEnabled === false) {
      return {
        kind: 'answer',
        response: { changed: false, message: SYNC_OFF },
      };
    }
    if (c.calendarSyncEnabled) {
      return { kind: 'answer', response: { changed: false, message: `${caseLabel(c, true)} already syncs to Google Calendar.` } };
    }
  } else if (!c.calendarSyncEnabled) {
    return { kind: 'answer', response: { changed: false, message: `${caseLabel(c, true)} doesn't sync to Google Calendar.` } };
  }
  return {
    kind: 'plan',
    toolName: enable ? 'syncToCalendar' : 'unsyncFromCalendar',
    args: { id: c._id },
    description: `${enable ? 'Sync' : 'Stop syncing'} ${caseLabel(c)} ${enable ? 'to' : 'with'} Google Calendar`,
    changes: [enable ? "The case's deadlines are added to your Google Calendar." : "The case's events are removed from your Google Calendar."],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

// =============================================================================
// Bulk
// =============================================================================

interface MinimalCase {
  _id: string;
  employerName: string;
  beneficiaryIdentifier?: string;
  caseStatus: string;
  calendarSyncEnabled?: boolean;
}

/** Most a bulk card can change at once: its case ids travel in the card, whose arguments hold 20,000 characters (CHAT_LIMITS). */
export const BULK_MAX = 500;

async function resolveBulk(
  params: { caseIds?: string[]; all?: boolean; filterByStatus?: string },
  token: string,
): Promise<MinimalCase[] | Answer> {
  const result = (await fetchQuery(
    api.chatCaseData.queryCases,
    { idsOnly: true, ...(params.all && !params.caseIds?.length && params.filterByStatus ? { caseStatus: params.filterByStatus as never } : {}) },
    { token },
  )) as { cases?: MinimalCase[]; ownAccountOnly?: boolean };
  const mine = result.cases ?? [];
  let picked: MinimalCase[];
  if (params.caseIds?.length) {
    const byId = new Map(mine.map((c) => [String(c._id), c]));
    const missing = params.caseIds.filter((id) => !byId.has(id));
    if (missing.length) {
      return {
        kind: 'answer',
        response: {
          error: `${missing.length} of those case ids aren't among this account's cases.`,
          suggestion: result.ownAccountOnly
            ? "A bulk change covers the person's own cases only. A team's cases are changed one at a time."
            : 'Use ids from queryCases.',
        },
      };
    }
    picked = [...new Set(params.caseIds)].map((id) => byId.get(id)!);
  } else if (params.all) {
    picked = mine;
  } else {
    return { kind: 'answer', response: { error: 'No cases named.', suggestion: 'Send caseIds from queryCases, or all: true for every case.' } };
  }
  if (picked.length === 0) return { kind: 'answer', response: { changed: false, message: 'No cases match.' } };
  if (picked.length > BULK_MAX) {
    return { kind: 'answer', response: { error: `That's ${picked.length} cases, and one change can cover ${BULK_MAX} at most.`, suggestion: 'Narrow it with filterByStatus or a selection.' } };
  }
  return picked;
}

function namesPreview(cases: MinimalCase[]): string[] {
  const shown = cases.slice(0, 8).map((c) => caseLabel({ ...c, positionTitle: undefined }, true));
  if (cases.length > shown.length) shown.push(`and ${cases.length - shown.length} more`);
  return shown;
}

async function prepareBulkStatus(params: BulkUpdateStatusInput, token: string): Promise<Prepared> {
  const picked = await resolveBulk(params, token);
  if (!Array.isArray(picked)) return picked;
  const moving = picked.filter((c) => c.caseStatus !== params.status);
  if (moving.length === 0) return { kind: 'answer', response: { changed: false, message: `All ${picked.length} are already at ${formatCaseStatus(params.status)}.` } };
  const closing = params.status === 'closed';
  const reopening = !closing && moving.every((c) => c.caseStatus === 'closed');
  return {
    kind: 'plan',
    toolName: 'bulkUpdateStatus',
    args: { ids: moving.map((c) => c._id), status: params.status },
    description: closing
      ? `Close ${moving.length} case${moving.length === 1 ? '' : 's'}`
      : reopening
        ? `Reopen ${moving.length} case${moving.length === 1 ? '' : 's'}`
        : `Set ${moving.length} case${moving.length === 1 ? '' : 's'} to ${formatCaseStatus(params.status)} by hand`,
    changes: [
      ...namesPreview(moving),
      closing
        ? 'Each keeps everything on it and can be reopened.'
        : reopening
          ? 'Each reopens at the stage its dates support.'
          : 'Closed cases among them reopen at the stage their dates support. The rest have the stage set by hand and stop following their dates.',
    ],
    permissionType: 'destructive',
  };
}

async function prepareBulkArchive(params: BulkArchiveCasesInput, token: string): Promise<Prepared> {
  const picked = await resolveBulk(params, token);
  if (!Array.isArray(picked)) return picked;
  const open = picked.filter((c) => c.caseStatus !== 'closed');
  if (open.length === 0) return { kind: 'answer', response: { changed: false, message: 'Those cases are already closed.' } };
  return {
    kind: 'plan',
    toolName: 'bulkArchiveCases',
    args: { ids: open.map((c) => c._id), status: 'closed', closureReason: 'manual' },
    description: `Close ${open.length} case${open.length === 1 ? '' : 's'}`,
    changes: [...namesPreview(open), 'Each keeps everything on it and can be reopened.'],
    permissionType: 'destructive',
  };
}

async function prepareBulkDelete(params: BulkDeleteCasesInput, token: string): Promise<Prepared> {
  const picked = await resolveBulk(params, token);
  if (!Array.isArray(picked)) return picked;
  return {
    kind: 'plan',
    toolName: 'bulkDeleteCases',
    args: { ids: picked.map((c) => c._id) },
    description: `Delete ${picked.length} case${picked.length === 1 ? '' : 's'}`,
    changes: namesPreview(picked),
    warning: `${caseDeleteWarning(picked.length)} To keep them as they are, close them instead.`,
    permissionType: 'destructive',
  };
}

async function prepareBulkCalendar(params: BulkCalendarSyncInput, token: string): Promise<Prepared> {
  const picked = await resolveBulk(params, token);
  if (!Array.isArray(picked)) return picked;
  const changing = picked.filter((c) => Boolean(c.calendarSyncEnabled) !== params.enabled);
  if (changing.length === 0) {
    return { kind: 'answer', response: { changed: false, message: `Calendar sync is already ${params.enabled ? 'on' : 'off'} for those cases.` } };
  }
  if (params.enabled) {
    const profile = await fetchQuery(api.users.currentUserProfile, {}, { token }).catch(orNull('currentUserProfile'));
    if (profile && !profile.googleCalendarConnected) {
      return { kind: 'answer', response: { changed: false, message: "Google Calendar isn't connected. Connect it in Settings, under Calendar sync, first." } };
    }
  }
  return {
    kind: 'plan',
    toolName: 'bulkCalendarSync',
    args: { ids: changing.map((c) => c._id), calendarSyncEnabled: params.enabled },
    description: `${params.enabled ? 'Sync' : 'Stop syncing'} ${changing.length} case${changing.length === 1 ? '' : 's'} ${params.enabled ? 'to' : 'with'} Google Calendar`,
    changes: namesPreview(changing),
    permissionType: 'destructive',
  };
}

async function prepareBulkMark(params: BulkMarkCasesInput, token: string): Promise<Prepared> {
  const { bookmarked, onTimeline } = params;
  if (bookmarked === undefined && onTimeline === undefined) {
    return { kind: 'answer', response: { needsInfo: true, changed: false, message: 'Bookmark them, or show them on the timeline?' } };
  }
  const picked = await resolveBulk(params, token);
  if (!Array.isArray(picked)) return picked;
  const does = [
    ...(bookmarked === undefined ? [] : [bookmarked ? 'Bookmark' : 'Remove the bookmark from']),
    ...(onTimeline === undefined ? [] : [onTimeline ? 'Show on the timeline:' : 'Take off the timeline:']),
  ];
  return {
    kind: 'plan',
    toolName: 'bulkMarkCases',
    args: { ids: picked.map((c) => c._id), ...(bookmarked === undefined ? {} : { isFavorite: bookmarked }), ...(onTimeline === undefined ? {} : { onTimeline }) },
    description: `${does.join('. ')} ${picked.length} case${picked.length === 1 ? '' : 's'}`,
    changes: namesPreview(picked),
  };
}

// =============================================================================
// Settings, notifications, templates
// =============================================================================

async function prepareSettings(params: UpdateSettingsInput, token: string): Promise<Prepared> {
  const settings = Object.fromEntries(Object.entries(params.settings).filter(([, v]) => v !== undefined));
  if (Object.keys(settings).length === 0) return { kind: 'answer', response: { changed: false, message: 'No setting named.' } };
  if (settings.reminderDaysBefore) {
    settings.reminderDaysBefore = [...new Set(settings.reminderDaysBefore as number[])].sort((a, b) => b - a);
  }
  const profile = (await fetchQuery(api.users.currentUserProfile, {}, { token }).catch(orNull('currentUserProfile'))) as (Args & { googleCalendarConnected?: boolean }) | null;
  // A kind of date goes on only with a calendar to send it to, as in Settings.
  if (Object.entries(settings).some(([k, v]) => k !== 'calendarSyncEnabled' && k.startsWith('calendarSync') && v === true)) {
    if (profile && !profile.googleCalendarConnected) {
      return { kind: 'answer', response: { changed: false, message: NOT_CONNECTED } };
    }
    if (profile && profile.calendarSyncEnabled === false && settings.calendarSyncEnabled !== true) {
      return { kind: 'answer', response: { changed: false, message: SYNC_OFF } };
    }
  }
  return {
    kind: 'plan',
    toolName: 'updateSettings',
    args: settings,
    description: 'Change settings',
    changes: Object.entries(settings).map(([k, v]) => {
      const was = profile?.[k];
      return `${SETTING_WORDS[k] ?? k}: ${was === undefined ? '' : `${settingValue(was)} to `}${settingValue(v)}`;
    }),
  };
}

// =============================================================================
// Cases from DOL numbers
// =============================================================================

/** Most numbers one card adds; the case list's own box takes 50. */
const ADD_BY_NUMBER_MAX = 10;

type NumberRead = { number: string; args: Args; stage: string } | { number: string; left: string };

/** One number's case, filled from DOL's record and checked by create's own rules, or why it's left out. */
async function caseFromNumber(number: string, token: string): Promise<NumberRead> {
  try {
    const { record, fromDol } = await readDolRecord(number);
    const { employerName, positionTitle, ...rest } = dolCarriedFields(record);
    if (!fromDol || !employerName) return { number, left: "DOL hasn't listed this number yet" };
    const args: Args = { ...rest, ...workVisaCaseFor(number), employerName, positionTitle: positionTitle ?? '' };
    const preview = await fetchQuery(api.cases.previewCreate, args as Parameters<typeof fetchQuery<typeof api.cases.previewCreate>>[1], { token });
    if (!preview.valid) return { number, left: `its dates break a rule: ${plainProblems(preview.errors).join(' ')}` };
    return { number, args, stage: args.caseType ? '' : stageWords(preview.caseStatus, preview.progressStatus) };
  } catch (error) {
    captureError(error, { operation: 'ai.caseActions.caseFromNumber' });
    return { number, left: "DOL's record couldn't be read just now" };
  }
}

async function prepareAddByNumber(params: AddCasesByNumberInput, token: string): Promise<Prepared> {
  const cw1 = await fetchQuery(api.myRoad.cw1CasesOpen, {}, { token }).catch(orNull('cw1CasesOpen'));
  const { all } = numbersIn(params.text, cw1 === true);
  if (all.length === 0) {
    return { kind: 'answer', response: { needsInfo: true, changed: false, message: 'No DOL case number a case can start from was in that. Ask for a PERM, wage request, H-1B LCA or H-2 number.' } };
  }
  if (all.length > ADD_BY_NUMBER_MAX) {
    return { kind: 'answer', response: { changed: false, message: `That's ${all.length} numbers, and the chat adds up to ${ADD_BY_NUMBER_MAX} at once. The "add by number" box on the Cases page takes 50.` } };
  }
  const held = new Set(await fetchQuery(api.cases.numbersHeld, {}, { token }));
  const reads = await Promise.all(all.map((n): NumberRead | Promise<NumberRead> => (held.has(n) ? { number: n, left: 'already in your cases' } : caseFromNumber(n, token))));
  const ready = reads.filter((r) => 'args' in r);
  const left = reads.filter((r) => 'left' in r).map((r) => `${r.number}: ${r.left}`);
  if (ready.length === 0) return { kind: 'answer', response: { changed: false, message: 'Nothing to add.', leftOut: left } };
  return {
    kind: 'plan',
    toolName: 'addCasesByNumber',
    args: { cases: ready.map((r) => r.args) },
    description: `Add ${ready.length} case${ready.length === 1 ? '' : 's'} from DOL's records`,
    changes: [
      ...ready.map((r) => `${r.number}: ${[r.args.employerName, r.args.positionTitle, r.stage].filter(Boolean).join(', ')}`),
      ...left.map((l) => `Left out, ${l}`),
    ],
  };
}

/** The DOL number a case made from one holds. */
const numberOf = (a: Args): string => String(a.caseNumber ?? a.pwdCaseNumber ?? a.lcaCaseNumber ?? a.h2CaseNumber ?? '');

async function runAddByNumber(args: Args, token: string): Promise<ActionOutcome> {
  const cases = args.cases as Args[];
  // Read again: the card may have waited while a number landed on a case another way.
  const held = new Set(await fetchQuery(api.cases.numbersHeld, {}, { token }));
  const caseIds: string[] = [];
  const already: string[] = [];
  const refused: string[] = [];
  for (const c of cases) {
    if (held.has(numberOf(c))) {
      already.push(numberOf(c));
      continue;
    }
    try {
      caseIds.push(await fetchMutation(api.cases.create, c as Parameters<typeof fetchMutation<typeof api.cases.create>>[1], { token }));
    } catch (error) {
      captureError(error, { operation: 'ai.caseActions.addCasesByNumber' });
      refused.push(numberOf(c));
    }
  }
  const message = [
    `Added ${caseIds.length} of ${cases.length} case${cases.length === 1 ? '' : 's'}.`,
    already.length ? `Already in your cases: ${already.join(', ')}.` : '',
    refused.length ? `Couldn't be added: ${refused.join(', ')}.` : '',
  ].filter(Boolean).join(' ');
  return outcome(caseIds.length > 0 && refused.length === 0, message, { action: 'cases_added_by_number', successCount: caseIds.length, caseIds });
}

// =============================================================================
// The person's own green card road
// =============================================================================

const GOAL_WORDS: Record<SetRoadGoalInput['goal'], string> = {
  perm: 'a green card through a job, with PERM',
  niw: 'a National Interest Waiver (EB-2 NIW)',
  eb1a: 'an EB-1A for extraordinary ability',
  family: 'a green card through family',
};

async function prepareRoadGoal(params: SetRoadGoalInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const c = await readCaseOrUnreadable(params.caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  if (c.ownRoad !== true && c.ownCase !== true) {
    return { kind: 'answer', response: { changed: false, message: "That case isn't the person's own green card road, so it has no goal to set." } };
  }
  if (roadUnderWay(c)) return { kind: 'answer', response: { changed: false, message: ROAD_KIND_FIXED } };
  return {
    kind: 'plan',
    toolName: 'setRoadGoal',
    args: { goal: params.goal, caseId: c._id },
    description: `Set your road toward ${GOAL_WORDS[params.goal]}`,
    changes: ["The road shows that path's steps, from the first one."],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

// =============================================================================
// Documents: labels only
// =============================================================================

async function prepareLabelDocument(params: LabelDocumentInput, token: string): Promise<Prepared> {
  if (!CONVEX_ID.test(params.caseId)) return badId('case');
  const c = await readCaseOrUnreadable(params.caseId, token);
  if (c === UNREADABLE) return unreadable();
  if (!c) return notFound();
  const say = (message: string, more: Record<string, unknown> = {}): Answer => ({ kind: 'answer', response: { changed: false, message, ...more } });
  if (!params.category && !params.step) return say('Send a category or a recruitment step.');
  if (params.category && params.step && params.step !== 'none' && params.category !== 'recruitment') {
    return say('A document that proves a recruitment step is filed under Recruitment. Send one or the other.');
  }

  const docs = c.documents ?? [];
  const asked = params.documentName.trim().toLowerCase();
  const exact = docs.filter((d) => d.name.toLowerCase() === asked);
  const named = exact.length > 0 ? exact : docs.filter((d) => asked !== '' && d.name.toLowerCase().includes(asked));
  if (named.length === 0) return say("No document by that name is on this case.", { documents: docs.map((d) => d.name) });
  if (named.length > 1) {
    return say('More than one document has that name. Ask which one; two with the same name are told apart on the case page, under Documents.', {
      documents: named.map((d) => ({ name: d.name, category: d.category, uploadedAt: d.uploadedAt })),
    });
  }
  const doc = named[0]!;

  if (params.step) {
    const step = params.step === 'none' ? null : params.step;
    if (step !== null && !caseRecruitmentSteps(c).some((s) => s.key === step)) {
      return say("This case doesn't have that recruitment step yet. Add the step's date first.", { steps: caseRecruitmentSteps(c).map((s) => s.label) });
    }
    if ((doc.step ?? null) === step) return say('That document is already filed that way.');
    return {
      kind: 'plan',
      toolName: 'labelDocument',
      args: { caseId: c._id, documentId: doc.id, step },
      description: `File ${doc.name} on ${caseLabel(c)}`,
      changes: [step === null ? 'Proves: no recruitment step' : `Proves: ${stepAsOnCase(recruitmentStep(step)!, c).label}`],
      caseId: c._id,
      caseUpdatedAt: c.updatedAt,
    };
  }
  const category = params.category!;
  if (doc.category === category) return say('That document is already filed there.');
  return {
    kind: 'plan',
    toolName: 'labelDocument',
    args: { caseId: c._id, documentId: doc.id, category },
    description: `File ${doc.name} on ${caseLabel(c)}`,
    changes: [
      `Category: ${category === 'i140' ? petitionFormOf(c) : DOCUMENT_CATEGORY_LABELS[category]}`,
      ...(doc.step && category !== 'recruitment' ? ['It stops proving the recruitment step it was filed under.'] : []),
    ],
    caseId: c._id,
    caseUpdatedAt: c.updatedAt,
  };
}

async function runLabelDocument(args: Args, token: string): Promise<ActionOutcome> {
  const at = { caseId: args.caseId as Id<'cases'>, documentId: String(args.documentId) };
  if ('step' in args) await fetchMutation(api.documents.setDocumentStep, { ...at, step: args.step as string | null }, { token });
  else await fetchMutation(api.documents.setDocumentCategory, { ...at, category: args.category as 'general' }, { token });
  const after = await readCaseOrUnreadable(at.caseId, token);
  const extra = { caseId: at.caseId, action: 'document_labelled' };
  if (after === UNREADABLE) return outcome(true, `The document was filed, ${NOT_CONFIRMED}`, extra);
  const doc = after?.documents?.find((d) => d.id === at.documentId);
  const ok = doc !== undefined && ('step' in args ? (doc.step ?? null) === args.step : doc.category === args.category);
  return outcome(ok, ok ? `Filed ${doc!.name}.` : "The document wasn't filed. Open the case's documents to check.", extra);
}

// =============================================================================
// Entry points
// =============================================================================

/** The tools this module prepares and runs. */
export const ACTION_TOOLS = [
  'createCase',
  'updateCase',
  'archiveCase',
  'reopenCase',
  'deleteCase',
  'syncToCalendar',
  'unsyncFromCalendar',
  'markNotificationRead',
  'markAllNotificationsRead',
  'deleteNotification',
  'clearAllNotifications',
  'updateSettings',
  'addCasesByNumber',
  'setRoadGoal',
  'labelDocument',
  'followCase',
  'followReceipt',
  'exportCases',
  'addReminderRecipient',
  'removeReminderRecipient',
  'inviteClient',
  'restoreCase',
  'setBulletinAlert',
  'linkFamilyCase',
  'startFamilyCase',
  'answerSuggestedDate',
  'changeClientLink',
  'bulkUpdateStatus',
  'bulkArchiveCases',
  'bulkDeleteCases',
  'bulkCalendarSync',
  'bulkMarkCases',
  'createJobDescriptionTemplate',
  'updateJobDescriptionTemplate',
  'deleteJobDescriptionTemplate',
] as const;

export type ActionTool = (typeof ACTION_TOOLS)[number];

/** What the newest message says about which case it means. */
export interface MeantCase {
  /** The newest message alone. */
  words: string;
  /** The name the assistant last looked for in this reply and found no case under. */
  missed?: string;
  /** The change is made without a card, so nobody sees which case it's for before it's saved. */
  unseen?: boolean;
  /** A waiting person's latest messages, when whose case it is should be read from them (not from the open page). */
  whoseFrom?: string;
}

/** The answer when a change to one case isn't for the case the person named: the open page's case taken for another. */
async function notTheirCase(params: unknown, token: string, meant: MeantCase): Promise<Answer | null> {
  const caseId = (params as { caseId?: unknown } | null)?.caseId;
  if (!meant.words.trim() || typeof caseId !== 'string' || !CONVEX_ID.test(caseId)) return null;
  const named = await fetchQuery(
    api.chatCaseData.casesNamed,
    { caseId: caseId as Id<'cases'>, words: meant.words, ...(meant.whoseFrom ? { whoseFrom: meant.whoseFrom } : {}) },
    { token },
  ).catch(orNull('casesNamed'));
  if (!named || (named.thisOne && !(meant.unseen && named.oneOfSeveral))) return null;
  const nothing = { changed: false, needsInfo: true };
  if (named.theirRoad) {
    return {
      kind: 'answer',
      response: {
        ...nothing,
        message: "Nothing was changed: the person named no case, and this isn't the one their home page shows as their own. Make the change on their own case. If what they said fits only the other one, ask which they mean.",
        theirOwnCase: { caseId: named.theirRoad.caseId, case: caseLabel(named.theirRoad) },
      },
    };
  }
  if (named.others.length > 0) {
    return {
      kind: 'answer',
      response: {
        ...nothing,
        message: named.thisOne
          ? 'Nothing was changed: that employer has more than one case here. Ask which one they mean.'
          : "Nothing was changed: this caseId isn't the case the person named. Make the change on the one they named, or ask which when there are several.",
        theyNamed: named.others.map((c) => ({ caseId: c.caseId, case: caseLabel(c) })),
      },
    };
  }
  if (!meant.missed) return null;
  return {
    kind: 'answer',
    response: { ...nothing, message: `Nothing was changed: no case of theirs matches "${meant.missed}". Tell them that and ask which case they mean. Never use the open page's case instead.` },
  };
}

/** Asks for the day when a change holds today's date and nobody said so: a date is never assumed. */
function dayNobodyGave(params: unknown, said: string, newest: string): Answer | null {
  if (!said.trim() || givesADay(said, newest) || !holdsToday(params, Date.now())) return null;
  return {
    kind: 'answer',
    response: {
      changed: false,
      needsInfo: true,
      message: "Nothing was changed: the person didn't say which day, and today's date is never assumed. Ask for the day. When their cases hold more than one filing that could be meant, ask which one in the same question.",
    },
  };
}

/** `said` is the person's own latest words: the only place an address to write to may come from. */
export async function prepareAction(toolName: ActionTool, params: unknown, token: string, said = '', meant: MeantCase = { words: '' }): Promise<Prepared> {
  const notTheirs = await notTheirCase(params, token, meant);
  if (notTheirs) return notTheirs;
  switch (toolName) {
    case 'createCase':
      return dayNobodyGave(params, said, meant.words) ?? prepareCreateCase(params as CreateCaseInput, token);
    case 'updateCase':
      return dayNobodyGave(params, said, meant.words) ?? prepareUpdateCase(params as UpdateCaseInput, token, meant.words);
    case 'archiveCase':
      return prepareArchiveCase(params as ArchiveCaseInput, token);
    case 'reopenCase':
      return prepareReopenCase(params as ReopenCaseInput, token);
    case 'deleteCase':
      return prepareDeleteCase(params as DeleteCaseInput, token);
    case 'syncToCalendar':
      return prepareCalendar((params as SyncToCalendarInput).caseId, true, token);
    case 'unsyncFromCalendar':
      return prepareCalendar((params as UnsyncFromCalendarInput).caseId, false, token);
    case 'markNotificationRead': {
      const id = (params as MarkNotificationReadInput).notificationId;
      if (!CONVEX_ID.test(id)) return badId('notification');
      return { kind: 'plan', toolName, args: { notificationId: id }, description: 'Mark a notification as read', changes: [] };
    }
    case 'deleteNotification': {
      const id = (params as DeleteNotificationInput).notificationId;
      if (!CONVEX_ID.test(id)) return badId('notification');
      return { kind: 'plan', toolName, args: { notificationId: id }, description: 'Delete a notification', changes: [], warning: "A deleted notification can't be brought back.", permissionType: 'destructive' };
    }
    case 'markAllNotificationsRead':
      return { kind: 'plan', toolName, args: {}, description: 'Mark every notification as read', changes: [], permissionType: 'destructive' };
    case 'clearAllNotifications':
      return {
        kind: 'plan',
        toolName,
        args: {},
        description: 'Delete every read notification',
        changes: ['Unread notifications stay.'],
        warning: "Deleted notifications can't be brought back.",
        permissionType: 'destructive',
      };
    case 'updateSettings':
      return prepareSettings(params as UpdateSettingsInput, token);
    case 'addCasesByNumber':
      return prepareAddByNumber(params as AddCasesByNumberInput, token);
    case 'setRoadGoal':
      return prepareRoadGoal(params as SetRoadGoalInput, token);
    case 'labelDocument':
      return prepareLabelDocument(params as LabelDocumentInput, token);
    case 'followCase':
      return prepareFollowCase(params as FollowCaseInput, token);
    case 'followReceipt':
      return prepareFollowReceipt(params as FollowReceiptInput, token);
    case 'exportCases':
      return prepareExportCases(params as ExportCasesInput, token);
    case 'addReminderRecipient':
      return prepareAddReminderRecipient(params as InviteInput, token, said);
    case 'removeReminderRecipient':
      return prepareRemoveReminderRecipient(params as RemoveReminderRecipientInput, token);
    case 'inviteClient':
      return prepareInviteClient(params as InviteInput, token, said);
    case 'restoreCase':
      return prepareRestoreCase(params as RestoreCaseInput, token);
    case 'setBulletinAlert':
      return prepareSetBulletinAlert(params as SetBulletinAlertInput, token);
    case 'linkFamilyCase':
      return prepareLinkFamilyCase(params as LinkFamilyCaseInput, token);
    case 'changeClientLink':
      return prepareChangeClientLink(params as ChangeClientLinkInput, token, said);
    case 'startFamilyCase':
      return prepareStartFamilyCase(params as StartFamilyCaseInput, token, meant.words);
    case 'answerSuggestedDate':
      return prepareAnswerSuggestedDate(params as AnswerSuggestedDateInput, token);
    case 'bulkUpdateStatus':
      return prepareBulkStatus(params as BulkUpdateStatusInput, token);
    case 'bulkArchiveCases':
      return prepareBulkArchive(params as BulkArchiveCasesInput, token);
    case 'bulkDeleteCases':
      return prepareBulkDelete(params as BulkDeleteCasesInput, token);
    case 'bulkCalendarSync':
      return prepareBulkCalendar(params as BulkCalendarSyncInput, token);
    case 'bulkMarkCases':
      return prepareBulkMark(params as BulkMarkCasesInput, token);
    case 'createJobDescriptionTemplate': {
      const t = params as CreateJobDescriptionTemplateInput;
      return {
        kind: 'plan',
        toolName,
        args: { name: t.name, description: t.description },
        description: `Save a job description template: ${t.name}`,
        changes: [`${t.description.length.toLocaleString('en-US')} characters`],
      };
    }
    case 'updateJobDescriptionTemplate': {
      const t = params as UpdateJobDescriptionTemplateInput;
      if (!CONVEX_ID.test(t.templateId)) return badId('template');
      if (!t.name && !t.description) return { kind: 'answer', response: { changed: false, message: 'Nothing to change: send a new name or description.' } };
      const existing = await fetchQuery(api.jobDescriptionTemplates.get, { id: t.templateId as Id<'jobDescriptionTemplates'> }, { token }).catch(orNull('templateGet'));
      if (!existing) return { kind: 'answer', response: { error: "That template wasn't found.", suggestion: 'List templates with listJobDescriptionTemplates.' } };
      return {
        kind: 'plan',
        toolName,
        args: { id: t.templateId, name: t.name ?? existing.name, description: t.description ?? existing.description },
        description: `Change the job description template ${existing.name}`,
        permissionType: 'destructive',
        changes: [
          ...(t.name && t.name !== existing.name ? [{ label: 'Name', was: existing.name, now: t.name }] : []),
          ...(t.description ? [`Description: ${t.description.length.toLocaleString('en-US')} characters`] : []),
        ],
      };
    }
    case 'deleteJobDescriptionTemplate': {
      const t = params as DeleteJobDescriptionTemplateInput;
      if (!CONVEX_ID.test(t.templateId)) return badId('template');
      const existing = await fetchQuery(api.jobDescriptionTemplates.get, { id: t.templateId as Id<'jobDescriptionTemplates'> }, { token }).catch(orNull('templateGet'));
      if (!existing) return { kind: 'answer', response: { error: "That template wasn't found." } };
      return {
        kind: 'plan',
        toolName,
        args: { id: t.templateId },
        description: `Delete the job description template ${existing.name}`,
        changes: ["Cases that used it keep their job description."],
        warning: "A deleted template can't be brought back.",
        permissionType: 'destructive',
      };
    }
  }
}

interface BulkResult {
  successCount: number;
  failedCount: number;
  unchangedCount?: number;
  errors?: string[];
}

function bulkMessage(verb: string, r: BulkResult, asked: number): string {
  const parts = [`${verb} ${r.successCount} of ${asked} case${asked === 1 ? '' : 's'}`];
  if (r.unchangedCount) parts.push(`${r.unchangedCount} already were`);
  if (r.failedCount) parts.push(`${r.failedCount} failed`);
  return `${parts.join('; ')}.`;
}

/** Run a plan's stored arguments and report what the data says afterwards. */
export async function runAction(toolName: string, args: Args, token: string): Promise<ActionOutcome> {
  switch (toolName) {
    case 'updateCase':
      return runUpdateCase(args, token);
    case 'createCase':
      return runCreateCase(args, token);
    case 'archiveCase':
    case 'bulkUpdateStatus':
    case 'bulkArchiveCases': {
      const ids = args.ids as Id<'cases'>[];
      const r = await inBatches(ids, BULK_CHANGE_BATCH, (batch) =>
        fetchMutation(
          api.cases.bulkUpdateStatus,
          { ids: batch, status: args.status as 'closed', ...(args.closureReason ? { closureReason: args.closureReason as 'manual' } : {}) },
          { token },
        ),
      );
      const verb = args.status === 'closed' ? 'Closed' : 'Changed';
      if (toolName === 'archiveCase') {
        const after = await readCaseOrUnreadable(ids[0]!, token);
        if (after === UNREADABLE) {
          return outcome(r.failedCount === 0, `The case was closed, ${NOT_CONFIRMED}`, { caseId: ids[0], action: 'case_closed' });
        }
        const ok = after?.caseStatus === 'closed';
        return outcome(ok, ok ? `Closed ${caseLabel(after!)}. It can be reopened.` : "The case wasn't closed. Open it to check.", {
          caseId: ids[0],
          action: 'case_closed',
          stage: after ? stageWords(after.caseStatus, after.progressStatus, petitionFormOf(after)) : undefined,
        });
      }
      const stages = r.answers.flatMap((x) => x.results ?? []).map((x) => stageWords(x.caseStatus, x.progressStatus, x.petitionForm));
      return outcome(r.failedCount === 0, bulkMessage(verb, r, ids.length), {
        action: toolName === 'bulkArchiveCases' ? 'bulk_closed' : 'bulk_status_updated',
        successCount: r.successCount,
        failedCount: r.failedCount,
        unchangedCount: r.unchangedCount,
        stages,
        errors: r.errors,
      });
    }
    case 'reopenCase': {
      const r = await fetchMutation(api.cases.reopenCase, { id: args.id as Id<'cases'> }, { token });
      const after = await readCase(String(args.id), token).catch(orNull('readCaseLabel'));
      const stage = stageWords(r.newCaseStatus, r.newProgressStatus, after ? petitionFormOf(after) : undefined);
      return outcome(true, `Reopened ${after ? caseLabel(after) : 'the case'} at ${stage}.`, { caseId: args.id, action: 'reopened', stage });
    }
    case 'deleteCase': {
      const before = await readCase(String(args.id), token).catch(orNull('readCaseLabel'));
      await fetchMutation(api.cases.remove, { id: args.id as Id<'cases'> }, { token });
      const after = await readCaseOrUnreadable(String(args.id), token);
      if (after === UNREADABLE) {
        // The delete ran (it throws when it fails); only the check that it's gone couldn't be made.
        return outcome(true, `The delete ran, ${NOT_CONFIRMED}`, { caseId: args.id, action: 'case_deleted', deletedIds: [args.id] });
      }
      const gone = after === null;
      return outcome(gone, gone ? `Deleted ${before ? caseLabel(before) : 'the case'}. ${caseRestoreLine(1)}` : "The case wasn't deleted.", {
        caseId: args.id,
        action: 'case_deleted',
        ...(gone ? { deletedIds: [args.id] } : {}),
      });
    }
    case 'syncToCalendar':
    case 'unsyncFromCalendar': {
      const enable = toolName === 'syncToCalendar';
      await fetchMutation(enable ? api.cases.enableCalendarSync : api.cases.disableCalendarSync, { id: args.id as Id<'cases'> }, { token });
      const read = await readCaseOrUnreadable(String(args.id), token);
      if (read === UNREADABLE) {
        return outcome(true, `Calendar sync was turned ${enable ? 'on' : 'off'}, ${NOT_CONFIRMED}`, {
          caseId: args.id,
          action: enable ? 'calendar_sync_enabled' : 'calendar_sync_disabled',
        });
      }
      const after = read;
      const ok = after !== null && Boolean(after.calendarSyncEnabled) === enable;
      return outcome(
        ok,
        ok
          ? enable
            ? `Calendar sync is on for ${caseLabel(after!)}. Its deadlines are being added to Google Calendar.`
            : `Calendar sync is off for ${caseLabel(after!)}. Its events are being removed from Google Calendar.`
          : "The calendar setting didn't change. Open the case to check.",
        { caseId: args.id, calendarSyncEnabled: after?.calendarSyncEnabled, action: enable ? 'calendar_sync_enabled' : 'calendar_sync_disabled' },
      );
    }
    case 'bulkCalendarSync': {
      const ids = args.ids as Id<'cases'>[];
      const enabled = Boolean(args.calendarSyncEnabled);
      const r = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => fetchMutation(api.cases.bulkUpdateCalendarSync, { ids: batch, calendarSyncEnabled: enabled }, { token }));
      return outcome(r.failedCount === 0, bulkMessage(enabled ? 'Turned on calendar sync for' : 'Turned off calendar sync for', r, ids.length), {
        action: enabled ? 'bulk_calendar_sync_enabled' : 'bulk_calendar_sync_disabled',
        successCount: r.successCount,
        failedCount: r.failedCount,
      });
    }
    case 'bulkMarkCases': {
      const ids = args.ids as Id<'cases'>[];
      const marks = {
        ...(args.isFavorite === undefined ? {} : { isFavorite: Boolean(args.isFavorite) }),
        ...(args.onTimeline === undefined ? {} : { onTimeline: Boolean(args.onTimeline) }),
      };
      const r = await inBatches(ids, BULK_CHANGE_BATCH, (batch) => fetchMutation(api.cases.bulkMark, { ids: batch, ...marks }, { token }));
      return outcome(r.failedCount === 0, bulkMessage('Updated', r, ids.length), {
        action: 'bulk_marked',
        successCount: r.successCount,
        failedCount: r.failedCount,
      });
    }
    case 'bulkDeleteCases': {
      const ids = args.ids as Id<'cases'>[];
      const r = await inBatches(ids, BULK_DELETE_BATCH, (batch) => fetchMutation(api.cases.bulkRemove, { ids: batch }, { token }));
      const restorable = r.successCount > 0 ? ` ${caseRestoreLine(r.successCount)}` : '';
      return outcome(r.failedCount === 0, `${bulkMessage('Deleted', r, ids.length)}${restorable}`, {
        action: 'cases_deleted',
        // The ones that went, for the Undo message (some of a bulk delete can fail).
        deletedIds: r.answers.flatMap((a) => a.deletedIds ?? []),
        successCount: r.successCount,
        failedCount: r.failedCount,
      });
    }
    case 'markNotificationRead':
      await fetchMutation(api.notifications.markAsRead, { notificationId: args.notificationId as Id<'notifications'> }, { token });
      return outcome(true, 'Marked the notification as read.', { action: 'notification_marked_read' });
    case 'deleteNotification':
      await fetchMutation(api.notifications.deleteNotification, { notificationId: args.notificationId as Id<'notifications'> }, { token });
      return outcome(true, 'Deleted the notification.', { action: 'notification_deleted' });
    case 'markAllNotificationsRead': {
      const r = await fetchMutation(api.notifications.markAllAsRead, {}, { token });
      return outcome(true, r.hasMore ? 'Marked all your notifications as read.' : `Marked ${r.count} notification${r.count === 1 ? '' : 's'} as read.`, { action: 'all_notifications_marked_read', count: r.count });
    }
    case 'clearAllNotifications': {
      const r = await fetchMutation(api.notifications.deleteAllRead, {}, { token });
      return outcome(true, r.hasMore ? 'Deleting all your read notifications.' : `Deleted ${r.count} read notification${r.count === 1 ? '' : 's'}.`, { action: 'all_read_notifications_cleared', count: r.count });
    }
    case 'addCasesByNumber':
      return runAddByNumber(args, token);
    case 'setRoadGoal': {
      const goal = args.goal as SetRoadGoalInput['goal'];
      const r = await fetchMutation(api.myRoad.setGoal, { goal, caseId: args.caseId as Id<'cases'> }, { token });
      return outcome(r.ok, r.ok ? `Your road is set toward ${GOAL_WORDS[goal]}.` : r.message, { caseId: args.caseId, action: 'road_goal_set' });
    }
    case 'labelDocument':
      return runLabelDocument(args, token);
    case 'followCase':
      return runFollowCase(args, token);
    case 'followReceipt':
      return runFollowReceipt(args, token);
    case 'exportCases':
      return runExportCases(args, token);
    case 'addReminderRecipient':
      return runAddReminderRecipient(args, token);
    case 'removeReminderRecipient':
      return runRemoveReminderRecipient(args, token);
    case 'inviteClient':
      return runInviteClient(args, token);
    case 'restoreCase':
      return runRestoreCase(args, token);
    case 'setBulletinAlert':
      return runSetBulletinAlert(args, token);
    case 'linkFamilyCase':
      return runLinkFamilyCase(args, token);
    case 'startFamilyCase':
      return runStartFamilyCase(args, token);
    case 'answerSuggestedDate':
      return runAnswerSuggestedDate(args, token);
    case 'changeClientLink':
      return runChangeClientLink(args, token);
    case 'updateSettings': {
      await fetchMutation(api.users.updateUserProfile, args as Parameters<typeof fetchMutation<typeof api.users.updateUserProfile>>[1], { token });
      const profile = (await fetchQuery(api.users.currentUserProfile, {}, { token }).catch(orNull('currentUserProfile'))) as Args | null;
      const notSaved = profile
        ? Object.entries(args).filter(([k, v]) => JSON.stringify(profile[k]) !== JSON.stringify(v)).map(([k]) => SETTING_WORDS[k] ?? k)
        : [];
      const saved = Object.entries(args).map(([k, v]) => `${SETTING_WORDS[k] ?? k}: ${settingValue(v)}`);
      return outcome(
        notSaved.length === 0,
        notSaved.length === 0 ? `Settings saved. ${saved.join('; ')}.` : `Some settings didn't save: ${notSaved.join(', ')}.`,
        { action: 'settings_updated', saved, notSaved },
      );
    }
    case 'createJobDescriptionTemplate': {
      const id = await fetchMutation(api.jobDescriptionTemplates.create, { name: String(args.name), description: String(args.description) }, { token });
      return outcome(true, `Saved the template ${String(args.name)}.`, { templateId: id, action: 'template_created' });
    }
    case 'updateJobDescriptionTemplate': {
      await fetchMutation(
        api.jobDescriptionTemplates.update,
        { id: args.id as Id<'jobDescriptionTemplates'>, name: String(args.name), description: String(args.description) },
        { token },
      );
      return outcome(true, `Updated the template ${String(args.name)}.`, { templateId: args.id, action: 'template_updated' });
    }
    case 'deleteJobDescriptionTemplate': {
      await fetchMutation(api.jobDescriptionTemplates.remove, { id: args.id as Id<'jobDescriptionTemplates'> }, { token });
      return outcome(true, 'Deleted the template.', { templateId: args.id, action: 'template_deleted' });
    }
    default:
      return outcome(false, `Unknown action: ${toolName}`);
  }
}
