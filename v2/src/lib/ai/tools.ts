/**
 * What each of the assistant's tools takes: the input schemas the model fills in, with the words on each argument.
 *
 * What a tool is for is said once, where the model reads it: src/app/api/chat/create-tools.ts, which takes the public
 * records' words from src/lib/api/readWords.ts. Only the five case tools are described here, beside their long schemas,
 * and create-tools.ts reads those. Tool names: convex/lib/chatTools.ts.
 */

import { USCIS_UPDATE_FILTERS } from "@convex/lib/caseListTypes";
import { DATE_CALCULATION_NAMES } from '@/lib/api/dateCalculations';
import { QUARTERLY_FAMILIES } from '@/lib/api/quarterlyFamilies';
import { tool } from 'ai';
import { z } from 'zod';
import { CASE_STATUSES, PROGRESS_STATUSES } from '@convex/lib/perm/statusTypes';
import {
  CASE_BASES,
  EB_CATEGORIES,
  FAMILY_CATEGORIES,
  GREEN_CARD_PATHS,
  ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  PERSONAL_ONLY_FIELDS,
  I140_CATEGORIES,
  isCountryCode,
} from '@convex/lib/perm/greenCard';
import { ASSISTANT_RFE_FORMS } from '@convex/lib/perm/rfeForms';
import { LATER_DECISION_FIELDS, LATER_DECISIONS_OPEN, type LaterDecisionField } from '@convex/lib/laterDecisions';
import { DOCUMENT_CATEGORIES } from '@convex/lib/documents';
import { EMPLOYER_KEPT_FIELDS } from '@convex/lib/perm/recruitment/employerKept';
import { RECRUITMENT_STEPS } from '@convex/lib/perm/recruitment/steps';
import { isSocCode } from '@convex/lib/socCode';
import { CASE_TYPES, WORK_VISA_TEXT_FIELDS, type CaseType, type WorkVisaTextField } from '@convex/lib/perm/workVisa';
import { LIST_PANELS, LIST_SORTS } from '@/lib/cases/caseListAddress';
import { CASE_TAB_IDS } from '@/lib/cases/caseTabs';
import { SUGGESTED_DATE_FIELDS } from '@convex/lib/suggestedDateFields';
import type { CaseListFilters } from '@convex/lib/caseListTypes';
import { VISA_STATUSES, type VisaStatusKey } from '@convex/lib/visaStatus';
import { WHICH_CASES } from './pageForAssistant';
import { FINDER_PROGRAMS } from '@/lib/caseFinder';
import { FINDER_SORTS } from '@/lib/finderQuery';
import { INPUT_LIMITS } from '@convex/lib/validation';
import { DAYS_OUTSIDE_MAX } from '@/lib/h1bSixYear';
import { EMAIL_MAX } from "@convex/lib/emailShape";

/**
 * The server's own job-description limit (cases and templates both). The chat
 * schemas use the same figure; a lower one would fail a longer paste here
 * with a message only the model sees.
 */
const JOB_DESCRIPTION_MAX = INPUT_LIMITS.LONG;

// =============================================================================
// Output Schemas (for type safety in API route)
// =============================================================================

/**
 * Schema for queryCases tool output
 */
export const QueryCasesOutputSchema = z.object({
  cases: z.array(z.record(z.string(), z.unknown())),
  count: z.number(),
});
export type QueryCasesOutput = z.infer<typeof QueryCasesOutputSchema>;

/**
 * Schema for queryCases countOnly output
 */
/** The choice of a professional journal ad (convex/lib/perm/recruitment/adChoices.ts), as the chat may record it. */
const SECOND_AD_JOURNAL =
  'true only when the person says the second ad runs in a professional journal in place of a Sunday ad. A professional occupation only, and only where the job needs experience and an advanced degree and a professional journal would normally advertise it. Ask; never work it out from a date';

/** A rural area with no Sunday paper (the same file), as the chat may record it. */
const NO_SUNDAY_PAPER =
  'true only when the person says the job is in a rural area whose newspaper has no Sunday edition, so the ads run in the edition with the widest circulation and need not be on a Sunday. Ask; never work it out from a date or a place';

export const QueryCasesCountOutputSchema = z.object({
  count: z.number(),
});
export type QueryCasesCountOutput = z.infer<typeof QueryCasesCountOutputSchema>;

/**
 * Schema for searchKnowledge tool output
 */
export const SearchKnowledgeOutputSchema = z.object({
  context: z.string(),
  sources: z.array(
    z.object({
      title: z.string(),
      source: z.string(),
      section: z.string().optional(),
      cfr: z.string().optional(),
    })
  ),
});
export type SearchKnowledgeOutput = z.infer<typeof SearchKnowledgeOutputSchema>;

/**
 * Schema for searchWeb tool output
 */
export const SearchWebOutputSchema = z.object({
  results: z.array(
    z.object({
      title: z.string(),
      url: z.string(),
      snippet: z.string(),
    })
  ),
  query: z.string(),
});
export type SearchWebOutput = z.infer<typeof SearchWebOutputSchema>;

// =============================================================================
// Input Schemas (used by tools)
// =============================================================================

/**
 * Every filter the Cases page has, but the Active and All tabs (`includeClosed` says that). Typed to the list's own
 * filters, so a filter added to the page fails the typecheck until the assistant can ask for it.
 */
const LIST_FILTER_SHAPE = {
  status: z.enum(CASE_STATUSES).optional().describe('Stage'),
  progressStatus: z.enum(PROGRESS_STATUSES).optional(),
  searchQuery: z.string().max(100).optional().describe('Words to look for in the list'),
  favoritesOnly: z.boolean().optional().describe('Bookmarked cases only'),
  duplicatesOnly: z.boolean().optional().describe('Only cases marked as duplicates'),
  atNvc: z.boolean().optional().describe('Only cases waiting on the National Visa Center'),
  uscisUpdates: z.enum(USCIS_UPDATE_FILTERS).optional().describe('By the last USCIS account update saved or shown: in the last 7 days, 30 days, or none saved'),
  visaStatus: z
    .enum(VISA_STATUSES.map((s) => s.key) as [VisaStatusKey, ...VisaStatusKey[]])
    .optional()
    .describe("Only cases whose visa status on State's page was this at the last look"),
  kind: z.enum([...CASE_TYPES, 'work-visa']).optional().describe('Kind of case'),
} satisfies Record<keyof Omit<CaseListFilters, 'activeOnly' | 'group'>, z.ZodType>;

/**
 * Schema for navigate tool input
 * Defines all valid navigation paths in the application
 */
export const NavigateInputSchema = z.object({
  path: z
    .enum([
      '/dashboard',
      '/cases',
      '/cases/new',
      '/calendar',
      '/timeline',
      '/notifications',
      '/settings',
      '/settings?tab=numbers',
      '/settings?tab=notifications',
      '/settings?tab=quiet-hours',
      '/settings?tab=calendar-sync',
      '/settings?tab=auto-close',
      '/settings?tab=uscis-account',
      '/settings?tab=api-keys',
      '/settings?tab=support',
    ])
    .optional()
    .describe('A signed-in page of the app. Give this or publicPage'),
  publicPage: z
    .string()
    .max(100)
    .optional()
    .describe('A public page of the site by its name, such as "Visa bulletin" or "I-485 processing time". Give this or path'),
  reason: z
    .string()
    .optional()
    .describe('Why navigating (shown to user in transition message)'),
  list: z
    .object({
      ...LIST_FILTER_SHAPE,
      includeClosed: z.boolean().optional().describe('Closed and completed cases too'),
      sortBy: z.enum(LIST_SORTS).optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
      open: z.enum(LIST_PANELS).optional().describe('"import" opens the box a file of cases goes in; "export" opens the menu that downloads the cases shown'),
    })
    .optional()
    .describe('With path "/cases" only: open the list on this filter and order'),
}).refine((input) => Boolean(input.path) !== Boolean(input.publicPage), { message: 'Give one of path or publicPage' });

export type NavigateInput = z.infer<typeof NavigateInputSchema>;

/**
 * Schema for viewCase tool input
 * Navigate to a specific case detail page
 */
export const ViewCaseInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to view'),
  section: z
    .enum([...CASE_TAB_IDS, 'edit'])
    .optional()
    .describe('Which tab of the case page to open, or "edit" (defaults to overview)'),
});

export type ViewCaseInput = z.infer<typeof ViewCaseInputSchema>;

/**
 * Schema for scrollTo tool input
 * Scroll to specific sections within the current page
 */
export const ScrollToInputSchema = z.object({
  target: z
    .enum([
      'top',
      'bottom',
      'deadlines',
      'recent-activity',
      'form-section',
      'timeline',
    ])
    .describe('Where to scroll on the current page'),
  smooth: z
    .boolean()
    .optional()
    .default(true)
    .describe('Use smooth scrolling animation'),
});

export type ScrollToInput = z.infer<typeof ScrollToInputSchema>;

/**
 * Schema for refreshPage tool input
 * Refresh the current page to get latest data
 */
export const RefreshPageInputSchema = z.object({
  reason: z
    .string()
    .optional()
    .describe('Why refreshing (shown to user in status message)'),
});

export type RefreshPageInput = z.infer<typeof RefreshPageInputSchema>;

/** The kinds of case the assistant can start, and filter by. A CW-1 case has its own switch (convex/lib/cw1Cases.ts), so it's added by hand. */
const ASSISTANT_CASE_TYPES = ['green-card', 'h1b', 'h2a', 'h2b'] as const satisfies readonly CaseType[];

/**
 * Schema for queryCases tool input
 */
