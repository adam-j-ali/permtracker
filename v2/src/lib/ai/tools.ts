/**
 * AI SDK Tool Definitions
 *
 * Tool definitions for the PERM Tracker chat assistant.
 * These tools enable the LLM to query case data, search the knowledge base,
 * and search the web for current PERM information.
 *
 * IMPORTANT: These are tool DEFINITIONS only. The execute functions are
 * implemented in the API route handler, not here.
 *
 * @module tools
 */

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
  I140_CATEGORIES,
  isCountryCode,
} from '@convex/lib/perm/greenCard';
import { RFE_ENTRY_FORMS } from '@convex/lib/perm/rfeForms';
import { isSocCode } from '@convex/lib/socCode';
import { CASE_TYPES } from '@convex/lib/perm/workVisa';
import { LIST_SORTS } from '@/lib/cases/caseListAddress';
import { FINDER_PROGRAMS } from '@/lib/caseFinder';
import { FINDER_SORTS } from '@/lib/finderQuery';
import { INPUT_LIMITS } from '@convex/lib/validation';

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
/** The choice of a professional journal ad (convex/lib/perm/recruitment/journalAd.ts), as the chat may record it. */
const SECOND_AD_JOURNAL =
  'true only when the person says the second ad runs in a professional journal in place of a Sunday ad. A professional occupation only, and only where the job needs experience and an advanced degree and a professional journal would normally advertise it. Ask; never work it out from a date';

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
      '/settings?tab=notifications',
      '/settings?tab=calendar-sync',
      '/settings?tab=uscis-account',
      '/settings?tab=support',
    ])
    .describe('The page path to navigate to'),
  reason: z
    .string()
    .optional()
    .describe('Why navigating (shown to user in transition message)'),
  list: z
    .object({
      status: z.enum(CASE_STATUSES).optional().describe('Stage'),
      progressStatus: z.enum(PROGRESS_STATUSES).optional(),
      searchQuery: z.string().max(100).optional().describe('Words to look for in the list'),
      favoritesOnly: z.boolean().optional().describe('Bookmarked cases only'),
      kind: z.enum([...CASE_TYPES, 'work-visa']).optional().describe('Kind of case'),
      includeClosed: z.boolean().optional().describe('Closed and completed cases too'),
      sortBy: z.enum(LIST_SORTS).optional(),
      sortOrder: z.enum(['asc', 'desc']).optional(),
    })
    .optional()
    .describe('With path "/cases" only: open the list on this filter and order'),
});

export type NavigateInput = z.infer<typeof NavigateInputSchema>;

/**
 * Schema for viewCase tool input
 * Navigate to a specific case detail page
 */