export const QueryCasesInputSchema = z.object({
  caseStatus: z
    .enum(CASE_STATUSES)
    .optional()
    .describe(
      'Filter by case stage. Options: pwd (Prevailing Wage), recruitment (Labor Market Test), eta9089 (Application Filing), i140 (I-140 Petition), i485 (adjustment of status), consular (immigrant visa abroad), complete (the green card arrived), closed (withdrawn, denied or archived)'
    ),

  progressStatus: z
    .enum(PROGRESS_STATUSES)
    .optional()
    .describe(
      'Filter by progress status. Options: working (Active work), waiting_intake (Awaiting client docs), waiting_period (Recruitment done, in the 30 days before the ETA 9089 may be filed), filed (Submitted to DOL/USCIS), approved (Approved), under_review (Government review), rfi_rfe (RFI or RFE issued, or a DOL audit waiting for its answer: underAudit is true on those)'
    ),

  caseType: z.enum(ASSISTANT_CASE_TYPES).optional().describe('Filter by kind: green-card, h1b, h2a or h2b. An H-1B or H-2 case has no PERM stage, so never pair it with caseStatus or progressStatus'),

  hasRfi: z
    .boolean()
    .optional()
    .describe(
      'Filter for cases with active (unresponded) RFI. true = has pending RFI, false = no pending RFI'
    ),

  hasRfe: z
    .boolean()
    .optional()
    .describe(
      'Filter for cases with active (unresponded) RFE. true = has pending RFE, false = no pending RFE'
    ),

  waitingAt: z
    .enum(['DOL', 'USCIS'])
    .optional()
    .describe('Cases whose furthest filing waits on this agency for a decision, whatever the form: DOL (a wage request, an ETA 9089) or USCIS (an I-140, an I-130, an I-485, an H-1B or H-2 petition)'),

  eta9089NotFiled: z
    .boolean()
    .optional()
    .describe('True for every PERM case whose ETA 9089 is still to file, whatever stage it is kept in. Each says in canFileEta9089 when it can go in, or in cantFileEta9089 why it can\'t'),

  hasOverdueDeadline: z
    .boolean()
    .optional()
    .describe(
      'Filter for cases with any overdue deadline (PWD expiration, ETA 9089 expiration, filing window, RFI/RFE due dates). true = has overdue, false = no overdue'
    ),

  deadlineWithinDays: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe(
      'Filter for cases with any deadline within N days from today. 0 for due today, 7 for this week, 30 for next month'
    ),

  searchText: z
    .string()
    .optional()
    .describe(
      'Find cases by employer, foreign worker, job title, SOC title, any case number (DOL, internal, PWD, ETA 9089, I-140 receipt) or note text. Case and punctuation are ignored, so "acme inc" finds "ACME, Inc." and a case number works with or without its dashes. Several words must all match.'
    ),

  isProfessionalOccupation: z
    .boolean()
    .optional()
    .describe(
      'Filter for cases marked as professional occupation (requires Bachelor\'s degree or higher). true = professional only, false = non-professional only'
    ),

  fields: z
    .array(z.string())
    .optional()
    .describe(
      'Specific fields to return. If omitted, returns common fields. The deadlines always come. Ask by name for: beneficiaryIdentifier (the foreign worker), pwdCaseNumber (what estimateDecision takes for a waiting wage request), recruitment (jobOrderStartDate, jobOrderEndDate, sundayAdFirstDate, sundayAdSecondDate, noticeOfFilingStartDate, noticeOfFilingEndDate, additionalRecruitmentMethods, isProfessionalOccupation), requests (rfiEntries, rfeEntries, eta9089AuditDate, eta9089DenialDate), an H-1B (lcaCertificationDate, h1bFilingDate, h1bApprovalDate, h1bStartDate, h1bEndDate, h1bFirstStatusDate, h1bRecapturedDays), an H-2 (h2DateOfNeed, h2ApplicationDate, h2CertificationDate)'
    ),

  returnAllFields: z
    .boolean()
    .optional()
    .describe('If true, returns all case fields. Use sparingly as it increases response size'),

  countOnly: z
    .boolean()
    .optional()
    .describe(
      'If true, returns only the count of matching cases (faster). Default: false. Use for "how many" questions'
    ),

  limit: z
    .number()
    .int()
    .positive()
    .max(100)
    .optional()
    .describe('Maximum number of cases to return. Default: 100. Use smaller values for overview questions'),

  sortBy: z
    .enum(['updated', 'created', 'deadline'])
    .optional()
    .describe(
      'Order of the cases returned: "updated" = most recently changed first (each case carries updatedAt), "created" = newest case first, "deadline" = nearest deadline first with overdue ones at the top (use it for what needs attention). Use "updated" with a small limit for "which case changed most recently?"'
    ),

  idsOnly: z
    .boolean()
    .optional()
    .describe(
      'For bulk operations: returns minimal data (_id, employerName, foreignWorkerId, calendarSyncEnabled). Use this when you need case IDs for bulkCalendarSync, bulkUpdateStatus, etc.'
    ),
});

export type QueryCasesInput = z.infer<typeof QueryCasesInputSchema>;

/**
 * Schema for searchKnowledge tool input
 */
export const SearchKnowledgeInputSchema = z.object({
  query: z
    .string()
    .min(2)
    .describe(
      'The question in the person\'s own words, with the form or step it is about. E.g., "travel while an I-485 is pending on H-1B", "PWD expiration calculation" or "recruitment advertising requirements"'
    ),
});

export type SearchKnowledgeInput = z.infer<typeof SearchKnowledgeInputSchema>;

/**
 * Schema for searchWeb tool input
 */
export const SearchWebInputSchema = z.object({
  query: z
    .string()
    .min(3)
    .describe(
      'Web search query. Include "PERM" and relevant year for best results. E.g., "PERM processing times 2024" or "DOL PERM audit statistics"'
    ),
});

export type SearchWebInput = z.infer<typeof SearchWebInputSchema>;

// =============================================================================
// Calendar Tool Schemas
// =============================================================================

/**
 * Schema for syncToCalendar tool input
 */
export const SyncToCalendarInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to sync to Google Calendar'),
});

export type SyncToCalendarInput = z.infer<typeof SyncToCalendarInputSchema>;

/**
 * Schema for unsyncFromCalendar tool input
 */
export const UnsyncFromCalendarInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to remove from Google Calendar'),
});

export type UnsyncFromCalendarInput = z.infer<typeof UnsyncFromCalendarInputSchema>;

// =============================================================================
// Notification Tool Schemas
// =============================================================================

/**
 * Schema for markNotificationRead tool input
 */
export const MarkNotificationReadInputSchema = z.object({
  notificationId: z.string().describe('The Convex ID of the notification to mark as read'),
});

export type MarkNotificationReadInput = z.infer<typeof MarkNotificationReadInputSchema>;

/**
 * Schema for markAllNotificationsRead tool input
 */
export const MarkAllNotificationsReadInputSchema = z.object({
  confirm: z
    .boolean()
    .optional()
    .describe('Confirmation flag (not required, used for explicit confirmation)'),
});

export type MarkAllNotificationsReadInput = z.infer<typeof MarkAllNotificationsReadInputSchema>;

/**
 * Schema for deleteNotification tool input
 */
export const DeleteNotificationInputSchema = z.object({
  notificationId: z.string().describe('The Convex ID of the notification to delete'),
});

export type DeleteNotificationInput = z.infer<typeof DeleteNotificationInputSchema>;

/**
 * Schema for clearAllNotifications tool input
 */
export const ClearAllNotificationsInputSchema = z.object({
  confirm: z
    .boolean()
    .optional()
    .describe('Confirmation flag (not required, used for explicit confirmation)'),
});

export type ClearAllNotificationsInput = z.infer<typeof ClearAllNotificationsInputSchema>;

// =============================================================================
// Settings Tool Schemas
// =============================================================================

/**
 * Schema for updateSettings tool input
 */
export const UpdateSettingsInputSchema = z.object({
  settings: z
    .object({
      // Notification settings
      emailNotificationsEnabled: z.boolean().optional(),
      pushNotificationsEnabled: z.boolean().optional(),
      emailDeadlineReminders: z.boolean().optional(),

      // Calendar settings
      calendarSyncEnabled: z.boolean().optional(),
      calendarSyncPwd: z.boolean().optional(),
      calendarSyncEta9089: z.boolean().optional(),
      calendarSyncI140: z.boolean().optional(),
      calendarSyncRfe: z.boolean().optional(),
      calendarSyncRfi: z.boolean().optional(),
      calendarSyncRecruitment: z.boolean().optional(),
      calendarSyncFilingWindow: z.boolean().optional(),
      calendarSyncBiometrics: z.boolean().optional(),
      calendarSyncInterviews: z.boolean().optional(),
      calendarSyncWorkVisa: z.boolean().optional().describe('H-1B and H-2 dates'),
      calendarSyncEadAp: z.boolean().optional().describe('Work permit and travel document'),

      // Preference settings
      darkModeEnabled: z.boolean().optional(),
      privacyModeEnabled: z.boolean().optional().describe('Blur names and numbers while sharing the screen'),
      urgentDeadlineDays: z.number().int().min(1).max(30).optional(),
      reminderDaysBefore: z.array(z.number().int().min(1).max(90)).min(1).max(10).optional()
        .describe('Days before each deadline to send a reminder, e.g. [30, 14, 7, 1]'),
      quietHoursEnabled: z.boolean().optional(),
      quietHoursStart: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour').optional(),
      quietHoursEnd: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24-hour').optional(),
    })
    .describe('Settings to update (only include fields to change)'),
});

export type UpdateSettingsInput = z.infer<typeof UpdateSettingsInputSchema>;

// Three changes whose words are in create-tools.ts.

export const AddCasesByNumberInputSchema = z.object({ text: z.string().max(4000).describe('The case numbers, as pasted') });
export type AddCasesByNumberInput = z.infer<typeof AddCasesByNumberInputSchema>;

/** Never a kind the assistant doesn't read (PERSONAL_ONLY_BASES), nor "h1b", which removes an empty road. */
export const SetRoadGoalInputSchema = z.object({
  caseId: z.string(),
  goal: z.enum(['perm', 'niw', 'eb1a', 'family']),
});
export type SetRoadGoalInput = z.infer<typeof SetRoadGoalInputSchema>;

export const LabelDocumentInputSchema = z.object({
  caseId: z.string(),
  documentName: z.string(),
  category: z.enum(DOCUMENT_CATEGORIES).optional(),
  step: z.enum(['none', ...RECRUITMENT_STEPS.map((s) => s.key)]).optional().describe('The recruitment step it proves; none clears it'),
});
export type LabelDocumentInput = z.infer<typeof LabelDocumentInputSchema>;

// Following, exporting and inviting (reachActions.ts), their words in create-tools.ts too.

export const FollowCaseInputSchema = z.object({ caseId: z.string(), follow: z.boolean().describe('false stops') });
export type FollowCaseInput = z.infer<typeof FollowCaseInputSchema>;

export const FollowReceiptInputSchema = z.object({
  caseId: z.string(),
  receipt: z.string().max(40).optional().describe('The receipt number on the case, or its form ("I-485")'),
  follow: z.boolean().describe('false stops'),
});
export type FollowReceiptInput = z.infer<typeof FollowReceiptInputSchema>;

export const ExportCasesInputSchema = z.object({
  format: z.enum(['csv', 'json']).optional().describe('csv unless they ask for json'),
  status: z.enum(CASE_STATUSES).optional().describe('Stage'),
  progressStatus: z.enum(PROGRESS_STATUSES).optional(),
  searchQuery: z.string().max(100).optional(),
  favoritesOnly: z.boolean().optional().describe('Bookmarked cases only'),
  kind: z.enum([...CASE_TYPES, 'work-visa']).optional().describe('Kind of case'),
  includeClosed: z.boolean().optional().describe('Closed and completed cases too'),
});
export type ExportCasesInput = z.infer<typeof ExportCasesInputSchema>;