export const ViewCaseInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to view'),
  section: z
    .enum(['overview', 'edit'])
    .optional()
    .describe('Which section to show (defaults to overview)'),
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
      'Specific fields to return. If omitted, returns common fields. Common fields: employerName, foreignWorkerId, positionTitle, caseStatus, progressStatus, pwdExpirationDate, eta9089FilingDate'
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
    .enum(['updated', 'created'])
    .optional()
    .describe(
      'Order of the cases returned: "updated" = most recently changed first (each case carries updatedAt), "created" = newest case first. Use "updated" with a small limit for "which case changed most recently?"'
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
      'Natural language search query about PERM regulations, deadlines, procedures, or requirements. Be specific for better results. E.g., "PWD expiration calculation" or "recruitment advertising requirements"'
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
// Tool Definitions
// =============================================================================

/**
 * Query Cases Tool
 *
 * Allows the LLM to query the user's PERM cases with flexible filters.
 * Supports filtering by status, deadlines, RFI/RFE, and text search.
 */
export const queryCasesTool = tool({
  description: `Query the user's PERM cases with flexible filters and field projection.

## WHEN TO USE:
- Questions about user's cases: "How many cases do I have?", "Show my recruitment cases"
- Deadline questions: "Which cases have overdue deadlines?", "Cases with deadlines this week"
- Status inquiries: "Cases waiting for intake", "Cases under review"
- RFI/RFE tracking: "Cases with pending RFI", "Show cases needing RFE response"
- Searching for specific cases: "Find the TechCorp case", "Cases for John Doe"
- Counting/aggregation: "Count my closed cases", "How many cases in PWD stage?"

## WHEN NOT TO USE:
- General PERM regulation questions (use searchKnowledge instead)
- Current processing times or news (use searchWeb instead)
- Questions not about the user's specific cases

## PARAMETERS SUMMARY:
- caseStatus: Filter by case stage (pwd, recruitment, eta9089, i140, i485, consular, complete, closed); complete means the green card arrived
- progressStatus: Filter by progress (working, waiting_intake, waiting_period, filed, approved, under_review, rfi_rfe)
- hasRfi/hasRfe: Filter for cases with active RFI/RFE (true/false)
- hasOverdueDeadline: Filter for overdue deadlines (true/false)
- deadlineWithinDays: Filter for deadlines within N days (number)
- searchText: Text search in employer name, position, foreign worker ID, notes
- isProfessionalOccupation: Filter by professional occupation status (true/false)
- fields: Specific fields to return (array of field names)
- countOnly: Return only count, not case data (default: false)
- limit: Max cases to return (default: 100)
- sortBy: "updated" (most recently changed first) or "created" (newest first)
- idsOnly: IMPORTANT for bulk operations! Returns minimal data for bulkCalendarSync, bulkUpdateStatus, etc.

## OUTPUT FORMAT:
- If countOnly=true: { count: number }
- Otherwise: { cases: array of case objects, count: total matching cases }

## EXAMPLES:
- "Cases in recruitment": { caseStatus: "recruitment" }
- "Overdue cases": { hasOverdueDeadline: true }
- "Count PWD cases": { caseStatus: "pwd", countOnly: true }
- "Cases due in 7 days": { deadlineWithinDays: 7 }
- "Find ACME Corp": { searchText: "ACME Corp" }
- "Which case changed most recently?": { sortBy: "updated", limit: 1, fields: ["employerName", "positionTitle", "updatedAt"] }
- "Professional occupation cases": { isProfessionalOccupation: true }
- "Count professional cases": { isProfessionalOccupation: true, countOnly: true }
- "Sync all cases to calendar" (bulk): { idsOnly: true } (use result for bulkCalendarSync)
- "Update all recruitment cases" (bulk): { caseStatus: "recruitment", idsOnly: true }`,

  inputSchema: QueryCasesInputSchema,
});

/**
 * Search Knowledge Tool
 *
 * Searches the PERM knowledge base using RAG (Retrieval Augmented Generation).
 * Contains regulatory information, deadlines, and procedures from perm_flow.md.
 */
export const searchKnowledgeTool = tool({
  description: `Search the PERM knowledge base for regulatory information, deadlines, and procedures.

## WHEN TO USE:
- PERM regulation questions: "What is the PWD expiration rule?", "How long is the filing window?"
- Process questions: "What are the recruitment steps?", "What documents are needed?"
- Deadline rules: "When must I-140 be filed?", "What is the 30-180 day rule?"
- Definition questions: "What is a prevailing wage?", "What is professional occupation?"
- Compliance questions: "What if PWD expires?", "Can I extend the filing window?"

## WHEN NOT TO USE:
- Questions about user's specific cases (use queryCases instead)
- Current processing times, news, or updates (use searchWeb instead)
- Questions clearly outside PERM scope

## PARAMETER:
- query: Natural language question about PERM regulations, deadlines, or procedures

## OUTPUT FORMAT:
{
  context: "Relevant text from knowledge base (concatenated)",
  sources: [{ title, source, section?, cfr? }]
}

## EXAMPLES:
- "PWD expiration": query = "How is PWD expiration date calculated?"
- "Filing window": query = "What is the 30-180 day ETA 9089 filing window?"
- "I-140 deadline": query = "How long after ETA certification must I-140 be filed?"`,

  inputSchema: SearchKnowledgeInputSchema,
});

/**
 * Search Web Tool
 *
 * Searches the web for current PERM information, processing times, and news.
 * Uses multi-provider web search with rate limit tracking.
 */
export const searchWebTool = tool({
  description: `Search the web for current PERM information, processing times, news, and updates.

## WHEN TO USE:
- Current processing times: "What is the current PERM processing time?", "How long is USCIS taking?"
- Recent news/updates: "Any changes to PERM rules?", "Latest DOL announcements"
- External resources: "Where can I check case status?", "DOL FLAG system"
- Trends and statistics: "PERM denial rates", "Common audit reasons"
- Information not in knowledge base

## WHEN NOT TO USE:
- Questions about user's specific cases (use queryCases instead)
- Standard PERM regulations already in knowledge base (use searchKnowledge instead)
- Information that requires authentication or user-specific data

## PARAMETER:
- query: Search query for web search. Be specific and include "PERM" for relevance

## OUTPUT FORMAT:
{
  results: [{ title, url, snippet }],
  query: "original search query"
}

## EXAMPLES:
- Processing times: query = "PERM processing times 2024"
- Audit trends: query = "PERM audit reasons DOL 2024"
- Status check: query = "DOL FLAG PERM case status lookup"`,

  inputSchema: SearchWebInputSchema,
});

/**
 * Navigate Tool
 *
 * Navigate to different pages within the PERM Tracker application.
 * Enables the LLM to help users navigate to relevant pages based on context.
 */
export const navigateTool = tool({
  description: `Navigate to a specific page in the PERM Tracker application.

## WHEN TO USE:
- User asks to go somewhere: "Take me to the dashboard", "Open settings", "Go to my cases"
- After completing a task that suggests navigation: "I've noted that, let me take you to the calendar"
- User needs to see specific content: "Show me notifications", "I need to create a new case"
- Contextual navigation: After discussing deadlines, offer to navigate to calendar

## WHEN NOT TO USE:
- User is asking a question (answer the question first, then offer navigation)
- Navigation would interrupt the user's current task
- The user is already on the requested page
- User wants to view a specific case (use viewCase instead)

## PATHS:
- /dashboard: Main dashboard with case overview and metrics
- /cases: List of all cases. "Sort my cases by employer" or "show only my PWD cases on the list": add list
- /cases/new: Create a new PERM case
- /calendar: Calendar view of deadlines and events
- /timeline: Overall timeline view across all cases
- /notifications: Notification center
- /settings: Settings, opens on the profile tab
- /settings?tab=notifications: Notification preferences
- /settings?tab=calendar-sync: Calendar sync settings
- /settings?tab=uscis-account: The browser extension and the reading of the person's own USCIS account
- /settings?tab=support: Support, data export and account deletion

## EXAMPLES:
- "Go to dashboard": { path: "/dashboard" }
- "Sort my cases by filing date, newest first": { path: "/cases", list: { sortBy: "etaFiled", sortOrder: "desc" } }
- "I need to add a case": { path: "/cases/new", reason: "Creating new PERM case" }
- "Show me my notifications": { path: "/notifications" }
- "Open calendar settings": { path: "/settings?tab=calendar-sync" }
- "Delete my account": { path: "/settings?tab=support" }`,

  inputSchema: NavigateInputSchema,
});

/**
 * View Case Tool
 *
 * Navigate to a specific case detail page by case ID.
 * Use when the user wants to see details of a particular case.
 */
export const viewCaseTool = tool({
  description: `Navigate to view a specific PERM case's detail page.

## WHEN TO USE:
- After finding a case via queryCases: "Let me show you the TechCorp case"
- User references a specific case: "Show me case details for [employer]"
- Following up on case discussion: "Here's that case you asked about"
- User wants to edit a case: "Edit the ACME Corp case"

## WHEN NOT TO USE:
- User wants to see a list of cases (use navigate to /cases instead)
- The case ID is unknown (use queryCases first to find it)
- User is asking general questions about a case (use queryCases instead)

## SECTIONS:
- overview: Main case details, status and timeline (default)
- edit: Edit mode for the case

## EXAMPLES:
- "Show TechCorp case": { caseId: "abc123" }
- "Edit ACME case": { caseId: "xyz789", section: "edit" }

## NOTE:
Always use queryCases first to find the caseId if not already known.`,

  inputSchema: ViewCaseInputSchema,
});

/**
 * Scroll To Tool
 *
 * Scroll to specific sections within the current page.
 * Useful for long pages or when directing attention to specific content.
 */
export const scrollToTool = tool({
  description: `Scroll to a specific section on the current page.

## WHEN TO USE:
- User asks about something visible on page: "Show me the deadlines section"
- After explaining something: "Let me scroll you to the relevant section"
- User seems lost on a long page: "Here's the form section you need"
- Highlighting specific content: "Look at the recent activity"

## WHEN NOT TO USE:
- User needs to go to a different page (use navigate instead)
- The target section doesn't exist on the current page
- User didn't ask to see something specific
- Navigation would be more appropriate than scrolling

## TARGETS:
- top: Top of the current page
- bottom: Bottom of the current page
- deadlines: Deadline section (on dashboard or case detail)
- recent-activity: Recent activity feed
- form-section: Main form section (on edit/create pages)
- timeline: Timeline section (on case detail page)

## EXAMPLES:
- "Show deadlines": { target: "deadlines" }
- "Go to top": { target: "top" }
- "Show me the form": { target: "form-section" }
- "Jump to bottom quickly": { target: "bottom", smooth: false }`,

  inputSchema: ScrollToInputSchema,
});

/**
 * Refresh Page Tool
 *
 * Refresh the current page to fetch the latest data.
 * Useful after changes or when data might be stale.
 */
export const refreshPageTool = tool({
  description: `Refresh the current page to get the latest data.

## WHEN TO USE:
- After making changes that affect displayed data
- When user reports stale data: "My case status isn't updated"
- Proactive refresh: "Let me refresh to show you the latest"
- After external changes: "If you just filed something, let me refresh"

## WHEN NOT TO USE:
- No changes have been made (unnecessary refresh)
- User wants to navigate to a different page
- Data is already current
- Would interrupt user's current activity (e.g., filling a form)

## EXAMPLES:
- "Refresh to see updates": { reason: "Fetching latest case data" }
- "Page might be stale": { reason: "Refreshing to show current status" }
- Just refresh: { }`,

  inputSchema: RefreshPageInputSchema,
});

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

      // Preference settings
      darkModeEnabled: z.boolean().optional(),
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
    .describe('The cases to change. For "the selected cases" use selectedCaseIds from getPageContext.'),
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
    'First Sunday newspaper ad date (YYYY-MM-DD, must be a Sunday)'
  ),
  sundayAdSecondDate: ISODateString.optional().describe(
    'Second Sunday newspaper ad date (YYYY-MM-DD, must be a Sunday, after first), or the professional journal ad\'s date when sundayAdSecondInJournal is true'
  ),
  sundayAdSecondInJournal: z.boolean().optional().describe(SECOND_AD_JOURNAL),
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

  // Optional I-140 fields
  i140FilingDate: ISODateString.optional().describe('I-140 filing date (YYYY-MM-DD)'),
  i140ReceiptNumber: z.string().optional().describe('I-140 receipt number'),
  i140Category: I140CategoryEnum.optional().describe('I-140 category: EB-1, EB-2, EB-3'),
  i140PremiumProcessing: z
    .boolean()
    .optional()
    .describe('Whether premium processing was requested'),

  // A family-based case: a relative's I-130 instead of PERM and the I-140 (convex/lib/perm/greenCard.ts)
  caseBasis: CaseBasisEnum.optional().describe('employment (PERM and the I-140, the default) or family (a relative\'s I-130). Chosen once, when the case is made'),
  familyCategory: FamilyCategoryEnum.optional().describe('A family case\'s category: IR (spouse, parent or child under 21 of a US citizen), F1, F2A, F2B, F3 or F4'),
  i130FilingDate: ISODateString.optional().describe('When USCIS received the I-130; a family case\'s priority date'),
  i130ReceiptDate: ISODateString.optional().describe('The date on the I-130 receipt notice'),
  i130ApprovalDate: ISODateString.optional().describe('When the I-130 was approved'),
  i130DenialDate: ISODateString.optional().describe('When the I-130 was denied (the date on the denial notice)'),
  i130ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-130'),

  // Past the I-140: the green card
  greenCardPath: GreenCardPathEnum.optional().describe('adjustment (I-485 in the US) or consular (an immigrant visa abroad)'),
  ebCategory: EbCategoryEnum.optional().describe('Preference category with its subclass, e.g. EB-1A, EB-2-NIW, EB-3-other'),
  countryOfBirth: CountryCodeString.optional().describe('Two-letter country code of the country of birth, e.g. IN'),
  chargeabilityCountry: CountryCodeString.optional().describe('Two-letter code of the country charged, only when it differs from the country of birth'),
  i485FilingDate: ISODateString.optional().describe('When the I-485 (adjustment of status) was filed'),
  i485ReceiptDate: ISODateString.optional().describe('The date on the I-485 receipt notice'),
  i485BiometricsDate: ISODateString.optional().describe('The fingerprints (biometrics) appointment for the I-485'),
  i485InterviewDate: ISODateString.optional().describe('The I-485 interview'),
  i485ApprovalDate: ISODateString.optional().describe('When the I-485 was approved'),
  i485DenialDate: ISODateString.optional().describe('When the I-485 was denied (the date on the denial notice)'),
  eadFilingDate: ISODateString.optional().describe('When the work permit (I-765) was filed'),
  eadApprovalDate: ISODateString.optional().describe('When the work permit was approved'),
  eadExpirationDate: ISODateString.optional().describe('The end date printed on the work permit card'),
  apFilingDate: ISODateString.optional().describe('When the travel document (I-131, advance parole) was filed'),
  apApprovalDate: ISODateString.optional().describe('When the travel document was approved'),
  apExpirationDate: ISODateString.optional().describe('The end date printed on the travel document'),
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
  'employerFein',
  'socCode',
  'socTitle',
  // A family case's I-130 and past the I-140
  ...ASSISTANT_GREEN_CARD_TEXT_FIELDS,
  'greenCardPath',
  'ebCategory',
  'familyCategory',
] as const;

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
  isPinned: z.boolean().optional(),
  calendarSyncEnabled: z.boolean().optional(),
  showOnTimeline: z.boolean().optional(),

  // Case numbers
  caseNumber: z.string().max(100).optional().describe('DOL case number'),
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
  sundayAdFirstDate: ISODateString.optional().describe('Must be a Sunday'),
  sundayAdSecondDate: ISODateString.optional().describe('Must be a later Sunday, or any day when sundayAdSecondInJournal is true'),
  sundayAdSecondInJournal: z.boolean().optional().describe(SECOND_AD_JOURNAL),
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
  recruitmentApplicantsCount: z.number().int().min(0).max(100_000).optional(),
  recruitmentNotes: z.string().max(INPUT_LIMITS.MEDIUM).optional(),
  recruitmentSummaryCustom: z.string().max(INPUT_LIMITS.MEDIUM).optional(),

  // ETA 9089
  eta9089FilingDate: ISODateString.optional(),
  eta9089AuditDate: ISODateString.optional().describe("The date on DOL's audit letter"),
  eta9089AuditDueDate: ISODateString.optional().describe('Only when the letter or an extension names a day other than the letter + 30 days'),
  eta9089AuditResponseDate: ISODateString.optional().describe('When the employer answered the audit letter'),
  eta9089CertificationDate: ISODateString.optional().describe('Sets the ETA 9089 expiration too (certification + 179 days)'),
  eta9089ExpirationDate: ISODateString.optional(),
  eta9089DenialDate: ISODateString.optional().describe("The date on DOL's Final Determination letter denying certification"),
  eta9089ReconsiderationDate: ISODateString.optional().describe('When the employer asked the Certifying Officer to reconsider the denial'),
  eta9089ReconsiderationDeniedDate: ISODateString.optional().describe("The date on DOL's notice upholding the denial on reconsideration"),
  eta9089BalcaRequestDate: ISODateString.optional().describe('When the employer asked BALCA to review the denial'),

  // I-140
  i140FilingDate: ISODateString.optional(),
  i140ReceiptDate: ISODateString.optional(),
  i140ApprovalDate: ISODateString.optional(),
  i140DenialDate: ISODateString.optional(),
  i140Category: I140CategoryEnum.optional(),
  i140PremiumProcessing: z.boolean().optional(),
  i140ServiceCenter: z.string().max(100).optional(),

  // A family case's category and I-130 (its basis is chosen once, when the case is made)
  familyCategory: FamilyCategoryEnum.optional().describe('A family case\'s category: IR (spouse, parent or child under 21 of a US citizen), F1, F2A, F2B, F3 or F4'),
  i130FilingDate: ISODateString.optional().describe('When USCIS received the I-130; a family case\'s priority date'),
  i130ReceiptDate: ISODateString.optional().describe('The date on the I-130 receipt notice'),
  i130ApprovalDate: ISODateString.optional().describe('When the I-130 was approved'),
  i130DenialDate: ISODateString.optional().describe('When the I-130 was denied (the date on the denial notice)'),
  i130ReceiptNumber: z.string().max(100).optional().describe('USCIS receipt number for the I-130'),

  // Past the I-140: the green card
  greenCardPath: GreenCardPathEnum.optional().describe('adjustment (I-485 in the US) or consular (an immigrant visa abroad)'),
  ebCategory: EbCategoryEnum.optional().describe('Preference category with its subclass, e.g. EB-1A, EB-2-NIW, EB-3-other'),
  countryOfBirth: CountryCodeString.optional().describe('Two-letter country code of the country of birth, e.g. IN'),
  chargeabilityCountry: CountryCodeString.optional().describe('Two-letter code of the country charged, only when it differs from the country of birth'),
  i485FilingDate: ISODateString.optional().describe('When the I-485 (adjustment of status) was filed'),
  i485ReceiptDate: ISODateString.optional().describe('The date on the I-485 receipt notice'),
  i485BiometricsDate: ISODateString.optional().describe('The fingerprints (biometrics) appointment for the I-485'),
  i485InterviewDate: ISODateString.optional().describe('The I-485 interview'),
  i485ApprovalDate: ISODateString.optional().describe('When the I-485 was approved'),
  i485DenialDate: ISODateString.optional().describe('When the I-485 was denied (the date on the denial notice)'),
  eadFilingDate: ISODateString.optional().describe('When the work permit (I-765) was filed'),
  eadApprovalDate: ISODateString.optional().describe('When the work permit was approved'),
  eadExpirationDate: ISODateString.optional().describe('The end date printed on the work permit card'),
  apFilingDate: ISODateString.optional().describe('When the travel document (I-131, advance parole) was filed'),
  apApprovalDate: ISODateString.optional().describe('When the travel document was approved'),
  apExpirationDate: ISODateString.optional().describe('The end date printed on the travel document'),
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
      title: z.string().max(200).optional(),
      description: z.string().max(2000).optional(),
    })
    .optional()
    .describe('A new RFI from DOL. Its due date is worked out (received + 30 days). Only one open RFI at a time.'),
  rfiResponseSubmittedDate: ISODateString.optional().describe('Marks the open RFI as answered on this date'),
  addRfe: z
    .object({
      receivedDate: ISODateString,
      responseDueDate: ISODateString.describe('From the USCIS notice; ask for it'),
      title: z.string().max(200).optional(),
      description: z.string().max(2000).optional(),
    })
    .optional()
    .describe('A new RFE from USCIS. Only one open RFE per form at a time.'),
  rfeResponseSubmittedDate: ISODateString.optional().describe('Marks the open RFE as answered on this date'),
  rfeForm: z
    .enum(RFE_ENTRY_FORMS)
    .optional()
    .describe('The form an RFE is about (addRfe, rfeResponseSubmittedDate): the I-140 petition, the I-485, the work permit (I-765), the travel document (I-131), or an H-1B or H-2 case\'s petition (I-129). Ask when the case has more than one pending; without it, the I-140 (the I-129 on an H-1B or H-2 case)'),

  // Notes and tags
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
  addTags: z.array(z.string().min(1).max(50)).max(20).optional(),
  removeTags: z.array(z.string().min(1).max(50)).max(20).optional(),

  clearFields: z
    .array(z.enum(CLEARABLE_CASE_FIELDS))
    .max(40)
    .optional()
    .describe('Fields to empty, when the person asks to remove a value'),
});