/** One case and one address: a card never writes to two people. */
export const InviteInputSchema = z.object({
  caseId: z.string(),
  email: z.string().max(EMAIL_MAX).describe('One address, exactly as the person typed it in this chat'),
});
export type InviteInput = z.infer<typeof InviteInputSchema>;

export const StartFamilyCaseInputSchema = z.object({
  whose: z.enum(['spouse', 'child']),
  onMyPetition: z.boolean().optional().describe('True: on your petition, with its category and priority date; false: a case of their own. Ask when unknown'),
  h4: z.enum(['workPermit', 'status']).optional().describe("An H-4 case through the person's H-1B instead: a spouse's work permit, or a spouse's or child's status alone"),
  mainCaseId: z.string().optional().describe("The main applicant's case; left out, the person's own"),
});
export type StartFamilyCaseInput = z.infer<typeof StartFamilyCaseInputSchema>;

export const AnswerSuggestedDateInputSchema = z.object({
  caseId: z.string(),
  field: z.enum(SUGGESTED_DATE_FIELDS).optional().describe('Which step, when more than one waits'),
  add: z.boolean().optional().describe('true adds it, false leaves it out; left out, the waiting dates are listed'),
});
export type AnswerSuggestedDateInput = z.infer<typeof AnswerSuggestedDateInputSchema>;

export const RemoveReminderRecipientInputSchema = z.object({ caseId: z.string() });
export type RemoveReminderRecipientInput = z.infer<typeof RemoveReminderRecipientInputSchema>;

export const RestoreCaseInputSchema = z.object({
  name: z.string().max(100).optional().describe('Words from its employer, job or worker, as the person said them'),
  deletedId: z.string().optional().describe('Only one an earlier answer of this tool gave'),
});
export type RestoreCaseInput = z.infer<typeof RestoreCaseInputSchema>;

export const SetBulletinAlertInputSchema = z.object({ caseId: z.string(), on: z.boolean() });
export type SetBulletinAlertInput = z.infer<typeof SetBulletinAlertInputSchema>;

export const LinkFamilyCaseInputSchema = z.object({
  caseId: z.string().describe("The spouse's or child's case"),
  mainCaseId: z.string().optional().describe("The main applicant's case to link it to; leave out to unlink"),
  role: z.enum(['spouse', 'child']).optional().describe('Whose case it is, as the person said; needed to link'),
});
export type LinkFamilyCaseInput = z.infer<typeof LinkFamilyCaseInputSchema>;

export const ChangeClientLinkInputSchema = z.object({
  caseId: z.string(),
  change: z.enum(['end', 'resend']).describe('end stops sharing or withdraws the invitation; resend emails it once more'),
  email: z.string().max(EMAIL_MAX).optional().describe('Only an address the person typed in this chat'),
});
export type ChangeClientLinkInput = z.infer<typeof ChangeClientLinkInputSchema>;

/**
 * Schema for getSettings tool input
 */
export const GetSettingsInputSchema = z.object({
  category: z
    .enum(['all', 'notifications', 'calendar', 'preferences'])
    .optional()
    .describe('Category of settings to retrieve (default: all)'),
});

export type GetSettingsInput = z.infer<typeof GetSettingsInputSchema>;

// =============================================================================
// Bulk Operation Tool Schemas
// =============================================================================

/**
 * Common filter options for bulk operations
 * When `all: true`, these filters determine which cases are affected
 */
const BulkFilterSchema = z.object({
  caseIds: z.array(z.string()).max(500).optional()
    .describe(`The cases to change (${WHICH_CASES}).`),
  all: z.boolean().optional()
    .describe('Only when the person means every case they have (optionally narrowed by filterByStatus). Ignored when caseIds is sent.'),
  filterByStatus: z.enum(CASE_STATUSES).optional()
    .describe('With all=true, only cases at this stage'),
});

/**
 * Schema for bulkUpdateStatus tool input
 */
export const BulkUpdateStatusInputSchema = BulkFilterSchema.extend({
  status: z.enum(CASE_STATUSES).describe('New status for all cases'),
  reason: z.string().optional().describe('Reason for bulk update'),
});

export type BulkUpdateStatusInput = z.infer<typeof BulkUpdateStatusInputSchema>;

/**
 * Schema for bulkArchiveCases tool input
 */
export const BulkArchiveCasesInputSchema = BulkFilterSchema.extend({
  reason: z.string().optional().describe('Reason for bulk archive'),
});

export type BulkArchiveCasesInput = z.infer<typeof BulkArchiveCasesInputSchema>;

/**
 * Schema for bulkDeleteCases tool input
 */
export const BulkDeleteCasesInputSchema = BulkFilterSchema.extend({
  confirmPhrase: z.string().optional().describe('Confirmation phrase for extra safety'),
});

export type BulkDeleteCasesInput = z.infer<typeof BulkDeleteCasesInputSchema>;

/**
 * Schema for bulkCalendarSync tool input
 */
export const BulkCalendarSyncInputSchema = BulkFilterSchema.extend({
  enabled: z.boolean().describe('true to enable sync, false to disable sync'),
});

export type BulkCalendarSyncInput = z.infer<typeof BulkCalendarSyncInputSchema>;

/**
 * Schema for bulkMarkCases tool input
 */
export const BulkMarkCasesInputSchema = BulkFilterSchema.extend({
  bookmarked: z.boolean().optional().describe('true to bookmark (favorite, star) the cases, false to remove the bookmark'),
  onTimeline: z.boolean().optional().describe('true to show the cases on the timeline, false to take them off it'),
});

export type BulkMarkCasesInput = z.infer<typeof BulkMarkCasesInputSchema>;

// =============================================================================
// Case CRUD Tool Schemas
// =============================================================================

/**
 * Case status enum matching Convex schema
 * Derived from CASE_STATUSES in statusTypes.ts (single source of truth)
 */
const CaseStatusEnum = z.enum(CASE_STATUSES);

/**
 * Progress status enum matching Convex schema
 * Derived from PROGRESS_STATUSES in statusTypes.ts (single source of truth)
 */
const ProgressStatusEnum = z.enum(PROGRESS_STATUSES);

/**
 * Priority level enum matching Convex schema
 */
const PriorityLevelEnum = z.enum(['low', 'normal', 'high', 'urgent']);

/**
 * I-140 category enum matching Convex schema
 */
const I140CategoryEnum = z.enum(I140_CATEGORIES);

/** Past the I-140, from convex/lib/perm/greenCard.ts: the path, the category with its subclass, a country code. */
const GreenCardPathEnum = z.enum(GREEN_CARD_PATHS);
const EbCategoryEnum = z.enum(EB_CATEGORIES);
/** A case's basis and a family case's category, from the same module. */
const CaseBasisEnum = z.enum(CASE_BASES);
const FamilyCategoryEnum = z.enum(FAMILY_CATEGORIES);
const CountryCodeString = z.string().refine((c) => isCountryCode(c), 'A two-letter country code, such as IN or MX');

/**
 * ISO date string pattern (YYYY-MM-DD)
 */
const ISODateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Must be YYYY-MM-DD format')
  .refine((d) => {
    const t = Date.parse(`${d}T00:00:00Z`);
    return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === d;
  }, 'Not a real calendar date');

/** A SOC code in either spelling, the shape the server accepts (convex/lib/socCode.ts). */
const SocCodeString = z.string().refine((c) => isSocCode(c), 'A SOC code looks like 15-1252 or 15-1252.00');

/** A title-length text field, at the server's cap. */
const ShortText = z.string().max(INPUT_LIMITS.SHORT);

/** The recruitment method keys the case form uses (20 CFR 656.17(e)). */
const RECRUITMENT_METHOD_KEYS = [
  'local_newspaper',
  'radio_ad',
  'tv_ad',
  'job_fair',
  'campus_placement',
  'trade_organization',
  'private_employment_firm',
  'employee_referral',
  'employer_website',
  'job_website_ad',
  'on_campus_recruitment',
] as const;

/** Wage in US dollars a year, cents allowed (the case form's "Annual wage in USD"). */
const WageDollars = z
  .number()
  .min(0)
  .max(10_000_000)
  .describe('Annual wage in US dollars, e.g. 137000 for $137,000 a year');

/**
 * Additional recruitment method schema
 */
const AdditionalRecruitmentMethodSchema = z.object({
  method: z.enum(RECRUITMENT_METHOD_KEYS).describe('Which recruitment method'),
  date: ISODateString.describe('The date it ran, or the first day for a posting that runs over a period (YYYY-MM-DD)'),
  endDate: ISODateString.optional().describe('Last day, for job_website_ad, employer_website and private_employment_firm'),
  description: z.string().max(500).optional().describe('Where it ran, e.g. the newspaper or website name'),
});

// =============================================================================
// RFI/RFE/Notes Array Schemas
// =============================================================================

/**
 * RFI Entry Schema (Request for Information from DOL)
 *
 * IMPORTANT: responseDueDate is AUTO-CALCULATED (+30 days from receivedDate)
 * (DOL's 30-day response window). Do NOT allow manual editing of this field.
 */
const RfiEntrySchema = z.object({
  id: z.string().describe('Unique ID for this RFI entry'),
  title: z.string().optional().describe('Short title/summary of the RFI'),
  description: z.string().optional().describe('Detailed description of what is being requested'),
  notes: z.string().optional().describe('Internal notes about the RFI'),
  receivedDate: ISODateString.describe('Date RFI was received (YYYY-MM-DD)'),
  responseDueDate: ISODateString.describe('Response due date - AUTO-CALCULATED (+30 days from receivedDate)'),
  responseSubmittedDate: ISODateString.optional().describe('Date response was submitted (YYYY-MM-DD). Null if not yet submitted.'),
  createdAt: z.number().describe('Unix timestamp when entry was created'),
});

/**
 * RFE Entry Schema (Request for Evidence from USCIS)
 *
 * Unlike RFI, responseDueDate is USER-EDITABLE as it varies by case complexity.
 */
const RfeEntrySchema = z.object({
  id: z.string().describe('Unique ID for this RFE entry'),
  title: z.string().optional().describe('Short title/summary of the RFE'),
  description: z.string().optional().describe('Detailed description of what evidence is needed'),
  notes: z.string().optional().describe('Internal notes about the RFE'),
  receivedDate: ISODateString.describe('Date RFE was received (YYYY-MM-DD)'),
  responseDueDate: ISODateString.describe('Response due date (YYYY-MM-DD) - User editable, check USCIS notice'),
  responseSubmittedDate: ISODateString.optional().describe('Date response was submitted (YYYY-MM-DD). Null if not yet submitted.'),
  createdAt: z.number().describe('Unix timestamp when entry was created'),
});