export type UpdateCaseInput = z.infer<typeof UpdateCaseInputSchema>;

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
 * Schema for deleteCase tool input (permanent delete)
 */
export const DeleteCaseInputSchema = z.object({
  caseId: z.string().describe('The Convex ID of the case to permanently delete (required)'),
  confirmationPhrase: z
    .string()
    .optional()
    .describe('User must confirm with case identifier for destructive action'),
});

export type DeleteCaseInput = z.infer<typeof DeleteCaseInputSchema>;

// =============================================================================
// Calendar Tool Definitions
// =============================================================================

/**
 * Sync to Calendar Tool
 *
 * Enables Google Calendar sync for a case's deadlines.
 */
export const syncToCalendarTool = tool({
  description: `Enable Google Calendar sync for a PERM case.

## WHEN TO USE:
- User asks to sync a case to their calendar: "Sync the TechCorp case to my calendar"
- User wants deadline reminders: "Add this case to my calendar"
- User wants to track a case's dates in Google Calendar

## WHEN NOT TO USE:
- User wants to unsync/remove from calendar (use unsyncFromCalendar)
- You don't have the caseId (use queryCases first)
- Calendar sync is already enabled for the case

## BEHAVIOR:
- Sets calendarSyncEnabled to true for the case
- Case deadlines will sync to user's Google Calendar
- Requires user's Google Calendar to be connected in settings

## EXAMPLES:
- "Sync to calendar": { caseId: "abc123" }
- "Add TechCorp to my calendar": { caseId: "xyz789" }

## NOTES:
- Use queryCases first if you need to find the case ID
- User must have Google Calendar connected for sync to work`,

  inputSchema: SyncToCalendarInputSchema,
});

/**
 * Unsync from Calendar Tool
 *
 * Disables Google Calendar sync for a case's deadlines.
 */
export const unsyncFromCalendarTool = tool({
  description: `Disable Google Calendar sync for a PERM case.

## WHEN TO USE:
- User asks to remove a case from their calendar: "Stop syncing TechCorp"
- User wants to disable calendar reminders: "Remove from calendar"
- User no longer wants deadline notifications in Google Calendar

## WHEN NOT TO USE:
- User wants to enable calendar sync (use syncToCalendar)
- You don't have the caseId (use queryCases first)
- Calendar sync is already disabled for the case

## BEHAVIOR:
- Sets calendarSyncEnabled to false for the case
- Removes case deadlines from user's Google Calendar
- Does not delete the case itself

## EXAMPLES:
- "Remove from calendar": { caseId: "abc123" }
- "Stop syncing TechCorp": { caseId: "xyz789" }

## NOTES:
- Use queryCases first if you need to find the case ID
- This only affects calendar sync, not the case itself`,

  inputSchema: UnsyncFromCalendarInputSchema,
});

// =============================================================================
// Notification Tool Definitions
// =============================================================================

/**
 * Mark Notification Read Tool
 *
 * Marks a single notification as read.
 */
export const markNotificationReadTool = tool({
  description: `Mark a single notification as read.

## WHEN TO USE:
- User asks to dismiss a specific notification
- User acknowledges a notification: "I've seen the deadline reminder"
- After displaying notification details to user

## WHEN NOT TO USE:
- User wants to mark ALL notifications as read (use markAllNotificationsRead)
- User wants to delete the notification (use deleteNotification)
- You don't have the notificationId

## BEHAVIOR:
- Sets the notification's isRead flag to true
- Notification remains in history but won't show as unread
- Updates unread count

## EXAMPLES:
- "Mark as read": { notificationId: "abc123" }
- "Dismiss this notification": { notificationId: "xyz789" }

## NOTES:
- Notification ID should come from a previous notification query
- This is different from deleting - the notification stays in history`,

  inputSchema: MarkNotificationReadInputSchema,
});

/**
 * Mark All Notifications Read Tool
 *
 * Marks all notifications as read. This is a destructive batch operation.
 */
export const markAllNotificationsReadTool = tool({
  description: `Mark ALL notifications as read. This is a batch operation.

## WHEN TO USE:
- User asks to clear all notifications: "Mark everything as read"
- User wants to dismiss all unread notifications
- User wants a clean notification inbox

## WHEN NOT TO USE:
- User wants to mark only ONE notification (use markNotificationRead)
- User wants to DELETE notifications (use deleteNotification or clearAllNotifications)
- User didn't explicitly ask for this batch action

## BEHAVIOR:
- Marks ALL user's notifications as read in one operation
- Does not delete notifications - they remain in history
- Resets unread count to 0

## EXAMPLES:
- "Mark all as read": { }
- "Clear my notifications": { confirm: true }

## NOTES:
- Always confirm with user before batch operations
- This affects ALL notifications, not just visible ones`,

  inputSchema: MarkAllNotificationsReadInputSchema,
});

/**
 * Delete Notification Tool
 *
 * Permanently deletes a single notification.
 */
export const deleteNotificationTool = tool({
  description: `Delete a single notification permanently.

## WHEN TO USE:
- User explicitly asks to delete a notification
- User wants to remove a notification from history
- Notification is no longer relevant

## WHEN NOT TO USE:
- User just wants to mark as read (use markNotificationRead)
- User wants to delete ALL notifications (use clearAllNotifications)
- You don't have the notificationId

## BEHAVIOR:
- Permanently removes the notification from the database
- Cannot be undone
- Updates notification count

## EXAMPLES:
- "Delete this notification": { notificationId: "abc123" }
- "Remove the deadline reminder": { notificationId: "xyz789" }

## NOTES:
- Notification ID should come from a previous notification query
- Consider marking as read instead unless user wants deletion`,

  inputSchema: DeleteNotificationInputSchema,
});

/**
 * Clear All Notifications Tool
 *
 * Deletes all READ notifications. This is a destructive batch operation.
 */