/**
 * Case Note Schema for journal entries
 *
 * Notes support priority, category, and optional due dates for follow-up tasks.
 */
const NoteSchema = z.object({
  id: z.string().describe('Unique ID for this note'),
  content: z.string().min(1).describe('Note content (required)'),
  createdAt: z.number().describe('Unix timestamp when note was created'),
  status: z.enum(['pending', 'done', 'deleted']).describe('Note status: pending (active), done (completed), deleted (soft delete)'),
  priority: z.enum(['high', 'medium', 'low']).optional().describe('Priority level for the note'),
  category: z.enum([
    'follow-up',
    'document',
    'client',
    'internal',
    'deadline',
    'other',
  ]).optional().describe('Category of the note'),
  dueDate: ISODateString.optional().describe('Due date for follow-up notes (YYYY-MM-DD)'),
});

/**
 * Document attachment schema
 */
const DocumentSchema = z.object({
  id: z.string().describe('Unique ID for this document'),
  name: z.string().describe('Document file name'),
  url: z.string().describe('Convex file storage URL'),
  mimeType: z.string().describe('MIME type of the document'),
  size: z.number().int().describe('File size in bytes'),
  uploadedAt: z.number().describe('Unix timestamp when document was uploaded'),
});

// Export schemas for use in chat route
export { RfiEntrySchema, RfeEntrySchema, NoteSchema, DocumentSchema };

/** An H-1B or H-2 case's own fields, without the ones its Privacy Policy line keeps for the person alone. */
export const ASSISTANT_WORK_VISA_FIELDS = WORK_VISA_TEXT_FIELDS.filter(
  (f) => !(PERSONAL_ONLY_FIELDS as readonly string[]).includes(f),
) as [WorkVisaTextField, ...WorkVisaTextField[]];

/** One list in place of a field each: most cases have none, and every field named here travels with every message. */
const WorkVisaDetails = z
  .array(z.object({ field: z.enum(ASSISTANT_WORK_VISA_FIELDS), value: z.string().max(50) }))
  .max(ASSISTANT_WORK_VISA_FIELDS.length)
  .describe('An H-1B or H-2 case\'s own dates (YYYY-MM-DD) and case or receipt numbers, one entry each');

/** The days decided after a filing was in (convex/lib/laterDecisions.ts), offered to the model only while they can be kept. */
const LATER_DECISION_INPUTS = {
  petitionRevokedDate: ISODateString.optional().describe("When USCIS revoked the approval of the case's own petition (the date on the notice)"),
  eadDenialDate: ISODateString.optional().describe('When the work permit (I-765) was denied (the date on the denial notice)'),
  apDenialDate: ISODateString.optional().describe('When the travel document (I-131) was denied (the date on the denial notice)'),
  eta9089BalcaDecisionDate: ISODateString.optional().describe("The date on BALCA's decision, whichever way it went"),
  h2PetitionDenialDate: ISODateString.optional().describe("When USCIS denied an H-2 case's I-129 petition"),
} satisfies Record<LaterDecisionField, unknown>;
const laterDecisionInputs = LATER_DECISIONS_OPEN ? LATER_DECISION_INPUTS : ({} as typeof LATER_DECISION_INPUTS);

/** What a case can hold that a new one and a change take alike, so a person adding one already under way loses nothing. */
const LIST_FLAG_INPUTS = {
  isPinned: z.boolean().optional(),
  showOnTimeline: z.boolean().optional().describe('false takes the case off the timeline, true puts it back'),
  caseNumber: z.string().max(100).optional().describe('DOL case number'),
  recruitmentApplicantsCount: z.number().int().min(0).max(100_000).optional(),
  recruitmentNotes: z.string().max(INPUT_LIMITS.MEDIUM).optional(),
  recruitmentSummaryCustom: z.string().max(INPUT_LIMITS.MEDIUM).optional(),
};

/** The days after a filing is in: the ETA 9089's answers and the I-140's. */
const AFTER_A_FILING_INPUTS = {
  eta9089AuditDate: ISODateString.optional().describe("The date on DOL's audit letter"),
  eta9089AuditDueDate: ISODateString.optional().describe('Only when the letter or an extension names a day other than the letter + 30 days'),
  eta9089AuditResponseDate: ISODateString.optional().describe('When the employer answered the audit letter'),
  eta9089ExpirationDate: ISODateString.optional(),
  eta9089DenialDate: ISODateString.optional().describe("The date on DOL's Final Determination letter denying certification"),
  eta9089ReconsiderationDate: ISODateString.optional().describe('When the employer asked the Certifying Officer to reconsider the denial'),
  eta9089ReconsiderationDeniedDate: ISODateString.optional().describe("The date on DOL's notice upholding the denial on reconsideration"),
  eta9089BalcaRequestDate: ISODateString.optional().describe('When the employer asked BALCA to review the denial'),
  i140ReceiptDate: ISODateString.optional(),
  i140ApprovalDate: ISODateString.optional(),
  i140DenialDate: ISODateString.optional(),
  i140ServiceCenter: z.string().max(100).optional(),
  ...laterDecisionInputs,
};

const EMPLOYER_KEPT_OMIT = Object.fromEntries(EMPLOYER_KEPT_FIELDS.map((field) => [field, true])) as Record<
  (typeof EMPLOYER_KEPT_FIELDS)[number],
  true
>;

/**
 * Schema for createCase tool input
 */
export const CreateCaseInputSchema = z.object({
  // Every field is optional: a person tracking their own case may know neither the employer nor the job title
  employerName: z
    .string()
    .optional()
    .describe('Name of the sponsoring employer (optional)'),
  foreignWorkerId: z
    .string()
    .optional()
    .describe('Foreign worker identifier - name or initials (optional)'),
  positionTitle: z
    .string()
    .optional()
    .describe('Job position title (optional)'),

  // Stage: follows the dates given, unless set by hand
  caseStatus: CaseStatusEnum.optional().describe(
    'The stage the person asked for. The new case\'s stage follows its dates; send the dates that put it there.'
  ),
  progressStatus: ProgressStatusEnum.optional(),
  setStageByHand: z.boolean().optional().describe(
    'Only when the person explicitly says to set the stage by hand without the dates'
  ),
  priorityLevel: PriorityLevelEnum.optional().describe(
    'Priority: low, normal, high, urgent (default: normal)'
  ),

  // Optional flags
  isProfessionalOccupation: z
    .boolean()
    .optional()
    .describe("Set to true if position requires Bachelor's degree or higher"),
  isFavorite: z.boolean().optional().describe('Bookmark the case (the person may also call it a favorite or a star)'),
  calendarSyncEnabled: z
    .boolean()
    .optional()
    .describe('Enable Google Calendar sync for deadlines (default: true)'),

  // Optional PWD dates
  pwdFilingDate: ISODateString.optional().describe('PWD filing date (YYYY-MM-DD)'),
  pwdDeterminationDate: ISODateString.optional().describe(
    'PWD determination date (YYYY-MM-DD). Auto-calculates expiration.'
  ),
  pwdExpirationDate: ISODateString.optional().describe('PWD expiration date (YYYY-MM-DD)'),
  pwdCaseNumber: z.string().optional().describe('PWD case number'),
  pwdWageLevel: z.string().optional().describe('Wage level (e.g., "Level II")'),
  pwdWageAmount: WageDollars.optional(),

  // Optional recruitment dates
  jobOrderStartDate: ISODateString.optional().describe(
    'Job order start date (YYYY-MM-DD)'
  ),
  jobOrderEndDate: ISODateString.optional().describe('Job order end date (YYYY-MM-DD)'),
  sundayAdFirstDate: ISODateString.optional().describe(
    'First Sunday newspaper ad date (YYYY-MM-DD, must be a Sunday unless noSundayPaper is true)'
  ),
  sundayAdSecondDate: ISODateString.optional().describe(
    'Second Sunday newspaper ad date (YYYY-MM-DD, after the first, a Sunday unless noSundayPaper is true), or the professional journal ad\'s date when sundayAdSecondInJournal is true'
  ),
  sundayAdSecondInJournal: z.boolean().optional().describe(SECOND_AD_JOURNAL),
  noSundayPaper: z.boolean().optional().describe(NO_SUNDAY_PAPER),
  sundayAdNewspaper: z.string().optional().describe('Newspaper name for Sunday ads'),
  sundayAdJournalName: z.string().max(200).optional().describe('The professional journal\'s name, when the second ad ran in one'),
  noticeOfFilingStartDate: ISODateString.optional().describe(
    'Notice of Filing posting start date (YYYY-MM-DD)'
  ),
  noticeOfFilingEndDate: ISODateString.optional().describe(
    'Notice of Filing posting end date (YYYY-MM-DD)'
  ),
  additionalRecruitmentMethods: z
    .array(AdditionalRecruitmentMethodSchema)
    .optional()
    .describe('Additional recruitment methods (3+ required for professional occupations)'),

  // Optional ETA 9089 dates
  eta9089FilingDate: ISODateString.optional().describe(
    'ETA 9089 filing date (YYYY-MM-DD)'
  ),
  eta9089CertificationDate: ISODateString.optional().describe(
    'ETA 9089 certification date (YYYY-MM-DD)'
  ),
  eta9089CaseNumber: z.string().optional().describe('ETA 9089 case number'),
  ...AFTER_A_FILING_INPUTS,
  ...LIST_FLAG_INPUTS,

  // Optional I-140 fields
  i140FilingDate: ISODateString.optional().describe('I-140 filing date (YYYY-MM-DD)'),
  i140ReceiptNumber: z.string().optional().describe('I-140 receipt number'),
  i140Category: I140CategoryEnum.optional().describe('I-140 category: EB-1, EB-2, EB-3'),
  i140PremiumProcessing: z
    .boolean()
    .optional()
    .describe('Whether premium processing was requested'),
  i140I907ReceivedDate: ISODateString.optional().describe('When USCIS received the I-907, if premium was asked for after filing'),
  retainedPriorityDate: ISODateString.optional().describe('An earlier priority date kept from another approved I-140'),

  // A family-based case: a relative's I-130 instead of PERM and the I-140 (convex/lib/perm/greenCard.ts)
  caseBasis: CaseBasisEnum.optional().describe('employment (PERM and the I-140, the default) or family (a relative\'s I-130). Chosen once, when the case is made'),
  familyCategory: FamilyCategoryEnum.optional().describe('A family case\'s category: IR (spouse, parent or child under 21 of a US citizen), F1, F2A, F2B, F3 or F4'),
  i130FilingDate: ISODateString.optional().describe('When USCIS received the I-130; a family case\'s priority date'),
  i130ReceiptDate: ISODateString.optional().describe('The date on the I-130 receipt notice'),
  i130ApprovalDate: ISODateString.optional().describe('When the I-130 was approved'),
  i130DenialDate: ISODateString.optional().describe('When the I-130 was denied (the date on the denial notice)'),
  i130ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-130'),

  // An H-1B or H-2 case
  caseType: z.enum(ASSISTANT_CASE_TYPES).optional().describe('The kind of case: a green card (the default), an H-1B, an H-2A or an H-2B'),
  workVisaDetails: WorkVisaDetails.optional(),
  h1bRecapturedDays: z.number().int().min(0).max(2190).optional().describe('An H-1B case: whole days spent outside the US, added back to the six years'),

  // Past the I-140: the green card
  greenCardPath: GreenCardPathEnum.optional().describe('adjustment (I-485 in the US) or consular (an immigrant visa abroad)'),
  ebCategory: EbCategoryEnum.optional().describe('Preference category with its subclass, e.g. EB-1A, EB-2-NIW, EB-3-other'),
  countryOfBirth: CountryCodeString.optional().describe('Two-letter country code of the country of birth, e.g. IN'),
  chargeabilityCountry: CountryCodeString.optional().describe('Two-letter code of the country charged, only when it differs from the country of birth'),
  i485FilingDate: ISODateString.optional().describe('When the I-485 (adjustment of status) was filed'),
  i485ReceiptDate: ISODateString.optional().describe('The date on the I-485 receipt notice'),
  i485BiometricsDate: ISODateString.optional().describe('The fingerprints (biometrics) appointment for the I-485'),
  i485TransferDate: ISODateString.optional().describe('When USCIS moved the I-485 to a field office'),
  i485InterviewDate: ISODateString.optional().describe('The I-485 interview'),
  i485ApprovalDate: ISODateString.optional().describe('When the I-485 was approved'),
  i485DenialDate: ISODateString.optional().describe('When the I-485 was denied (the date on the denial notice)'),
  eadFilingDate: ISODateString.optional().describe('When the work permit (I-765) was filed'),
  eadApprovalDate: ISODateString.optional().describe('When the work permit was approved'),
  eadExpirationDate: ISODateString.optional().describe('The end date printed on the work permit card'),
  apFilingDate: ISODateString.optional().describe('When the travel document (I-131, advance parole) was filed'),
  apApprovalDate: ISODateString.optional().describe('When the travel document was approved'),
  apExpirationDate: ISODateString.optional().describe('The end date printed on the travel document'),
  nvcSentDate: ISODateString.optional().describe('When USCIS sent the approved petition to the National Visa Center'),
  nvcReceivedDate: ISODateString.optional().describe('When the National Visa Center created the consular case'),
  nvcWelcomeLetterDate: ISODateString.optional().describe("The date on the National Visa Center's welcome letter"),
  nvcFeesPaidDate: ISODateString.optional().describe("When the last of the National Visa Center's fees was paid"),
  ds260SubmittedDate: ISODateString.optional().describe('When the DS-260 was submitted'),
  nvcDocumentarilyCompleteDate: ISODateString.optional().describe('When NVC said the case is documentarily complete (DQ)'),
  consularInterviewLetterDate: ISODateString.optional().describe('The date on the letter that set the consular interview'),
  consularInterviewDate: ISODateString.optional().describe('The immigrant visa interview at the consulate'),
  consularAdminProcessingDate: ISODateString.optional().describe('When 221(g) administrative processing began, after the interview'),
  cardProducedDate: ISODateString.optional().describe('When USCIS produced the green card'),
  cardReceivedDate: ISODateString.optional().describe('When the green card arrived: this makes the case complete'),
  i485ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-485'),
  eadReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the work permit'),
  apReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the travel document'),

  // Optional text fields
  internalCaseNumber: z.string().optional().describe('Internal case/matter number'),
  employerFein: z.string().optional().describe('Employer FEIN'),
  socCode: SocCodeString.optional().describe('SOC code, such as 15-1252'),
  socTitle: ShortText.optional().describe('SOC title, such as "Software Developers"'),
  jobOrderState: z.string().optional().describe('State for job order (e.g., "CA")'),
  jobDescriptionPositionTitle: ShortText.optional().describe('Position title for the job description'),
  jobDescription: z.string().max(JOB_DESCRIPTION_MAX).optional().describe('Job description text'),
});

export type CreateCaseInput = z.infer<typeof CreateCaseInputSchema>;

/** The same for someone waiting on their own case, without what stays with the employer (EMPLOYER_KEPT_FIELDS). */
export const CreateOwnCaseInputSchema = CreateCaseInputSchema.omit(EMPLOYER_KEPT_OMIT);

/** Text fields updateCase can clear (set to nothing). */
export const CLEARABLE_CASE_FIELDS = [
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
  'jobDescription',
  'jobDescriptionPositionTitle',
  'jobOrderStartDate',
  'jobOrderEndDate',
  'jobOrderState',
  'sundayAdFirstDate',
  'sundayAdSecondDate',
  'sundayAdNewspaper',
  'sundayAdJournalName',
  'noticeOfFilingStartDate',
  'noticeOfFilingEndDate',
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
  'i140ServiceCenter',
  'i140Category',
  'i140I907ReceivedDate',
  'retainedPriorityDate',
  ...ASSISTANT_WORK_VISA_FIELDS,
  'employerFein',
  'socCode',
  'socTitle',
  // A family case's I-130 and past the I-140
  ...ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  'greenCardPath',
  'ebCategory',
  'familyCategory',
  ...(LATER_DECISIONS_OPEN ? LATER_DECISION_FIELDS : []),
] as const;

const clearFieldsInput = (fields: readonly (typeof CLEARABLE_CASE_FIELDS)[number][]) =>
  z.array(z.enum(fields)).max(40).optional().describe('Fields to empty, when the person asks to remove a value');

const requestRefs = (about: string) =>
  z
    .array(
      z.object({
        type: z.enum(['RFI', 'RFE']),
        form: z.enum(ASSISTANT_RFE_FORMS).optional().describe('The form an RFE is about, when more than one RFE came the same day'),
        receivedDate: ISODateString,
      }),
    )
    .max(10)
    .optional()
    .describe(about);

/**
 * Schema for updateCase tool input.
 *
 * Every field is optional; only what's sent changes. Lists are never sent
 * whole: they're changed by the add and remove fields below, so adding one
 * recruitment method can't erase the others. The case's stage follows its
 * dates unless `setStageByHand` is true.
 */