export const clearAllNotificationsTool = tool({
  description: `Delete all READ notifications permanently. This is a destructive batch operation.

## WHEN TO USE:
- User asks to clear notification history: "Delete all my old notifications"
- User wants to clean up read notifications
- User explicitly requests permanent deletion of notifications

## WHEN NOT TO USE:
- User wants to mark notifications as read (use markAllNotificationsRead)
- User wants to delete ONE notification (use deleteNotification)
- User didn't explicitly ask for permanent deletion

## BEHAVIOR:
- PERMANENTLY DELETES all read notifications
- Unread notifications are NOT affected
- Cannot be undone

## EXAMPLES:
- "Clear notification history": { }
- "Delete all read notifications": { confirm: true }

## NOTES:
- Always confirm with user - this is irreversible
- Only affects READ notifications, unread ones are preserved
- Use with caution`,

  inputSchema: ClearAllNotificationsInputSchema,
});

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
- PWD expiration auto-calculates from determination date`,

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
addRecruitmentMethods / removeRecruitmentMethods, addRfi / rfiResponseSubmittedDate, addRfe / rfeResponseSubmittedDate, addNote / noteChanges, addTags / removeTags. Everything already on the case stays.

## WHAT IT DOES FOR YOU
- PWD expiration from the determination date; ETA 9089 expiration (certification + 179 days); RFI due date (received + 30 days).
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

Use it when the person says close, archive, withdraw, or the case is finished. Use deleteCase only when they explicitly want it removed for good.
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
- The case was deleted: the owner restores a deleted case from Settings (Support, Recently deleted) for 30 days, never from the chat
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
  description: `Delete a PERM case. The chat can't bring it back: the owner can restore it from Settings (Support, Recently deleted) for 30 days, and its uploaded documents and recruitment log are erased at once and never come back.

## WHEN TO USE:
- User explicitly asks to delete the case, not close it
- User confirms they want it removed
- After user acknowledges its documents and recruitment log are erased at once

## WHEN NOT TO USE:
- User just wants to "delete" a case (use archiveCase for soft delete)
- User hasn't confirmed they want permanent deletion
- You're unsure of user's intent

## BEHAVIOR:
- Case leaves the account; a copy is kept 30 days so the owner can restore it from Settings, then erased
- Its uploaded documents and recruitment log are erased at once
- Calendar events are deleted
- CAN'T BE UNDONE FROM THE CHAT

## EXAMPLES:
- "Permanently delete": { caseId: "abc123" }

## NOTES:
- ALWAYS use archiveCase first unless user explicitly says "permanent"
- ALWAYS ask for confirmation before executing
- This is a DESTRUCTIVE action`,

  inputSchema: DeleteCaseInputSchema,
});

// =============================================================================
// Settings Tool Definitions
// =============================================================================

/**
 * Update Settings Tool
 *
 * Updates user settings and preferences.
 */
export const updateSettingsTool = tool({
  description: `Update user settings and preferences.

## WHEN TO USE:
- User asks to change notification settings: "Turn off email notifications"
- User wants to adjust calendar sync: "Enable calendar sync"
- User requests preference changes: "Set urgent deadline reminder to 5 days"
- User wants to configure quiet hours: "Enable quiet hours from 10pm to 8am"

## WHEN NOT TO USE:
- User is asking what their current settings are (use getSettings)
- User wants account-level changes (password, email) - those are not available here
- User asks about settings without wanting to change them

## SETTINGS CATEGORIES:
- Notifications: emailNotificationsEnabled, pushNotificationsEnabled, emailDeadlineReminders
- Calendar: calendarSyncEnabled, calendarSyncPwd, calendarSyncEta9089
- Preferences: darkModeEnabled, urgentDeadlineDays, reminderDaysBefore, quietHoursEnabled, quietHoursStart, quietHoursEnd

## EXAMPLES:
- "Turn off email notifications": { settings: { emailNotificationsEnabled: false } }
- "Enable push notifications and set urgent to 7 days": { settings: { pushNotificationsEnabled: true, urgentDeadlineDays: 7 } }
- "Disable calendar sync for PWD": { settings: { calendarSyncPwd: false } }

## NOTES:
- Only include settings that need to change
- Changes take effect immediately
- Some settings may require page refresh to be visible`,

  inputSchema: UpdateSettingsInputSchema,
});

/**
 * Get Settings Tool
 *
 * Retrieves current user settings.
 */
export const getSettingsTool = tool({
  description: `Get current user settings and preferences.

## WHEN TO USE:
- User asks what their current settings are: "What are my notification settings?"
- User wants to check a specific setting: "Is calendar sync enabled?"
- Before suggesting changes, to know current state
- User asks about their preferences: "Show my current preferences"

## WHEN NOT TO USE:
- User wants to CHANGE settings (use updateSettings)
- User is asking about case data (use queryCases)

## CATEGORIES:
- all: Returns all settings (default)
- notifications: Email and push notification settings
- calendar: Calendar sync settings
- preferences: Dark mode, deadline days, quiet hours

## EXAMPLES:
- "What are my settings?": { } or { category: "all" }
- "Show notification settings": { category: "notifications" }
- "Is calendar sync on?": { category: "calendar" }

## NOTES:
- Returns structured settings object
- Use before updateSettings to show current vs. proposed changes`,

  inputSchema: GetSettingsInputSchema,
});

// =============================================================================
// Bulk Operation Tool Definitions
// =============================================================================

/**
 * Bulk Update Status Tool
 *
 * Updates status for multiple cases at once.
 * DESTRUCTIVE - Always requires confirmation.
 */
export const bulkUpdateStatusTool = tool({
  description: `Update status for multiple cases at once.

## DESTRUCTIVE ACTION - Always requires confirmation

## WHEN TO USE:
- User asks to update status for multiple cases: "Change all PWD cases to recruitment"
- User wants to advance multiple cases: "Move all my cases to i140"

## WHEN NOT TO USE:
- Single case update (use updateCase instead)
- User hasn't specified the target status

## PARAMETERS:
Use EITHER "all" OR "caseIds", not both:
- all: true → Applies to ALL user's cases
- all: true + filterByStatus: "pwd" → Only PWD cases
- caseIds: ["id1", "id2"] → Specific cases only

## EXAMPLES:
- "Update all PWD cases to recruitment": { all: true, filterByStatus: "pwd", status: "recruitment" }
- "Move all my cases to i140": { all: true, status: "i140" }
- "Update these specific cases": { caseIds: ["id1", "id2"], status: "recruitment" }

## NOTES:
- PREFER { all: true } over querying IDs first - it's simpler and more efficient
- Always confirm with user before executing`,

  inputSchema: BulkUpdateStatusInputSchema,
});

/**
 * Bulk Archive Cases Tool
 *
 * Archives (closes) multiple cases at once.
 * DESTRUCTIVE - Always requires confirmation.
 */
export const bulkArchiveCasesTool = tool({
  description: `Archive (close) multiple cases at once.

## DESTRUCTIVE ACTION - Always requires confirmation

## WHEN TO USE:
- User asks to archive/close multiple cases: "Close all completed cases"
- User wants to clean up old cases: "Archive all i140 cases"

## WHEN NOT TO USE:
- Single case (use archiveCase instead)
- User wants to permanently delete (use bulkDeleteCases instead)

## PARAMETERS:
Use EITHER "all" OR "caseIds", not both:
- all: true → Applies to ALL user's cases
- all: true + filterByStatus: "i140" → Only I-140 cases
- caseIds: ["id1", "id2"] → Specific cases only

## EXAMPLES:
- "Archive all completed cases": { all: true, filterByStatus: "i140", reason: "Completed" }
- "Close all my cases": { all: true }
- "Archive these specific cases": { caseIds: ["id1", "id2"] }