export const UpdateCaseInputSchema = z.object({
  caseId: z.string().describe('The case id (_id from queryCases)'),

  // Identity
  employerName: z.string().min(1).max(500).optional(),
  foreignWorkerId: z.string().max(500).optional().describe("The foreign worker's name or initials"),
  positionTitle: z.string().min(1).max(500).optional(),

  // Stage
  caseStatus: CaseStatusEnum.optional().describe(
    'The stage the person asked for. The stage follows the dates: to move a case to a stage, send the date that gets it there (e.g. eta9089FilingDate for "ETA 9089 filed"). Only sent alone if setStageByHand is true.'
  ),
  progressStatus: ProgressStatusEnum.optional().describe('Progress within the stage; follows the dates like caseStatus'),
  setStageByHand: z.boolean().optional().describe(
    'Only when the person explicitly says to set the stage by hand without the date: the stage then stops following the dates'
  ),
  stageFollowsDates: z.boolean().optional().describe('true to let the dates set the stage again after it was set by hand'),
  priorityLevel: PriorityLevelEnum.optional(),

  // Flags
  isProfessionalOccupation: z.boolean().optional().describe("Requires a bachelor's degree or higher"),
  isFavorite: z.boolean().optional(),
  calendarSyncEnabled: z.boolean().optional(),
  ...LIST_FLAG_INPUTS,

  // Case numbers
  internalCaseNumber: z.string().max(100).optional().describe('The firm\'s own matter number'),
  pwdCaseNumber: z.string().max(100).optional(),
  eta9089CaseNumber: z.string().max(100).optional(),
  i140ReceiptNumber: z.string().max(100).optional(),

  // Prevailing wage
  pwdFilingDate: ISODateString.optional(),
  pwdDeterminationDate: ISODateString.optional().describe('Sets the PWD expiration too'),
  pwdExpirationDate: ISODateString.optional().describe('Usually worked out from the determination date'),
  pwdWageLevel: z.string().max(50).optional().describe('e.g. "Level II"'),
  pwdWageAmount: WageDollars.optional(),

  // Recruitment
  jobOrderStartDate: ISODateString.optional(),
  jobOrderEndDate: ISODateString.optional(),
  jobOrderState: z.string().max(2).optional().describe('Two-letter state code'),
  sundayAdFirstDate: ISODateString.optional().describe('Must be a Sunday unless noSundayPaper is true'),
  sundayAdSecondDate: ISODateString.optional().describe('Must be later than the first, and a Sunday unless noSundayPaper is true; any day when sundayAdSecondInJournal is true'),
  sundayAdSecondInJournal: z.boolean().optional().describe(SECOND_AD_JOURNAL),
  noSundayPaper: z.boolean().optional().describe(NO_SUNDAY_PAPER),
  sundayAdNewspaper: z.string().max(500).optional(),
  sundayAdJournalName: z.string().max(200).optional(),
  noticeOfFilingStartDate: ISODateString.optional(),
  noticeOfFilingEndDate: ISODateString.optional(),
  addRecruitmentMethods: z
    .array(AdditionalRecruitmentMethodSchema)
    .max(20)
    .optional()
    .describe('Recruitment methods to ADD; the ones already on the case stay'),
  removeRecruitmentMethods: z
    .array(z.object({ method: z.enum(RECRUITMENT_METHOD_KEYS), date: ISODateString }))
    .max(20)
    .optional()
    .describe('Recruitment methods to remove, matched by method and date'),

  // ETA 9089
  eta9089FilingDate: ISODateString.optional(),
  eta9089CertificationDate: ISODateString.optional().describe('Sets the ETA 9089 expiration too (certification + 179 days)'),
  ...AFTER_A_FILING_INPUTS,

  // I-140
  i140FilingDate: ISODateString.optional(),
  i140Category: I140CategoryEnum.optional(),
  i140PremiumProcessing: z.boolean().optional(),
  i140I907ReceivedDate: ISODateString.optional().describe('When USCIS received the I-907, if premium was asked for after filing'),
  retainedPriorityDate: ISODateString.optional().describe('An earlier priority date kept from another approved I-140'),

  // A family case's category and I-130 (its basis is chosen once, when the case is made)
  familyCategory: FamilyCategoryEnum.optional().describe('A family case\'s category: IR (spouse, parent or child under 21 of a US citizen), F1, F2A, F2B, F3 or F4'),
  i130FilingDate: ISODateString.optional().describe('When USCIS received the I-130; a family case\'s priority date'),
  i130ReceiptDate: ISODateString.optional().describe('The date on the I-130 receipt notice'),
  i130ApprovalDate: ISODateString.optional().describe('When the I-130 was approved'),
  i130DenialDate: ISODateString.optional().describe('When the I-130 was denied (the date on the denial notice)'),
  i130ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-130'),

  // An H-1B or H-2 case
  workVisaDetails: WorkVisaDetails.optional(),
  h1bRecapturedDays: z.number().int().min(0).max(2190).optional().describe('An H-1B case: whole days spent outside the US, added back to the six years'),

  // Past the I-140: the green card
  greenCardPath: GreenCardPathEnum.optional().describe('adjustment (I-485 in the US) or consular (an immigrant visa abroad)'),
  ebCategory: EbCategoryEnum.optional().describe('Preference category with its subclass, e.g. EB-1A, EB-2-NIW, EB-3-other'),
  countryOfBirth: CountryCodeString.optional().describe('Two-letter country code of the country of birth, e.g. IN'),
  chargeabilityCountry: CountryCodeString.optional().describe('Two-letter code of the country charged, only when it differs from the country of birth'),
  i485FilingDate: ISODateString.optional().describe('When the I-485 (adjustment of status) was filed'),
  i485ReceiptDate: ISODateString.optional().describe('The date on the I-485 receipt notice'),
  i485BiometricsDate: ISODateString.optional().describe('The fingerprints (biometrics) appointment for the I-485'),
  i485TransferDate: ISODateString.optional().describe('When USCIS moved the I-485 to a field office'),
  i485InterviewDate: ISODateString.optional().describe('The I-485 interview'),
  i485ApprovalDate: ISODateString.optional().describe('When the I-485 was approved'),
  i485DenialDate: ISODateString.optional().describe('When the I-485 was denied (the date on the denial notice)'),
  eadFilingDate: ISODateString.optional().describe('When the work permit (I-765) was filed'),
  eadApprovalDate: ISODateString.optional().describe('When the work permit was approved'),
  eadExpirationDate: ISODateString.optional().describe('The end date printed on the work permit card'),
  apFilingDate: ISODateString.optional().describe('When the travel document (I-131, advance parole) was filed'),
  apApprovalDate: ISODateString.optional().describe('When the travel document was approved'),
  apExpirationDate: ISODateString.optional().describe('The end date printed on the travel document'),
  nvcSentDate: ISODateString.optional().describe('When USCIS sent the approved petition to the National Visa Center'),
  nvcReceivedDate: ISODateString.optional().describe('When the National Visa Center created the consular case'),
  nvcWelcomeLetterDate: ISODateString.optional().describe("The date on the National Visa Center's welcome letter"),
  nvcFeesPaidDate: ISODateString.optional().describe("When the last of the National Visa Center's fees was paid"),
  ds260SubmittedDate: ISODateString.optional().describe('When the DS-260 was submitted'),
  nvcDocumentarilyCompleteDate: ISODateString.optional().describe('When NVC said the case is documentarily complete (DQ)'),
  consularInterviewLetterDate: ISODateString.optional().describe('The date on the letter that set the consular interview'),
  consularInterviewDate: ISODateString.optional().describe('The immigrant visa interview at the consulate'),
  consularAdminProcessingDate: ISODateString.optional().describe('When 221(g) administrative processing began, after the interview'),
  cardProducedDate: ISODateString.optional().describe('When USCIS produced the green card'),
  cardReceivedDate: ISODateString.optional().describe('When the green card arrived: this makes the case complete'),
  i485ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-485'),
  eadReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the work permit'),
  apReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the travel document'),

  // Job description and position
  jobDescription: z.string().max(JOB_DESCRIPTION_MAX).optional(),
  jobDescriptionPositionTitle: ShortText.optional(),
  employerFein: z.string().max(20).optional(),
  socCode: SocCodeString.optional(),
  socTitle: ShortText.optional(),

  // RFI (DOL) and RFE (USCIS)
  addRfi: z
    .object({
      receivedDate: ISODateString,
      responseDueDate: ISODateString.optional().describe("The due day printed on DOL's letter, when the person gives it"),
      title: z.string().max(200).optional(),
      description: z.string().max(2000).optional(),
      answeredDate: ISODateString.optional().describe('When it was already answered, so it goes in answered'),
    })
    .optional()
    .describe('A new RFI from DOL. Its due date is filled in as received + 30 days unless the letter\'s own day is given. Only one open RFI at a time.'),
  rfiResponseDueDate: ISODateString.optional().describe('Sets the open RFI\'s due date to the day printed on DOL\'s letter'),
  rfiResponseSubmittedDate: ISODateString.optional().describe('Marks the open RFI as answered on this date, or corrects the day of the newest answered one'),
  addRfe: z
    .object({
      receivedDate: ISODateString,
      responseDueDate: ISODateString.describe('From the USCIS notice; ask for it'),
      title: z.string().max(200).optional(),
      description: z.string().max(2000).optional(),
      answeredDate: ISODateString.optional().describe('When it was already answered, so it goes in answered'),
    })
    .optional()
    .describe('A new RFE from USCIS. Only one open RFE per form at a time.'),
  rfeResponseSubmittedDate: ISODateString.optional().describe('Marks the open RFE as answered on this date, or corrects the day of the newest answered one'),
  rfeForm: z
    .enum(ASSISTANT_RFE_FORMS)
    .optional()
    .describe('The form an RFE is about (addRfe, rfeResponseSubmittedDate): the I-140 petition, the I-485, the work permit (I-765), the travel document (I-131), or an H-1B or H-2 case\'s petition (I-129). Ask when the case has more than one pending; without it, the I-140 (the I-129 on an H-1B or H-2 case)'),

  removeRequests: requestRefs('Requests to remove from the case, when the person says one is wrong or never happened. It takes its deadline and reminders with it'),
  clearRequestAnswers: requestRefs('Requests whose answered day to take back, so they are open again'),

  // Notes
  addNote: z
    .object({
      content: z.string().min(1).max(5000),
      priority: z.enum(['high', 'medium', 'low']).optional(),
      category: z.enum(['follow-up', 'document', 'client', 'internal', 'deadline', 'other']).optional(),
      dueDate: ISODateString.optional(),
    })
    .optional(),
  noteChanges: z
    .array(z.object({ id: z.string(), status: z.enum(['pending', 'done', 'deleted']) }))
    .max(50)
    .optional()
    .describe('Mark notes done or deleted by their id'),

  clearFields: clearFieldsInput(CLEARABLE_CASE_FIELDS),
});

export type UpdateCaseInput = z.infer<typeof UpdateCaseInputSchema>;

/** The same for someone waiting on their own case, without what stays with the employer (EMPLOYER_KEPT_FIELDS). */
export const UpdateOwnCaseInputSchema = UpdateCaseInputSchema.omit(EMPLOYER_KEPT_OMIT).extend({
  clearFields: clearFieldsInput(CLEARABLE_CASE_FIELDS.filter((field) => !(field in EMPLOYER_KEPT_OMIT))),
});

/** Opens the form for a new case or a change to one (src/app/api/chat/asked-tools.ts toolsForStep). */
export const OpenCaseFormInputSchema = z.object({ to: z.enum(['add', 'change']).describe('add a new case, or change one they have') });
export type OpenCaseFormInput = z.infer<typeof OpenCaseFormInputSchema>;
export const OPEN_CASE_FORM_DESCRIPTION = `Call this first when the person wants a case added or anything on a case changed (a date, a stage, a number, a note), or agrees to a change you offered. createCase or updateCase is there right after it. It changes nothing by itself.`;

/**
 * Schema for archiveCase tool input (soft delete)
 */
export const ArchiveCaseInputSchema = z.object({
  caseId: z.string().describe('The case id (_id from queryCases)'),
  reason: z
    .enum(['withdrawn', 'denied', 'other'])
    .optional()
    .describe('Why it is closing, if the person said: withdrawn, denied, or other'),
});

export type ArchiveCaseInput = z.infer<typeof ArchiveCaseInputSchema>;

/**
 * Schema for reopenCase tool input
 */
export const ReopenCaseInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the closed case to reopen (required)'),
});

export type ReopenCaseInput = z.infer<typeof ReopenCaseInputSchema>;

/**
 * Schema for deleteCase tool input
 */
export const DeleteCaseInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to delete (required)'),
  confirmationPhrase: z
    .string()
    .optional()
    .describe('User must confirm with case identifier for destructive action'),
});

export type DeleteCaseInput = z.infer<typeof DeleteCaseInputSchema>;

// =============================================================================
// Case CRUD Tool Definitions
// =============================================================================

/**
 * Create Case Tool
 *
 * Creates a new PERM case with the provided data.
 * Requires confirmation before execution.
 */
export const createCaseTool = tool({
  description: `Create a new PERM case in the system.

## WHEN TO USE:
- User explicitly asks to create a new case: "Create a case for TechCorp"
- User wants to add a new case: "Add a new case for John at ACME"
- User provides case details and wants to save: "Start a new PWD case"
- User confirms after you've gathered required info

## WHEN NOT TO USE:
- User is just asking questions about cases (use queryCases)
- User wants to edit an existing case (use updateCase)
- You're unsure if user wants to create (ask to confirm intent)

## FIELDS (all optional):
- employerName: Sponsoring employer name
- positionTitle: Job title
- foreignWorkerId: Foreign worker name or initials
Someone tracking their own case may know neither the employer nor the job title: create the case without them.

## OPTIONAL FIELDS:
All dates should be YYYY-MM-DD format. See input schema for full list.

## EXAMPLES:
- "Create case for TechCorp, John Doe, Software Engineer":
  { employerName: "TechCorp", foreignWorkerId: "John Doe", positionTitle: "Software Engineer" }
- "Add a PWD case for ACME":
  { employerName: "ACME", caseStatus: "pwd" }
- "Track my own I-485, filed March 3 2025":
  { i485FilingDate: "2025-03-03" }
- "Add my wife's family case: her F2A I-130 was filed June 2 2024":
  { caseBasis: "family", familyCategory: "F2A", i130FilingDate: "2024-06-02" }
A family-based case (a relative's I-130) has no employer, job, PWD, recruitment, ETA 9089 or I-140: send caseBasis "family" and none of those.

## NOTES:
- Always confirm details with user before creating
- Default caseStatus is "pwd" (earliest stage)
- Default progressStatus is "working"
- PWD expiration auto-calculates from determination date
- A note, an RFI or an RFE goes on afterwards with updateCase`,

  inputSchema: CreateCaseInputSchema,
});