## NOTES:
- PREFER { all: true } over querying IDs first - it's simpler and more efficient
- Always confirm with user before executing
- Can be undone individually with reopenCase`,

  inputSchema: BulkArchiveCasesInputSchema,
});

/**
 * Bulk Delete Cases Tool
 *
 * Deletes multiple cases at once: their owner can restore each from Settings for 30 days, without its documents
 * and recruitment log. DESTRUCTIVE - Always requires confirmation with extra warning.
 */
export const bulkDeleteCasesTool = tool({
  description: `Delete multiple cases at once. The chat can't bring them back: the owner can restore each from Settings (Support, Recently deleted) for 30 days, and their uploaded documents and recruitment logs are erased at once and never come back.

## HIGHLY DESTRUCTIVE - Requires explicit confirmation with warning

## WHEN TO USE:
- User explicitly asks to permanently delete multiple cases
- User is certain about bulk deletion and has been warned

## WHEN NOT TO USE:
- User wants to archive/close (use bulkArchiveCases instead)
- User is unsure or hasn't been warned

## PARAMETERS:
Use EITHER "all" OR "caseIds", not both:
- all: true → Applies to ALL user's cases (DANGEROUS!)
- all: true + filterByStatus: "closed" → Only closed cases
- caseIds: ["id1", "id2"] → Specific cases only

## EXAMPLES:
- "Delete all closed cases permanently": { all: true, filterByStatus: "closed" }
- "Permanently delete these test cases": { caseIds: ["id1", "id2"] }

## NOTES:
- ALWAYS prefer bulkArchiveCases unless user explicitly says "permanent"
- ALWAYS ask for explicit confirmation before executing
- ALWAYS warn user that documents and recruitment logs are erased at once, and that the cases can be restored only from Settings, for 30 days
- This is a HIGHLY DESTRUCTIVE action`,

  inputSchema: BulkDeleteCasesInputSchema,
});

/**
 * Bulk Calendar Sync Tool
 *
 * Enables or disables Google Calendar sync for multiple cases at once.
 * DESTRUCTIVE - Always requires confirmation.
 */
export const bulkCalendarSyncTool = tool({
  description: `Enable or disable Google Calendar sync for multiple cases at once.

## DESTRUCTIVE ACTION - Always requires confirmation

## WHEN TO USE:
- User asks to sync multiple cases to calendar: "Sync all my cases"
- User wants to enable calendar for many cases: "Add all active cases to my calendar"
- User wants to disable sync for multiple cases: "Stop syncing all closed cases"

## WHEN NOT TO USE:
- Single case (use syncToCalendar or unsyncFromCalendar instead)

## PARAMETERS:
Use EITHER "all" OR "caseIds", not both:
- all: true → Applies to ALL user's cases (no need to query first!)
- all: true + filterByStatus: "pwd" → Only PWD cases
- caseIds: ["id1", "id2"] → Specific cases only

## EXAMPLES:
- "Sync all my cases": { all: true, enabled: true }
- "Sync all recruitment cases": { all: true, filterByStatus: "recruitment", enabled: true }
- "Stop syncing these specific cases": { caseIds: ["id1", "id2"], enabled: false }

## NOTES:
- PREFER { all: true } over querying IDs first - it's simpler and more efficient
- Always confirm with user before executing
- User must have Google Calendar connected for sync to work`,

  inputSchema: BulkCalendarSyncInputSchema,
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
// Job Description Template Tool Definitions
// =============================================================================

/**
 * List Job Description Templates Tool
 *
 * Lists all job description templates for the user.
 */
export const listJobDescriptionTemplatesTool = tool({
  description: `List the user's job description templates.

## WHEN TO USE:
- User asks about their job description templates: "Show my templates", "What job descriptions do I have saved?"
- User wants to find a specific template: "Do I have a Software Engineer template?"
- Before suggesting to use or modify a template
- User wants to see available templates to populate a case

## WHEN NOT TO USE:
- User wants to create a new template (use createJobDescriptionTemplate)
- User is asking about case data (use queryCases)
- User wants to update a template (use updateJobDescriptionTemplate)

## PARAMETERS:
- searchQuery (optional): Filter templates by name (position title). Case-insensitive partial match.

## OUTPUT FORMAT:
{
  templates: [{ _id, name, description, usageCount, createdAt, updatedAt }],
  count: number
}

## EXAMPLES:
- "Show my templates": { }
- "Do I have engineer templates?": { searchQuery: "engineer" }
- "Find Software Engineer template": { searchQuery: "Software Engineer" }`,

  inputSchema: ListJobDescriptionTemplatesInputSchema,
});

/**
 * Create Job Description Template Tool
 *
 * Creates a new job description template.
 */
export const createJobDescriptionTemplateTool = tool({
  description: `Create a new job description template.

## WHEN TO USE:
- User asks to save a job description as a template: "Save this as a template"
- User wants to create a new template: "Create a Software Engineer template"
- User provides job description content to save for reuse

## WHEN NOT TO USE:
- User wants to update an existing template (use updateJobDescriptionTemplate)
- User wants to see existing templates (use listJobDescriptionTemplates)
- User wants to apply a template to a case (use updateCase with jobDescription fields)

## PARAMETERS:
- name (required): Template name - usually the position title (e.g., "Software Engineer", "Data Analyst")
- description (required): The job description text (max 50,000 characters)

## BEHAVIOR:
- Creates a new template with the given name and description
- Template names must be unique per user (case-insensitive)
- If a template with the same name exists, will fail with an error

## EXAMPLES:
- "Create a Software Engineer template":
  { name: "Software Engineer", description: "[job description text]" }
- "Save this job description for Data Analyst":
  { name: "Data Analyst", description: "[job description text]" }

## NOTES:
- Always confirm the name and description with the user before creating
- Template names should be descriptive (usually position titles)
- Max 50,000 characters for description`,

  inputSchema: CreateJobDescriptionTemplateInputSchema,
});

/**
 * Update Job Description Template Tool
 *
 * Updates an existing job description template.
 */
export const updateJobDescriptionTemplateTool = tool({
  description: `Update an existing job description template.

## WHEN TO USE:
- User asks to modify a template: "Update my Software Engineer template"
- User wants to change a template's name or description
- User wants to improve or correct an existing template

## WHEN NOT TO USE:
- User wants to create a new template (use createJobDescriptionTemplate)
- User wants to delete a template (use deleteJobDescriptionTemplate)
- User wants to see templates (use listJobDescriptionTemplates)

## PARAMETERS:
- templateId (required): The Convex ID of the template to update
- name (optional): New template name
- description (optional): New job description text

## BEHAVIOR:
- Updates only the fields provided
- At least one of name or description must be provided
- If name is changed, must not conflict with existing template names

## EXAMPLES:
- "Update the description": { templateId: "abc123", description: "[new text]" }
- "Rename template": { templateId: "abc123", name: "Senior Software Engineer" }
- "Update both": { templateId: "abc123", name: "Senior Software Engineer", description: "[new text]" }

## NOTES:
- Use listJobDescriptionTemplates first if you need to find the template ID
- Only include fields that need to change`,

  inputSchema: UpdateJobDescriptionTemplateInputSchema,
});

/**
 * Delete Job Description Template Tool
 *
 * Deletes a job description template (soft delete).
 */
export const deleteJobDescriptionTemplateTool = tool({
  description: `Delete a job description template.

## WHEN TO USE:
- User explicitly asks to delete a template: "Delete my old template"
- User wants to remove a template they no longer need

## WHEN NOT TO USE:
- User wants to update a template (use updateJobDescriptionTemplate)
- User is unsure which template to delete (use listJobDescriptionTemplates first)

## PARAMETERS:
- templateId (required): The Convex ID of the template to delete

## BEHAVIOR:
- Performs a soft delete (template is marked as deleted but not removed)
- Cannot be undone from the chat interface
- Template will no longer appear in lists

## EXAMPLES:
- "Delete the old template": { templateId: "abc123" }