/**
 * Update Case Tool
 *
 * Updates an existing PERM case with new data.
 * Only include fields that need to change.
 */
export const updateCaseTool = tool({
  description: `Change an existing PERM case. Send only the fields that change.

## BEFORE YOU CALL IT
- You need the case's _id: find it with queryCases (search by employer, worker, job title or any case number).
- Never invent or assume a date. If the person didn't give the date, ask for it ("What date was the ETA 9089 filed?"). Never use today's date unless they say today.

## THE STAGE FOLLOWS THE DATES
The case's stage (caseStatus, progressStatus) is worked out from its dates. To move a case, send the date that gets it there:
- PWD filed: pwdFilingDate. Recruitment: pwdDeterminationDate.
- ETA 9089 filed: eta9089FilingDate. Certified (I-140 stage): eta9089CertificationDate.
- I-140 filed: i140FilingDate. Approved: i140ApprovalDate.
If you send only a stage, the tool answers with the date it needs; ask the person for it. Set setStageByHand only when they explicitly want the stage set without the date. To close a case use archiveCase.

## LISTS ARE CHANGED, NEVER REPLACED
addRecruitmentMethods / removeRecruitmentMethods, addRfi / rfiResponseDueDate / rfiResponseSubmittedDate, addRfe / rfeResponseSubmittedDate, removeRequests / clearRequestAnswers, addNote / noteChanges. Everything already on the case stays.

## WHAT IT DOES FOR YOU
- PWD expiration from the determination date; ETA 9089 expiration (certification + 179 days); RFI due date (received + 30 days, unless the day on DOL's letter is given).
- Checks the change against the PERM rules first and tells you what's wrong instead of saving something else.

## THE RESULT
The result lists what was saved and the stage afterwards, read back from the case. Tell the person exactly that. If a field shows under notSaved, say so; never say it saved.

pwdWageAmount is annual US dollars (137000 = $137,000).`,

  inputSchema: UpdateCaseInputSchema,
});

/**
 * Archive Case Tool
 *
 * Closes a case by setting caseStatus to "closed".
 */
export const archiveCaseTool = tool({
  description: `Close (archive) a PERM case. The case and all its data stay, and reopenCase opens it again.

Use it when the person says close, archive, withdraw, or the case is finished. Use deleteCase only when they explicitly want it deleted, not closed.
Needs the case's _id (queryCases). If it's already closed, the tool says so.
reason: withdrawn, denied or other, only if the person said why.`,

  inputSchema: ArchiveCaseInputSchema,
});

/**
 * Reopen Case Tool
 *
 * Reopens a closed case, recalculating the appropriate status.
 */
export const reopenCaseTool = tool({
  description: `Reopen a closed PERM case.

## WHEN TO USE:
- User wants to reopen a completed case: "Reopen the TechCorp case"
- Case was closed prematurely: "This case isn't actually done"
- Need to continue work on a closed case

## WHEN NOT TO USE:
- Case is not closed (already active)
- The case was deleted: the owner restores a deleted case from Settings (Support, Recently deleted) for 30 days, or you do with restoreCase
- You don't have the caseId

## BEHAVIOR:
- Recalculates appropriate caseStatus based on case data
- Determines correct progressStatus based on PERM workflow
- For example: if I-140 is approved, stays at i140 stage

## EXAMPLES:
- "Reopen case": { caseId: "abc123" }

## NOTES:
- Only works on cases with caseStatus: "closed"
- Status is automatically determined based on case data`,

  inputSchema: ReopenCaseInputSchema,
});

/**
 * Delete Case Tool
 *
 * Deletes a case: its owner can restore it from Settings for 30 days, without its documents and recruitment log.
 * DESTRUCTIVE - always requires confirmation.
 */
export const deleteCaseTool = tool({
  description: `Delete a PERM case. It can be restored for 30 days (restoreCase, or Settings, Support, Recently deleted), but its uploaded documents and recruitment log are erased at once and never come back.

## WHEN TO USE:
- User explicitly asks to delete the case, not close it
- User confirms they want it removed
- After user acknowledges its documents and recruitment log are erased at once

## WHEN NOT TO USE:
- User just wants to "delete" a case (use archiveCase for soft delete)
- User hasn't confirmed they want it deleted
- You're unsure of user's intent

## BEHAVIOR:
- Case leaves the account; a copy is kept 30 days so the owner can restore it from Settings, then erased
- Its uploaded documents and recruitment log are erased at once
- Calendar events are deleted
- For 30 days restoreCase brings the case back from the chat too, without its documents and recruitment log

## EXAMPLES:
- "Permanently delete": { caseId: "abc123" }

## NOTES:
- ALWAYS use archiveCase first unless user explicitly says "permanent"
- ALWAYS ask for confirmation before executing
- This is a DESTRUCTIVE action`,

  inputSchema: DeleteCaseInputSchema,
});

// =============================================================================
// Job Description Template Tool Schemas
// =============================================================================

/**
 * Schema for listJobDescriptionTemplates tool input
 */
export const ListJobDescriptionTemplatesInputSchema = z.object({
  searchQuery: z
    .string()
    .optional()
    .describe('Optional search query to filter templates by name (position title)'),
});

export type ListJobDescriptionTemplatesInput = z.infer<typeof ListJobDescriptionTemplatesInputSchema>;

/**
 * Schema for createJobDescriptionTemplate tool input
 */
export const CreateJobDescriptionTemplateInputSchema = z.object({
  name: z
    .string()
    .min(1)
    .describe('Template name (usually the position title, e.g., "Software Engineer")'),
  description: z
    .string()
    .min(1)
    .max(JOB_DESCRIPTION_MAX)
    .describe('Job description text (max 50,000 characters)'),
});

export type CreateJobDescriptionTemplateInput = z.infer<typeof CreateJobDescriptionTemplateInputSchema>;

/**
 * Schema for updateJobDescriptionTemplate tool input
 */
export const UpdateJobDescriptionTemplateInputSchema = z.object({
  templateId: z.string().describe('The Convex ID of the template to update'),
  name: z
    .string()
    .min(1)
    .optional()
    .describe('New template name (position title)'),
  description: z
    .string()
    .min(1)
    .max(JOB_DESCRIPTION_MAX)
    .optional()
    .describe('New job description text (max 50,000 characters)'),
});

export type UpdateJobDescriptionTemplateInput = z.infer<typeof UpdateJobDescriptionTemplateInputSchema>;

/**
 * Schema for deleteJobDescriptionTemplate tool input
 */
export const DeleteJobDescriptionTemplateInputSchema = z.object({
  templateId: z.string().describe('The Convex ID of the template to delete'),
});

export type DeleteJobDescriptionTemplateInput = z.infer<typeof DeleteJobDescriptionTemplateInputSchema>;

// =============================================================================
// PUBLIC RECORDS (read-only): the same reads as the /v1 API and the MCP server
// =============================================================================

const SPONSOR_KINDS = ['employer', 'law firm', 'occupation', 'city', 'industry', 'country', 'state'] as const;