## NOTES:
- Always confirm with user before deleting
- Use listJobDescriptionTemplates first to find the template ID
- This is a destructive action`,

  inputSchema: DeleteJobDescriptionTemplateInputSchema,
});

// =============================================================================
// Exports
// =============================================================================

/**
 * All chat tools bundled together for use in streamText
 */
// =============================================================================
// PUBLIC RECORDS (read-only): the same reads as the /v1 API and the MCP server
// =============================================================================

const SPONSOR_KINDS = ['employer', 'law firm', 'occupation'] as const;

export const LookupDolCaseInputSchema = z.object({
  caseNumber: z.string().max(40).describe('A DOL case number as printed: G-100-26045-123456 (PERM), P-100-... (wage request), I-200-... (H-1B LCA), H-300-... (H-2A).'),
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
});
export const SearchSponsorsInputSchema = z.object({
  kind: z.enum(SPONSOR_KINDS).describe('employer, law firm or occupation'),
  name: z.string().min(2).max(120).describe('Part of the name.'),
});
export const SponsorProfileInputSchema = z.object({
  kind: z.enum(SPONSOR_KINDS).describe('employer, law firm or occupation'),
  slug: z.string().max(120).describe('The slug searchSponsors returned.'),
  time: z.string().max(22).optional().describe('Employers only: PERM cases filed, certified, denied and median days over whole months: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-07-01..2026-09-30) or all.'),
});
export const FindSocCodeInputSchema = z.object({
  query: z.string().min(2).max(80).describe('A job title or a SOC code.'),
});
export const UscisFiguresInputSchema = z.object({
  form: z.enum(['I-130', 'I-140', 'I-485', 'I-129']).optional().describe('I-140, I-485, I-130 for where the waiting petitions are held and each field office\'s pace, or I-129 for how often a work visa petition gets a request for evidence. Needed unless premium is true.'),
  thisMonth: z.boolean().optional().describe('True for the I-140 or I-485 this month so far: approvals and denials by day, the pace, this week against last, and which filing months are being approved.'),
  time: z.string().max(22).optional().describe('How many of the form were approved and denied over a time: 1, 2, 3, 6 or 12 months back, a month (2026-11), two days (2026-12-01..2026-12-15) or all. It answers with our daily count and USCIS\'s own monthly report: say which is which, and never add them. With the I-129, its evidence requests over those whole months instead.'),
  premium: z.boolean().optional().describe('True for premium processing instead: the clock, the fee and how often USCIS met it, for every form that can have it.'),
  visa: z.string().max(20).optional().describe('For the I-129 alone: h1b, l1a, l1b, l1, l1_blanket, o, p, r1, tn, h2a or h2b, for its months too. Every visa when left out.'),
  family: z.enum(QUARTERLY_FAMILIES).optional().describe("USCIS's quarterly figures instead: people with DACA or DACA requests, TPS, U visa, T visa, VAWA or juvenile (SIJ) petitions, waivers, or EB-5 petitions (I-526, I-526E). A withheld count is null, never zero."),
});
export const ReceiptSampleInputSchema = z.object({
  block: z
    .string()
    .max(12)
    .optional()
    .describe('A receipt block: IOE and five digits online (IOE09366), or a paper one (EAC359021, SRC25304). Never a whole receipt number.'),
  form: z.string().max(12).optional().describe('A USCIS form, like I-485 or I-765. I-485 when left out.'),
  byMonth: z.boolean().optional().describe('True for the shares by the month USCIS received the cases instead of by block.'),
});
export const ConsulatesInputSchema = z.object({
  slug: z.string().max(120).optional().describe("One consulate's slug, from the list. Leave out for every consulate."),
});
export const ImmigrationCourtsInputSchema = z.object({
  court: z.string().max(120).optional().describe("One immigration court's slug, from this tool's list. Every court when all are left out."),
  judge: z.string().max(120).optional().describe("One judge's slug, from judgesAt."),
  judgesAt: z.string().max(120).optional().describe("A court's slug, for the list of its judges."),
});
export const TIMES_AT_PLACE_DESCRIPTION = `How long at one USCIS office, service center or consulate, for one form or every step: "how long at San Francisco for the I-485?". Takes the place's name as the person said it. Each source comes apart (people's reports, USCIS's posted time, our receipt sample): name each and never average them. A step under tooFewToTime has only a count.`;
export const TimesAtPlaceInputSchema = z.object({
  place: z.string().min(2).max(80).describe("The place as the person named it: a city, an office's name or its three-letter code, or 'consulate in Mumbai'."),
  form: z.string().max(12).optional().describe('The form: I-485 (its biometrics, interview, evidence requests and decision), I-765 for the work permit, I-131 for the travel document, I-140, I-130. Every step when left out.'),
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
    .describe('The code USCIS posts an office\'s times under, like NBC or SCD. With it, each time\'s history since March 2022 comes too.'),
});
export const LcaWagesInputSchema = z.object({
  soc: z.string().max(10).describe("The occupation's SOC code, like 15-1252. Find it with findSocCode first."),
  state: z.string().max(2).optional().describe('The worksite state, as two letters.'),
  fiscalYear: z.string().max(4).optional().describe('One fiscal year. Every year when left out.'),
  levels: z.boolean().optional().describe("True for DOL's Level I to IV prevailing wages in each area of the state instead; needs state."),
});
export const UscisFilingChartsInputSchema = z.object({});
export const EstimateAccuracyInputSchema = z.object({});
export const MyRoadInputSchema = z.object({});