export const LookupDolCaseInputSchema = z.object({
  caseNumber: z.string().max(1200).describe('A DOL case number as printed: G-100-26045-123456 (PERM), P-100-... (wage request), I-200-... (H-1B LCA), H-300-... (H-2A). Several, up to 25, comma-joined.'),
});
export const FindDolCaseInputSchema = z.object({
  employer: z.string().min(2).max(120).optional().describe("The employer's name."),
  job: z.string().max(80).optional().describe('Words of the job title.'),
  firm: z.string().min(2).max(120).optional().describe("The law firm's name. It finds decided cases only."),
  filed: z.string().max(10).optional().describe('One filing day, YYYY-MM-DD. Not with from or to.'),
  from: z.string().max(10).optional().describe('The first filing day of a range, YYYY-MM-DD.'),
  to: z.string().max(10).optional().describe('The last filing day of a range, YYYY-MM-DD.'),
  program: z
    .enum(FINDER_PROGRAMS)
    .optional()
    .describe('perm (the default), pwd (wage request), lca (H-1B), seasonal (H-2A, H-2B and CW-1 together), or h2a, h2b or cw1 alone.'),
  state: z.string().max(2).optional().describe("The worksite's state, two letters. Enough alone."),
  city: z.string().max(60).optional().describe("The worksite's city; it narrows another ask, never alone."),
  decidedFrom: z.string().max(10).optional().describe('The first day DOL decided cases in, YYYY-MM-DD.'),
  decidedTo: z.string().max(10).optional().describe('The last day DOL decided cases in, YYYY-MM-DD.'),
  wageMin: z.number().int().min(0).optional().describe('The lowest yearly wage, whole dollars.'),
  wageMax: z.number().int().min(0).optional().describe('The highest yearly wage, whole dollars.'),
  sort: z.enum(FINDER_SORTS).optional().describe('The order, by a column and asc or desc: newest filing first by default.'),
});
export const EstimateDecisionInputSchema = z.object({
  caseNumber: z.string().max(40).optional().describe('A PERM case number, a PERM wage request number, or an H-2A, H-2B or CW-1 application number.'),
  filed: z.string().max(10).optional().describe('A filing date, YYYY-MM-DD, when there is no case number.'),
});
export const DolQueueInputSchema = z.object({});
export const VisaBulletinInputSchema = z.object({
  month: z.string().max(7).optional().describe('YYYY-MM; leave out for the newest bulletin.'),
  category: z.string().max(12).optional().describe('With country and priorityDate: how many people are ahead of that date. EB-2, EB-3 or EW3.'),
  country: z.string().max(60).optional().describe('Country of birth.'),
  priorityDate: z.string().max(10).optional().describe('YYYY-MM-DD.'),
});
export const SearchSponsorsInputSchema = z.object({
  kind: z.enum(SPONSOR_KINDS).describe('What the name belongs to. country is the workers’ citizenship.'),
  name: z.string().max(120).optional().describe('Part of the name. Left out for a city, industry, country or state: the biggest first.'),
});
export const SponsorProfileInputSchema = z.object({
  kind: z.enum(SPONSOR_KINDS).describe('What the slug belongs to.'),
  slug: z.string().max(120).describe('The slug searchSponsors returned.'),
  time: z.string().max(22).optional().describe('Employers only: PERM cases filed, certified, denied and median days over whole months: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-07-01..2026-09-30) or all.'),
});
export const FindSocCodeInputSchema = z.object({
  query: z.string().min(2).max(80).describe('A job title or a SOC code.'),
});
export const UscisFiguresInputSchema = z.object({
  form: z.enum(['I-130', 'I-140', 'I-485', 'I-129', 'I-589']).optional().describe('I-140, I-485, I-130 for where the waiting petitions are held and each field office\'s pace, I-589 for asylum at each asylum office, or I-129 for how often a work visa petition gets a request for evidence. Needed unless premium is true.'),
  thisMonth: z.boolean().optional().describe('True for the I-140 or I-485 this month so far: approvals and denials by day, the pace, this week against last, and which filing months are being approved.'),
  time: z.string().max(22).optional().describe('How many of the form were approved and denied over a time: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-12-01..2026-12-15) or all. It answers with our count and USCIS\'s own monthly report: say which is which, and never add them. With the I-129, its evidence requests over those whole months instead.'),
  premium: z.boolean().optional().describe('True for premium processing instead: the clock, the fee and how often USCIS met it, for every form that can have it.'),
  visa: z.string().max(20).optional().describe('For the I-129 alone: h1b, l1a, l1b, l1, l1_blanket, o, p, r1, tn, h2a or h2b, for its months too. Every visa when left out.'),
  family: z.enum(QUARTERLY_FAMILIES).optional().describe("USCIS's quarterly figures instead: people with DACA or DACA requests, TPS, U visa, T visa, VAWA or juvenile (SIJ) petitions, waivers, or EB-5 petitions (I-526, I-526E). A withheld count is null, never zero."),
});
const planned = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional();
/** Recruitment dates to check before anyone saves them (recruitmentCheck.ts). */
export const RecruitmentDatesInputSchema = z.object({
  caseId: z.string().optional().describe("A saved case: its own dates are checked with the ones sent here"),
  pwdDeterminationDate: planned,
  pwdExpirationDate: planned,
  jobOrderStartDate: planned,
  jobOrderEndDate: planned,
  sundayAdFirstDate: planned,
  sundayAdSecondDate: planned,
  noticeOfFilingStartDate: planned,
  noticeOfFilingEndDate: planned,
  isProfessionalOccupation: z.boolean().optional(),
  sundayAdSecondInJournal: z.boolean().optional().describe("True only when they said the second ad runs in a professional journal"),
  noSundayPaper: z.boolean().optional().describe("True only when they said the area has no Sunday newspaper"),
});
export type RecruitmentDates = Omit<z.infer<typeof RecruitmentDatesInputSchema>, 'caseId'>;
export const H1bSixYearLimitInputSchema = z.object({
  start: z.string().max(10).describe('First day in H-1B status, or in L-1 status when that came first, YYYY-MM-DD.'),
  daysOutside: z.number().int().min(0).max(DAYS_OUTSIDE_MAX).optional().describe('Whole days spent outside the U.S. in that status, if they said.'),
  permFiled: z.string().max(10).optional().describe('The day the PERM was filed or is planned for, YYYY-MM-DD, if they said.'),
});
export const ReceiptSampleInputSchema = z.object({
  block: z
    .string()
    .max(12)
    .optional()
    .describe('A receipt block: IOE and five digits (IOE09366), or a service center one (EAC359021, SRC25304). Never a whole receipt number.'),
  form: z.string().max(12).optional().describe('A USCIS form, like I-485 or I-765. I-485 when left out.'),
  byMonth: z.boolean().optional().describe('True for the shares by the month USCIS received the cases instead of by block.'),
});
export const ConsulatesInputSchema = z.object({
  slug: z.string().max(120).optional().describe("One consulate: its slug from the list, its city or its country. Leave out for every consulate."),
  interviewFor: z.enum(["work", "student", "visitor"]).optional().describe("Which consulates have the shortest wait for a temporary visa's interview: work for H-1B, L, O or P; student for F, M or J; visitor for B-1 or B-2. Without slug."),
});
export const ImmigrationCourtsInputSchema = z.object({
  court: z.string().max(120).optional().describe("One immigration court, by its city or name. Every court when all are left out."),
  judge: z.string().max(120).optional().describe("One judge, by name."),
  judgesAt: z.string().max(120).optional().describe("A court, by its city or name: its judges, highest share of relief or protection first."),
});
export const TIMES_AT_PLACE_DESCRIPTION = `How long at one USCIS office, service center or consulate, for one form or every step: "how long at San Francisco for the I-485?". Takes the place's name as the person said it. Each source comes apart (people's reports, USCIS's posted time, our receipt sample): name each and never average them. A step under tooFewToTime has only a count.`;
export const TimesAtPlaceInputSchema = z.object({
  place: z.string().min(2).max(80).describe("The place in the person's own words, 'field office' or 'consulate' kept: 'San Jose field office', 'consulate in Mumbai', a city, or an office's three-letter code."),
  form: z.string().max(12).optional().describe('The form, whenever they name one: I-485 (its biometrics, interview, evidence requests and decision), I-765 for the work permit, I-131 for the travel document, I-140, I-130. Every step when left out.'),
  basis: z.enum(['employment', 'family']).optional().describe('family for a family-based case; employment-based when left out.'),
});
export const ReportedTimelinesInputSchema = z.object({
  office: z.string().max(3).optional().describe("A USCIS office's three-letter code, like SFV."),
  consulate: z.string().max(120).optional().describe("A consulate's slug, from the consulates tool."),
  basis: z
    .enum(['employment', 'family'])
    .optional()
    .describe("With office, or with view places: family for family-based cases, kept apart from employment-based ones."),
  view: z.enum(['places']).optional().describe('places: figures by place. Send one of step, office, center or consulate with it.'),
  step: z.string().max(30).optional().describe('With view places: a step id, like i485-ead, for that step at every place.'),
  center: z.string().max(3).optional().describe('With view places: a service center, NSC or TSC (Texas).'),
});
export const UscisStepTimesInputSchema = z.object({
  form: z.string().max(12).optional().describe('A USCIS form, like I-485 or I-765. Every form when left out.'),
  office: z.string().max(3).optional().describe("A USCIS office's three-letter code, like NBC. Every office together when left out."),
});
export const UscisProcessingTimesInputSchema = z.object({
  form: z.string().max(12).optional().describe('A USCIS form, like I-485, I-765 or I-130. Every form when left out.'),
  office: z
    .string()
    .max(6)
    .optional()
    .describe('The code USCIS posts an office\'s times under, like NBC or SCD. Never guess one: for a field office by its name, use timesAtPlace. With it, each time\'s history since March 2022 comes too.'),
  visa: z.string().max(20).optional().describe('One visa class\'s rows: o1, l1, e2, tn, p1, r1, student, b2 or reentry.'),
  zip: z.string().max(10).optional().describe('Their ZIP code: the offices that serve it.'),
  state: z.string().max(2).optional().describe('A state\'s two letters: the offices that serve it.'),
});
export const LcaWagesInputSchema = z.object({
  soc: z.string().max(10).describe("The occupation's SOC code, like 15-1252. Find it with findSocCode first."),
  state: z.string().max(2).optional().describe('The worksite state, as two letters.'),
  fiscalYear: z.string().max(4).optional().describe('One fiscal year. Every year when left out (the newest three with employer).'),
  employer: z.string().max(120).optional().describe("One employer's page slug from searchSponsors: what it offered for this job. Not with state."),
  levels: z.boolean().optional().describe("True for DOL's Level I to IV prevailing wages in each area of the state instead; needs state."),
});
export const UscisFilingChartsInputSchema = z.object({});
export const N400OfficesInputSchema = z.object({
  office: z.string().max(80).optional().describe("One USCIS field office by its city, like Chicago or Portland, Oregon. Leave out for every office."),
  filed: z.string().max(10).optional().describe("The month they filed the N-400, as YYYY-MM. With no office, the answer is for the whole country."),
});
export const BorderWaitsInputSchema = z.object({
  crossing: z.string().max(80).optional().describe("A land crossing by name or slug, like Peace Arch or San Ysidro. Leave out for every crossing's car wait."),
});
export const AirportWaitsInputSchema = z.object({
  airport: z.string().max(40).optional().describe('A US airport by code or city, like JFK or Miami. Leave out for every airport.'),
  weekday: z.string().max(10).optional().describe('A day of the week, with airport.'),
});
export const ImmigrationProgramsInputSchema = z.object({
  program: z.enum(['diversity-visa', 'refugee-admissions', 'humanitarian-parole']).optional().describe('Leave out for the three in short.'),
});
export const AccountNextCodesInputSchema = z.object({
  form: z.string().max(12).optional().describe('I-485, I-765 or I-140.'),
  code: z.string().max(8).optional().describe('The account code the person saw, like FTA0.'),
});
export const AccountUpdatesInputSchema = z.object({
  form: z.string().max(12).optional().describe('I-485, I-765 or I-140. Asked about everyone, send the form alone. Asked about their own case, send what it holds too: the narrowest group with figures is given, and it says which.'),
  office: z.string().max(60).optional().describe("A USCIS office's three-letter code."),
  center: z.string().max(3).optional().describe('NSC or TSC.'),
  category: z.string().max(40).optional().describe('A green card category, like eb2 or eb2-niw.'),
  country: z.string().max(60).optional().describe('A country of birth.'),
  code: z.string().max(8).optional().describe('silent, or an account code like FTA0.'),
});
export const EstimateAccuracyInputSchema = z.object({});
export const CalculateDateInputSchema = z.object({
  calculation: z.enum(DATE_CALCULATION_NAMES as [string, ...string[]]).describe('Which date.'),
  values: z.string().max(600).describe('The dates and answers it reads, as a query string: letterDate=2026-12-01.'),
});
export const WhichUscisFormInputSchema = z.object({
  step: z.string().max(40).optional().describe("Left out to start; then the step of the option they picked."),
});
export const MyRoadInputSchema = z.object({});
export const SharedCasesInputSchema = z.object({});
export const SHARED_CASES_DESCRIPTION = "The cases a law firm or another account shares with this person to read: what each case's page shows (stage, DOL's status, the firm's dates and case numbers). Use it when they ask about their case and none of their own is saved, or about a case shared with them.";
export const MyAlertsInputSchema = z.object({});
export const MY_ALERTS_DESCRIPTION = "What this person follows by email: DOL cases, USCIS receipts, receipt blocks, filing months, employers, the visa bulletin and the rest, with the newest status and the day it changed where there is one.";
export const MY_ROAD_DESCRIPTION = "What the person's own home page answers: the step they're at and for how long, when it should end, what's next and when, their place in line, their priority date against the newest visa bulletin, when their PERM can be filed, every deadline still ahead with its day, how others like them did, and what to do now. Call it first for any question about their own case.";