export const lookupDolCaseTool = tool({
  description: `Look up any DOL case by its number in DOL's own record: status, filing date, employer, job, and DOL's decision once decided.
Use for: a case number the person gives that isn't one of their own cases in this app, or to check DOL's live status.`,
  inputSchema: LookupDolCaseInputSchema,
});
export const findDolCaseTool = tool({
  description: `Find a DOL case without its number, from what the person knows: any of the employer's name, words of the job title and the law firm, with one filing day, a range of days or no date. One of them is enough. Each case comes with its number, status, job title and filing day.
Use for: "I don't have my case number". Ask for whatever they know and pass it. A law firm finds decided cases only. A range longer than three months needs the employer or the firm. With no employer fitting in a month or less it returns close spellings that filed in those days.`,
  inputSchema: FindDolCaseInputSchema,
});
export const estimateDecisionTool = tool({
  description: `When a pending PERM case, PERM wage request, or H-2A, H-2B or CW-1 application is likely to be decided, with a range and its caveats. An estimate, not a promise; where there's no date, note says why.
Use for: "when will my PERM be decided". Pass a case number, or a PERM filing date.`,
  inputSchema: EstimateDecisionInputSchema,
});
export const dolQueueTool = tool({
  description: `DOL's processing times today: the month each PERM and wage-request queue is working on, the average days, and pending PERM cases by filing month.
Use for: current processing times. Prefer this over searchWeb.`,
  inputSchema: DolQueueInputSchema,
});
export const visaBulletinTool = tool({
  description: `A visa bulletin's employment and family charts (final action and dates for filing), as State printed them. The newest by default.
Use for: priority date cutoffs, whether a date is current.`,
  inputSchema: VisaBulletinInputSchema,
});
export const searchSponsorsTool = tool({
  description: `Search DOL's PERM records for an employer, a law firm or an occupation by name. Returns the slug sponsorProfile takes.`,
  inputSchema: SearchSponsorsInputSchema,
});
export const sponsorProfileTool = tool({
  description: `An employer's, law firm's or occupation's PERM record: certified, denied, median days, recent filings, and its cases pending at DOL now. Find the slug with searchSponsors first.`,
  inputSchema: SponsorProfileInputSchema,
});
export const findSocCodeTool = tool({
  description: `The SOC codes employers filed a job title under in DOL's files, with each code's share; or a code's title.`,
  inputSchema: FindSocCodeInputSchema,
});
export const uscisFiguresTool = tool({
  description: `USCIS's own I-140 or I-485 figures: receipts, approvals, denials and pending by quarter (the I-485 by office), the median and posted processing times, the I-140s awaiting a visa number and the pending employment-based I-485 inventory. For the I-129 (H-1B, L-1, O-1 and other work visa petitions), how often USCIS sent a request for evidence before deciding, by visa and fiscal year.
Use for: USCIS backlogs, processing times and work visa RFE rates. Prefer this over searchWeb.`,
  inputSchema: UscisFiguresInputSchema,
});
export const receiptSampleTool = tool({
  description: `The share of sampled USCIS cases approved, in an evidence request or waiting, by online receipt block (IOE09366) or by receipt month, each with a 95% margin. From receipt numbers PERM Tracker checks on USCIS's Case Status page: an estimate. One block also gives every case checked there by status, and a paper block (EAC359021) gives those counts with no estimate.
Use for: "is USCIS approving cases near my receipt number?". Ask for the block (the first eight or nine characters), never the whole receipt number.`,
  inputSchema: ReceiptSampleInputSchema,
});
export const uscisStepTimesTool = tool({
  description: `How long each USCIS step takes (received to biometrics, to an interview, to a decision), from the receipts PERM Tracker's sample watched move each week: the median days with its range, by form and by office.
Use for: "how long after biometrics does a decision take?". It sits beside reportedTimelines, which is self-reported.`,
  inputSchema: UscisStepTimesInputSchema,
});
export const uscisProcessingTimesTool = tool({
  description: `USCIS's processing times as its own page posts them, for any form, kind of filing and office, with the same time in the posting before (previousMonths: say whether it went up or down) and the receipt date before which a case may ask USCIS about itself. With an office, every posting of each time since March 2022.
Use for: "what's USCIS's posted time for an I-130 at my office?". These are USCIS's figures; uscisStepTimes is what the sample measured.`,
  inputSchema: UscisProcessingTimesInputSchema,
});
export const lcaWagesTool = tool({
  description: `What employers offered in certified H-1B LCAs for one occupation (by SOC code): the number of filings, the median, the middle half and the 5th and 95th percentiles, in dollars a year, by worksite state and fiscal year.
Use for: H-1B wages and whether an offer is high or low for the job. It's an offer on a form, never what a person was paid. With levels, DOL's Level I to IV prevailing wages for the job in each area of a state.`,
  inputSchema: LcaWagesInputSchema,
});
export const uscisFilingChartsTool = tool({
  description: `Which visa bulletin chart (final action dates or dates for filing) USCIS accepts I-485 filings by this month and, once posted, next month, employment-based and family-sponsored apart, from USCIS's own notice.
Use for: "can I file my I-485 this month?" beside visaBulletin's dates.`,
  inputSchema: UscisFilingChartsInputSchema,
});
export const consulatesTool = tool({
  description: `Each consulate's immigrant visa interview line (the month of documentarily complete cases it's scheduling, from State's tool) and the visas it issued. One consulate's history with its slug, with its next work, student and visitor visa interviews and how long a 221(g) lasted there as people report it (consulates like Hyderabad and Chennai are under workVisaPosts). Without a slug it also says how far behind the National Visa Center (NVC) is on new cases and on documents, under nationalVisaCenter.`,
  inputSchema: ConsulatesInputSchema,
});
export const immigrationCourtsTool = tool({
  description: `Immigration courts and judges, from the records EOIR publishes: cases waiting, how long they take, and how asylum cases were decided. Every court, one court, one court's judges, or one judge. Past decisions never say how a case will end.`,
  inputSchema: ImmigrationCourtsInputSchema,
});
export const timesAtPlaceTool = tool({
  description: TIMES_AT_PLACE_DESCRIPTION,
  inputSchema: TimesAtPlaceInputSchema,
});
export const reportedTimelinesTool = tool({
  description: `How long each green card step took for the people who reported their own cases, counted once each, and who's still waiting. For everyone, one USCIS office (its family-based cases apart with basis family) or one consulate. Self-reported: say so.`,
  inputSchema: ReportedTimelinesInputSchema,
});
export const estimateAccuracyTool = tool({
  description: `How close PERM Tracker's own estimates land: every estimate with its check, the PERM backtest on real decisions, and the daily sample graded as DOL decides.`,
  inputSchema: EstimateAccuracyInputSchema,
});

export const myRoadTool = tool({
  description: `Everything the person's own home page answers about their road: the step they're at and for how long, when it should end, what's next and when, their place in line, how others like them did, and the one thing to do now. The same figures as the page.`,
  inputSchema: MyRoadInputSchema,
});

export const chatTools = {
  // Query tools (autonomous)
  queryCases: queryCasesTool,
  searchKnowledge: searchKnowledgeTool,
  searchWeb: searchWebTool,

  // Public records (autonomous): the API's and the MCP server's own reads
  lookupDolCase: lookupDolCaseTool,
  findDolCase: findDolCaseTool,
  estimateDecision: estimateDecisionTool,
  dolQueue: dolQueueTool,
  visaBulletin: visaBulletinTool,
  searchSponsors: searchSponsorsTool,
  sponsorProfile: sponsorProfileTool,
  findSocCode: findSocCodeTool,
  uscisFigures: uscisFiguresTool,
  receiptSample: receiptSampleTool,
  uscisStepTimes: uscisStepTimesTool,
  uscisProcessingTimes: uscisProcessingTimesTool,
  lcaWages: lcaWagesTool,
  uscisFilingCharts: uscisFilingChartsTool,
  consulates: consulatesTool,
  immigrationCourts: immigrationCourtsTool,
  reportedTimelines: reportedTimelinesTool,
  timesAtPlace: timesAtPlaceTool,
  estimateAccuracy: estimateAccuracyTool,

  // The waiting side's own home page (autonomous)
  myRoad: myRoadTool,

  // Navigation tools (autonomous)
  navigate: navigateTool,
  viewCase: viewCaseTool,
  scrollTo: scrollToTool,
  refreshPage: refreshPageTool,

  // Case CRUD tools (require confirmation)
  createCase: createCaseTool,
  updateCase: updateCaseTool,
  archiveCase: archiveCaseTool,
  reopenCase: reopenCaseTool,

  // Calendar tools (require confirmation)
  syncToCalendar: syncToCalendarTool,
  unsyncFromCalendar: unsyncFromCalendarTool,

  // Notification tools (mixed permissions)
  markNotificationRead: markNotificationReadTool,
  markAllNotificationsRead: markAllNotificationsReadTool,
  deleteNotification: deleteNotificationTool,
  clearAllNotifications: clearAllNotificationsTool,

  // Destructive tools (always require confirmation)
  deleteCase: deleteCaseTool,

  // Bulk operation tools (DESTRUCTIVE - always require confirmation)
  bulkUpdateStatus: bulkUpdateStatusTool,
  bulkArchiveCases: bulkArchiveCasesTool,
  bulkDeleteCases: bulkDeleteCasesTool,
  bulkCalendarSync: bulkCalendarSyncTool,

  // Settings tools
  updateSettings: updateSettingsTool,
  getSettings: getSettingsTool,

  // Job description template tools
  listJobDescriptionTemplates: listJobDescriptionTemplatesTool,
  createJobDescriptionTemplate: createJobDescriptionTemplateTool,
  updateJobDescriptionTemplate: updateJobDescriptionTemplateTool,
  deleteJobDescriptionTemplate: deleteJobDescriptionTemplateTool,
};

/**
 * Tool name type for type-safe tool handling
 */
export type ChatToolName = keyof typeof chatTools;
