/**
 * Chat Tool Factory
 *
 * Creates the tool registry for the AI chat streaming endpoint.
 * Each tool has a description, input schema, and execute function.
 *
 * Tools are organized by permission tier:
 * - AUTONOMOUS: Read-only/navigation, no confirmation needed
 * - CONFIRM: Modifies data, requires confirmation in confirm mode
 * - DESTRUCTIVE: Always requires confirmation, even in auto mode
 */

import { z } from 'zod';
import { type Tool, type ModelMessage } from 'ai';
import { fetchQuery, fetchAction, fetchMutation } from 'convex/nextjs';
import { api } from '@convex/_generated/api';
import { calendarPreferencesOf } from '@convex/lib/calendarTypes';
import type { Id } from '@convex/_generated/dataModel';
import {
  QueryCasesInputSchema,
  SearchKnowledgeInputSchema,
  SearchWebInputSchema,
  NavigateInputSchema,
  ViewCaseInputSchema,
  ScrollToInputSchema,
  RefreshPageInputSchema,
  CreateCaseInputSchema,
  UpdateCaseInputSchema,
  UpdateOwnCaseInputSchema,
  ArchiveCaseInputSchema,
  OPEN_CASE_FORM_DESCRIPTION,
  OpenCaseFormInputSchema,
  ReopenCaseInputSchema,
  DeleteCaseInputSchema,
  SyncToCalendarInputSchema,
  UnsyncFromCalendarInputSchema,
  MarkNotificationReadInputSchema,
  MarkAllNotificationsReadInputSchema,
  DeleteNotificationInputSchema,
  ClearAllNotificationsInputSchema,
  UpdateSettingsInputSchema,
  AddCasesByNumberInputSchema,
  SetRoadGoalInputSchema,
  LabelDocumentInputSchema,
  FollowCaseInputSchema,
  FollowReceiptInputSchema,
  ExportCasesInputSchema,
  InviteInputSchema,
  RemoveReminderRecipientInputSchema,
  RestoreCaseInputSchema,
  SetBulletinAlertInputSchema,
  ChangeClientLinkInputSchema,
  LinkFamilyCaseInputSchema,
  StartFamilyCaseInputSchema,
  AnswerSuggestedDateInputSchema,
  GetSettingsInputSchema,
  BulkUpdateStatusInputSchema,
  BulkArchiveCasesInputSchema,
  BulkDeleteCasesInputSchema,
  BulkCalendarSyncInputSchema,
  BulkMarkCasesInputSchema,
  ListJobDescriptionTemplatesInputSchema,
  CreateJobDescriptionTemplateInputSchema,
  UpdateJobDescriptionTemplateInputSchema,
  DeleteJobDescriptionTemplateInputSchema,
  type QueryCasesInput,
  type SearchKnowledgeInput,
  type SearchWebInput,
  type NavigateInput,
  type OpenCaseFormInput,
  type ViewCaseInput,
  type ScrollToInput,
  type RefreshPageInput,
  type GetSettingsInput,
  type ListJobDescriptionTemplatesInput,
  createCaseTool,
  updateCaseTool,
  archiveCaseTool,
  reopenCaseTool,
  deleteCaseTool,
  LookupDolCaseInputSchema,
  FindDolCaseInputSchema,
  EstimateDecisionInputSchema,
  DolQueueInputSchema,
  VisaBulletinInputSchema,
  SearchSponsorsInputSchema,
  SponsorProfileInputSchema,
  FindSocCodeInputSchema,
  UscisFiguresInputSchema,
  H1bSixYearLimitInputSchema,
  RecruitmentDatesInputSchema,
  ReceiptSampleInputSchema,
  ConsulatesInputSchema,
  ImmigrationCourtsInputSchema,
  ReportedTimelinesInputSchema,
  TIMES_AT_PLACE_DESCRIPTION,
  TimesAtPlaceInputSchema,
  UscisStepTimesInputSchema,
  UscisProcessingTimesInputSchema,
  LcaWagesInputSchema,
  UscisFilingChartsInputSchema,
  BorderWaitsInputSchema,
  AirportWaitsInputSchema,
  ImmigrationProgramsInputSchema,
  AccountNextCodesInputSchema,
  AccountUpdatesInputSchema,
  N400OfficesInputSchema,
  EstimateAccuracyInputSchema,
  CalculateDateInputSchema,
  WhichUscisFormInputSchema,
  MyRoadInputSchema,
  MY_ROAD_DESCRIPTION,
  SharedCasesInputSchema,
  SHARED_CASES_DESCRIPTION,
  MyAlertsInputSchema,
  MY_ALERTS_DESCRIPTION,
} from '@/lib/ai/tools';
import { readMyAlerts, readSharedCases } from '@/lib/ai/ownReads';
import { pageForAssistant, WHICH_CASES } from '@/lib/ai/pageForAssistant';
import { caseNumbersIn, readCaseList } from '@/lib/api/caseList';
import { readDateCalculation } from '@/lib/api/dateReads';
import { readUscisForm } from '@/lib/api/formReads';
import { findCases, findGroups, readCase, readEntity, readEstimate, readGroup, readQueue, searchEntities, type ReadResult } from '@/lib/api/reads';
import { lookupSoc } from '@/lib/api/socLookup';
import {
  readAccuracy,
  readConsulate,
  readConsulates,
  readReceiptBlock,
  readReceiptBlocks,
  readReceiptMonths,
  readStepTimes,
  readTimelines,
  readUscisFilingCharts,
  readBorderWaits,
  readAirportWaits,
  readImmigrationPrograms,
  readNextCodes,
  readN400Offices,
  readUscisAsylum,
  readUscisI130,
  readUscisI140,
  readUscisI485,
  readUscisDecisions,
  readUscisMonthSoFar,
  readH1bLimit,
  readUscisPremium,
  readLcaWages,
  readWageLevels,
  readUscisRfeRates,
  readUscisQuarterlyFigures,
} from '@/lib/api/figureReads';
import { chatRecordWords } from '@/lib/api/readWords';
import { getToolPermission, type ActionMode } from '@/lib/ai/tool-permissions';
import { executeWithCache, createCacheStats, type CacheableToolName } from '@/lib/ai/cache';
import { captureError } from '@/lib/sentry';
import { masterSearch, MasterSearchInputSchema, type MasterSearchInput } from '@/lib/ai/masterSearch';
import { BROUGHT_BY_WORDS, toolsAskedFor } from './asked-tools';
import { accountUpdates, bulletin, courts, forModel, processingTimes, timesAtPlace } from './record-reads';
import { caseListHref } from '@/lib/cases/caseListAddress';
import { findPublicPage } from '@/lib/ai/publicPage';
import { caseForAssistant } from '@convex/lib/caseForAssistant';
import { EMPLOYER_KEPT_FIELDS } from '@convex/lib/perm/recruitment/employerKept';
import { annotateCaseQuery, annotateRequestSearch, rateLimitedToolResult, webSearchUnavailableResult } from '@/lib/ai/limits';
import {
  buildConfirmationResponse,
  buildToolError,
  checkToolAllowed,
  validateConvexId,
} from '@/lib/ai/tool-helpers';
import { requiresConfirmation } from '@/lib/ai/tool-permissions';
import { guideSections } from '@/lib/ai/guideSections';
import { withDaysSaid } from '@/lib/ai/namedDays';
import { checkRecruitment } from '@/lib/ai/recruitmentCheck';
import { easternDay } from '@/lib/time';
import { hashAction, prepareAction, runAction, type ActionTool, type Prepared } from '@/lib/ai/caseActions';

// =============================================================================
// TYPES & UTILITIES
// =============================================================================

/** Tool execution options provided by AI SDK */
export interface ToolExecutionOptions {
  toolCallId: string;
  messages?: ModelMessage[];
  abortSignal?: AbortSignal;
}

const LOG_PREVIEW_LENGTH = 500;
const VERBOSE_LOGGING = process.env.CHAT_LOG_VERBOSE === 'true';

/**
 * Chat debug logging, OFF in production unless CHAT_LOG_VERBOSE is set.
 *
 * These traces carry a signed-in user's own case data — employer, job title,
 * wage, SOC, filing dates — through the tool params and results. Left on by
 * default they land, unredacted, in the server and Convex logs, which are
 * retained. `truncateForLog` caps length, it does not drop fields, so the gate
 * is what keeps that data out of prod logs. Verbose stays available for
 * on-demand debugging by flipping one env var.
 */
export const chatDebug: (...args: unknown[]) => void = VERBOSE_LOGGING
  ? (...args) => console.log(...args)
  : () => {};

/** Truncate data for logging (unless verbose mode enabled) */
export function truncateForLog(data: unknown, maxLength: number = LOG_PREVIEW_LENGTH): string {
  const str = typeof data === 'string' ? data : JSON.stringify(data, (_, value) =>
    typeof value === 'bigint' ? value.toString() : value
  , 0);
  if (VERBOSE_LOGGING || str.length <= maxLength) return str;
  return str.slice(0, maxLength) + `... [+${str.length - maxLength} chars]`;
}

/**
 * Recursively sanitize BigInt values to numbers/strings for JSON serialization.
 * Convex returns BigInt for some internal values (_creationTime, etc.)
 */
function sanitizeBigInts<T>(data: T): T {
  if (data === null || data === undefined) return data;
  if (typeof data === 'bigint') {
    return (Number.isSafeInteger(Number(data)) ? Number(data) : data.toString()) as T;
  }
  if (Array.isArray(data)) return data.map(sanitizeBigInts) as T;
  if (typeof data === 'object') {
    const result: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(data)) {
      result[key] = sanitizeBigInts(value);
    }
    return result as T;
  }
  return data;
}

// =============================================================================
// PUBLIC RECORDS: the /v1 API's and the MCP server's own reads
// =============================================================================

/**
 * The chat's tool for each public read, by the read's own name: one read behind the chat, /v1 and the MCP server, so
 * they can't disagree.
 * The chat keeps one search and one profile tool that take the kind, and its search is also how it finds an employer's page by name.
 */
export const PUBLIC_RECORD_TOOLS = {
  get_case: 'lookupDolCase',
  find_cases: 'findDolCase',
  estimate_decision: 'estimateDecision',
  get_queue: 'dolQueue',
  get_visa_bulletin: 'visaBulletin',
  search_employers: 'searchSponsors',
  search_law_firms: 'searchSponsors',
  search_occupations: 'searchSponsors',
  lookup_employer: 'searchSponsors',
  get_employer: 'sponsorProfile',
  get_law_firm: 'sponsorProfile',
  get_occupation: 'sponsorProfile',
  lookup_soc: 'findSocCode',
  get_uscis_relatives: 'uscisFigures',
  get_uscis_asylum: 'uscisFigures',
  get_uscis_petitions: 'uscisFigures',
  get_uscis_adjustments: 'uscisFigures',
  get_uscis_month_so_far: 'uscisFigures',
  get_uscis_decisions: 'uscisFigures',
  get_uscis_premium: 'uscisFigures',
  get_six_year_limit: 'h1bSixYearLimit',
  get_uscis_rfe_rates: 'uscisFigures',
  get_uscis_quarterly_figures: 'uscisFigures',
  get_receipt_blocks: 'receiptSample',
  get_receipt_block: 'receiptSample',
  get_receipt_months: 'receiptSample',
  get_uscis_step_times: 'uscisStepTimes',
  get_uscis_processing_times: 'uscisProcessingTimes',
  get_uscis_filing_charts: 'uscisFilingCharts',
  get_border_waits: 'borderWaits',
  get_airport_waits: 'airportWaits',
  get_immigration_programs: 'immigrationPrograms',
  get_account_next_codes: 'accountNextCodes',
  get_account_updates: 'accountUpdates',
  get_citizenship_waits: 'n400Offices',
  get_lca_wages: 'lcaWages',
  get_wage_levels: 'lcaWages',
  list_consulates: 'consulates',
  get_consulate: 'consulates',
  list_courts: 'immigrationCourts',
  get_court: 'immigrationCourts',
  list_judges: 'immigrationCourts',
  get_judge: 'immigrationCourts',
  get_timelines: 'reportedTimelines',
  get_accuracy: 'estimateAccuracy',
  list_record_lists: 'masterSearch',
  search_records: 'masterSearch',
  calculate_date: 'calculateDate',
  lookup_uscis_form: 'whichUscisForm',
  search_groups: 'searchSponsors',
  get_group: 'sponsorProfile',
  get_cases: 'lookupDolCase',
} as const;

const SPONSOR_KIND = { employer: 'employer', 'law firm': 'attorney', occupation: 'occupation' } as const;
type GroupWord = 'city' | 'industry' | 'country' | 'state';
type PermKind = keyof typeof SPONSOR_KIND | GroupWord;
const isGroupWord = (kind: PermKind): kind is GroupWord => !Object.hasOwn(SPONSOR_KIND, kind);

/**
 * The knowledge search's answer with our own guides' sections beside it. They're read from the site's files, so they
 * answer on their own when the regulation search didn't (a wait, an outage).
 */
export function withGuides(result: unknown, question: string): unknown {
  const guides = guideSections(question);
  if (guides.length === 0) return result;
  const found = result !== null && typeof result === 'object' && !('error' in result) ? result : { context: '', sources: [] };
  return { ...found, guides };
}

/** A read's answer as a tool result: its source, date and page first, so the reply can cite them. `operation` names a directory that's slimmed its own way (src/lib/api/compact.ts). */
export async function publicRecord(read: () => Promise<ReadResult<unknown>>, operation?: string): Promise<Record<string, unknown>> {
  try {
    const r = await read();
    if (!r.ok) {
      // A name that fits several is a question for the person, not a failure.
      if (r.choices?.length) return { choices: r.choices, suggestion: 'Ask which one they mean, naming each.' };
      const page = r.url ? { page: r.url } : {};
      // Finding nothing is an answer, not a failure: the chat shows it as a plain line.
      if (r.status === 404) return { found: false, message: r.message, ...page, suggestion: 'Tell the person what was not found, and link the page.' };
      // What was sent was wrong (a bad date, an unknown code): waiting fixes nothing.
      if (r.status === 400) return { error: r.message, ...page, suggestion: 'Correct what was sent and call the tool again, or ask them for what is missing.' };
      return { error: r.message, ...page, suggestion: 'Tell the person and try again in a moment.' };
    }
    return { source: r.meta.source, asOf: r.meta.asOf, page: r.meta.url, ...forModel(sanitizeBigInts(r.data), r.meta.url, operation) };
  } catch (error) {
    captureError(error);
    return { error: "PERM Tracker's records couldn't be read just now.", suggestion: 'Tell the person and try again in a moment.' };
  }
}

// =============================================================================
// TOOL DESCRIPTIONS (shorter route-specific versions)
// =============================================================================

const QUERY_CASES_DESCRIPTION = `Query the user's PERM cases with flexible filters and field projection.
Use for: listing/counting cases, finding by employer/beneficiary/status, deadline inquiries, RFI/RFE tracking, professional occupation cases.
Parameters: caseStatus, progressStatus, hasRfi/hasRfe, waitingAt, hasOverdueDeadline, deadlineWithinDays, searchText, isProfessionalOccupation, countOnly, limit, sortBy.
Every case carries its deadlines, soonest first, with the days left; sortBy "deadline" puts the most urgent case first.
Every case waiting on an agency carries waitingOn: which filing, whose it is (DOL or USCIS) and since when. For "which cases are waiting at USCIS?" use waitingAt "USCIS": it covers every form, never one.
A case with a saved USCIS account carries lastUscisUpdate: its newest update's day, code and meaning (a silent one is a date with no notice). An update doesn't mean a decision is near.
Every case carries updatedAt (when it last changed): for "which case changed most recently?" use sortBy "updated" with limit 1.`;

const SEARCH_KNOWLEDGE_DESCRIPTION = `How a step, form or rule works: PERM's regulations, and PERM Tracker's own guides for every step after it.
Use for: any "can I", "do I have to", "what happens if" or "how does it work", before answering; PERM deadline rules; CFR lookups.
Parameter: query (the question). The result's guides carry the rule with its exceptions, its citation and the page to link.`;

const SEARCH_WEB_DESCRIPTION = `Search the web for current PERM information, processing times, news, and updates.
Use for: current processing times, recent DOL/USCIS announcements, trends not in knowledge base.
Parameter: query (search query, include "PERM" for relevance).`;

const CHECK_RECRUITMENT_DATES_DESCRIPTION = `Check PERM recruitment dates before anyone relies on them: each date's weekday and federal holiday, every rule they break, the last day to start each step, and the first and last day to file the ETA 9089.
Use for: "does March 14 work as a Sunday ad", "when can we file if the last ad ran May 3", "how late can the job order start". Never work out a weekday or count the days yourself. Changes nothing.
Parameters: the dates they gave (ask for the year if it isn't clear), and caseId when it's about a saved case.`;

const NAVIGATE_DESCRIPTION = `Navigate to a specific page in the PERM Tracker application.
Use for: going to dashboard, cases list, calendar, settings, or creating a new case; or opening a public page of the site (publicPage, by name).
To import cases from a file, or export (download) them: path "/cases" with list.open "import" or "export". The person picks the file or presses the download: say so, never that it's done. An export holds the cases the list shows, so add the filter they asked for. When exportCases is offered, use it for an export instead.
Parameters: path or publicPage (one of them), list (with path "/cases" only: sort or filter it when they ask), reason (optional).`;

const START_FAMILY_CASE_DESCRIPTION = `Start a spouse's or child's case beside the person's own, linked to it.`;

const ANSWER_SUGGESTED_DATE_DESCRIPTION = `Dates a client suggested for a case the firm shares with them: list what waits, or add one to the case (or leave it out).`;

const VIEW_CASE_DESCRIPTION = `Navigate to view a specific PERM case's detail page.
Use for: showing case details after finding a case via queryCases, editing a case.
Parameters: caseId (required), section (optional: a tab of the case page, or edit).`;

const SCROLL_TO_DESCRIPTION = `Scroll to a specific section on the current page.
Use for: highlighting deadlines section, jumping to form sections, navigating within long pages.
Parameters: target (required: top, bottom, deadlines, recent-activity, form-section, timeline), smooth (optional).`;

const REFRESH_PAGE_DESCRIPTION = `Refresh the current page to get the latest data.
Use for: refreshing after changes, when user reports stale data, after external updates.
Parameters: reason (optional).`;

const SYNC_TO_CALENDAR_DESCRIPTION = `Enable Google Calendar sync for a PERM case.
Use for: syncing case deadlines to calendar, adding case to user's calendar.
Parameters: caseId (required).`;

const UNSYNC_FROM_CALENDAR_DESCRIPTION = `Disable Google Calendar sync for a PERM case.
Use for: removing case from calendar, stopping deadline sync.
Parameters: caseId (required).`;

const MARK_NOTIFICATION_READ_DESCRIPTION = `Mark a single notification as read.
Use for: dismissing specific notification, acknowledging alerts.
Parameters: notificationId (required).`;

const MARK_ALL_NOTIFICATIONS_READ_DESCRIPTION = `Mark ALL notifications as read. Batch operation.
Use for: clearing all unread notifications at once.
Parameters: none.`;

const DELETE_NOTIFICATION_DESCRIPTION = `Delete a single notification permanently.
Use for: removing specific notification from history.
Parameters: notificationId (required).`;

const CLEAR_ALL_NOTIFICATIONS_DESCRIPTION = `Delete every read notification for good (unread ones stay). Always shows a card.
Use for: cleaning up notification history, clearing old notifications.
Parameters: none.`;

const ADD_CASES_BY_NUMBER_DESCRIPTION = `Add cases from DOL case numbers (PERM, wage request, H-1B LCA, H-2), each filled in from DOL's record. Up to 10 at once.
Use when the person gives numbers to add to their cases. To look a number up without adding it, use lookupDolCase.`;

const SET_ROAD_GOAL_DESCRIPTION = `Set what the person's own green card case is toward: perm (through a job), niw, eb1a or family. Only while the case has no step filled in.`;

const LABEL_DOCUMENT_DESCRIPTION = `File a document already on a case under a category, or under the recruitment step it proves. The file isn't changed.
documentName is its name in the case's documents (queryCases). Send category or step.`;

const FOLLOW_CASE_DESCRIPTION = `Follow one saved case at DOL, or stop: a notification, and an email to the person's own address, when DOL's status changes. The case needs its DOL number.`;

const FOLLOW_RECEIPT_DESCRIPTION = `Follow a USCIS receipt saved on a case by email to the person's own address, or stop.`;

const EXPORT_CASES_DESCRIPTION = `Make a CSV or JSON file of the person's cases, on the filters they name, and give a download link. The rows never come into the chat.`;

const ADD_REMINDER_RECIPIENT_DESCRIPTION = `Invite one more person (a paralegal, an HR contact) to get one case's deadline reminders. It emails them, so the address must be one the person typed in this chat.`;

const REMOVE_REMINDER_RECIPIENT_DESCRIPTION = `Take the second person off one case's deadline reminders.`;

const INVITE_CLIENT_DESCRIPTION = `Invite a client, or on the person's own case someone they choose, to read one case in their own account. It emails them, so the address must be one the person typed in this chat.`;

const RESTORE_CASE_DESCRIPTION = `Bring back a case deleted in the last 30 days: undo a delete, or restore one they name. With neither a name nor an id it lists them.`;

const SET_BULLETIN_ALERT_DESCRIPTION = `Turn one case's visa bulletin alert on or off: an email to the person's own address when that case's line moves in a new bulletin.`;

const LINK_FAMILY_CASE_DESCRIPTION = `Link a spouse's or child's case the person keeps to the main applicant's case so they show together, or unlink it.`;

const CHANGE_CLIENT_LINK_DESCRIPTION = `On a case the person shared: stop sharing it, withdraw an invitation, or send a waiting invitation again.`;

const UPDATE_SETTINGS_DESCRIPTION = `Update user settings and preferences.
Use for: changing notification settings, calendar settings, UI preferences.
Parameters: settings object with fields to change.`;

const GET_SETTINGS_DESCRIPTION = `Get current user settings and preferences.
Use for: checking current settings before suggesting changes.
Parameters: category (optional: all, notifications, calendar, preferences).`;

const BULK_UPDATE_STATUS_DESCRIPTION = `Change the stage of several cases at once. Always shows a card.
"closed" closes them; any other stage reopens closed cases at the stage their dates support, and sets it by hand on open ones.
Pass caseIds (${WHICH_CASES}). all: true only when the person means every case.`;

const BULK_ARCHIVE_CASES_DESCRIPTION = `Close (archive) several cases at once. Always shows a card. Nothing is deleted; each can be reopened.
Pass caseIds (${WHICH_CASES}). all: true only when the person means every case.`;

const BULK_DELETE_CASES_DESCRIPTION = `Delete several cases. Each can be restored for 30 days (restoreCase), without its documents and recruitment log; always shows a card. Only when the person explicitly asks to delete; otherwise close them (bulkArchiveCases).
Pass caseIds (${WHICH_CASES}). all: true only when the person means every case.`;

const BULK_CALENDAR_SYNC_DESCRIPTION = `Turn Google Calendar sync on or off for several cases. Always shows a card.
Pass caseIds (${WHICH_CASES}). all: true only when the person means every case.`;

const BULK_MARK_CASES_DESCRIPTION = `Bookmark several cases, or show them on the timeline or take them off it. One case: updateCase.
Pass caseIds (${WHICH_CASES}). all: true only when the person means every case.`;

const LIST_JOB_DESC_TEMPLATES_DESCRIPTION = `List the user's job description templates.
Use for: showing templates, finding template by name, suggesting templates.
Parameters: searchQuery (optional, filter by name).`;

const CREATE_JOB_DESC_TEMPLATE_DESCRIPTION = `Create a new job description template.
Use for: saving a job description for reuse, creating template from position title.
Parameters: name (position title), description (job description text).`;

const UPDATE_JOB_DESC_TEMPLATE_DESCRIPTION = `Update an existing job description template.
Use for: modifying template name or description.
Parameters: templateId, name (optional), description (optional).`;

const DELETE_JOB_DESC_TEMPLATE_DESCRIPTION = `Delete a job description template. Cases that used it keep their job description.
Parameters: templateId.`;

// =============================================================================
// PAGE CONTEXT TYPE
// =============================================================================

export interface PageContext {
  path?: string;
  pageType?: string;
  currentCaseId?: string;
  visibleCaseIds?: string[];
  filters?: Record<string, unknown>;
  pagination?: { page?: number; pageSize?: number; totalCount?: number };
  selectedCaseIds?: string[];
  timestamp?: string;
  [key: string]: unknown;
}

/** The calendar settings the assistant reads: every switch but the court hearings', the N-400's and OPT's, whose cases it never reads. */
function calendarSettingsOf(profile: Parameters<typeof calendarPreferencesOf>[0] & { googleCalendarConnected?: boolean }) {
  const { calendarSyncHearings: _hearings, calendarSyncN400: _n400, calendarSyncOpt: _opt, ...shown } = calendarPreferencesOf(profile);
  return { ...shown, googleCalendarConnected: profile.googleCalendarConnected };
}

// =============================================================================
// TOOL FACTORY
// =============================================================================

/**
 * Create tools object with execute functions that call Convex.
 * Tools are defined as plain objects with description, parameters, and execute.
 */
export function createTools(
  token: string,
  conversationId: Id<'conversations'> | null = null,
  cacheStats?: ReturnType<typeof createCacheStats>,
  actionMode: ActionMode = 'confirm',
  sentPage?: PageContext,
  /** Which side the person is on (convex/lib/audience.ts): only someone waiting on their own case has a home to read. */
  side?: 'waiting' | 'managing',
  /** The person's latest words (asked-tools.ts latestWords): what they ask for brings its tools on any page. */
  said = '',
  /** The visitor's address: the chat's searches count against the same allowance as the ones made on the site. */
  clientIp: string | null = null,
): Record<string, Tool> {
  const pageContext = pageForAssistant(sentPage);
  chatDebug(`[Chat API] Creating tools with actionMode: ${actionMode}`);

  // One reply's memory of what it proposed or ran, so a model that calls the
  // same change twice in a reply gets one card or one write, not two.
  const proposedInReply = new Set<string>();
  const ranInReply = new Map<string, Record<string, unknown>>();

  /**
   * Every write tool: prepare the change against the case as it is now
   * (src/lib/ai/caseActions.ts). A request that can't be made as asked is
   * answered with what's missing and changes nothing. Otherwise confirm mode
   * records the exact change as a card the person approves once
   * (convex/chatConfirmations.ts); auto mode makes it and reads it back.
   */
  async function proposeOrRun(toolName: ActionTool, params: unknown, toolCallId: string): Promise<Record<string, unknown>> {
    const disabled = checkToolAllowed(toolName, actionMode, 'Actions are switched off', 'make changes from the chat');
    if (disabled) return disabled;

    let prepared: Prepared;
    try {
      prepared = await prepareAction(toolName, params, token, said);
    } catch (error) {
      captureError(error);
      return buildToolError(toolName, error);
    }
    if (prepared.kind === 'answer') return prepared.response;

    const hash = hashAction(prepared.toolName, prepared.args);
    if (requiresConfirmation(toolName, actionMode)) {
      if (proposedInReply.has(hash)) {
        return {
          error: 'A card for this exact change is already showing.',
          suggestion: 'Wait for the person to approve or cancel it; do not propose it again.',
        };
      }
      try {
        await fetchMutation(
          api.chatConfirmations.issue,
          {
            toolCallId,
            toolName: prepared.toolName,
            args: JSON.stringify(prepared.args),
            argsHash: hash,
            description: prepared.description,
            ...(prepared.caseId ? { caseId: prepared.caseId as Id<'cases'> } : {}),
            ...(prepared.caseUpdatedAt !== undefined ? { caseUpdatedAt: prepared.caseUpdatedAt } : {}),
          },
          { token },
        );
      } catch (error) {
        captureError(error);
        return buildToolError(toolName, error);
      }
      proposedInReply.add(hash);
      return buildConfirmationResponse(prepared.toolName, toolCallId, prepared.args, prepared.description, {
        permissionType: prepared.permissionType,
        warning: prepared.warning,
        preview: { changes: prepared.changes },
      });
    }

    const earlier = ranInReply.get(hash);
    if (earlier) return { ...earlier, note: 'This exact change was already made earlier in this reply, so it was not made again.' };
    try {
      const done = await runAction(prepared.toolName, prepared.args, token);
      ranInReply.set(hash, done.result);
      return done.result;
    } catch (error) {
      captureError(error);
      return buildToolError(toolName, error);
    }
  }

  const text = (d: unknown): string => (typeof d === 'string' ? d : '');

  const actionTool = <S extends z.ZodTypeAny>(toolName: ActionTool, description: string, inputSchema: S) => ({
    description,
    inputSchema,
    execute: async (params: z.infer<S>, { toolCallId }: ToolExecutionOptions) => {
      chatDebug(`[Chat API] ${toolName} called with:`, truncateForLog(params));
      return proposeOrRun(toolName, params, toolCallId);
    },
  });

  /** A read of the person's own that takes no input: a failure is said, never read as "none". */
  const ownRead = (toolName: 'sharedCases' | 'myAlerts', description: string, read: () => Promise<Record<string, unknown>>) => ({
    description,
    inputSchema: toolName === 'sharedCases' ? SharedCasesInputSchema : MyAlertsInputSchema,
    execute: async (): Promise<Record<string, unknown>> => {
      try {
        return await read();
      } catch (error) {
        captureError(error);
        return buildToolError(toolName, error);
      }
    },
  });

  const toolsObj = {
    // =========================================================================
    // READ-ONLY TOOLS (AUTONOMOUS)
    // =========================================================================

    queryCases: {
      description: QUERY_CASES_DESCRIPTION,
      inputSchema: QueryCasesInputSchema,
      execute: async (params: QueryCasesInput) => {
        const startTime = Date.now();
        chatDebug(`[Chat API] queryCases called with:`, truncateForLog(params));

        try {
          // Not cached: the person edits cases in the form between questions,
          // and a 5-minute-old answer read as the case's current state.
          let result: unknown;
          try {
            result = sanitizeBigInts(await fetchQuery(api.chatCaseData.queryCases, { ...params, accountUpdates: true }, { token }));
          } catch (error) {
            console.error(`[Chat API] queryCases error:`, error instanceof Error ? error.message : String(error));
            captureError(error);
            result = {
              error: "The cases couldn't be read just now.",
              suggestion: 'Tell the person and try again in a moment.',
            };
          }

          const duration = Date.now() - startTime;
          chatDebug(`[Chat API] queryCases result (${duration}ms):`, truncateForLog(result));
          // A list that stopped at its cap says so ("showing 100 of 340").
          // Applied after the cache, so a cached result carries it too.
          return annotateRequestSearch(annotateCaseQuery(result, params.sortBy), params.hasRfe);
        } catch (error) {
          console.error(`[Chat API] queryCases error:`, error instanceof Error ? error.message : String(error));
          captureError(error);
          return {
            error: 'Failed to execute query',
            details: error instanceof Error ? error.message : String(error),
          };
        }
      },
    },

    searchKnowledge: {
      description: SEARCH_KNOWLEDGE_DESCRIPTION,
      inputSchema: SearchKnowledgeInputSchema,
      execute: async (params: SearchKnowledgeInput) => {
        const startTime = Date.now();
        chatDebug(`[Chat API] searchKnowledge called with:`, truncateForLog(params));

        const result = await executeWithCache({
          conversationId,
          toolName: 'search_knowledge' as CacheableToolName,
          params: params as Record<string, unknown>,
          token,
          execute: async () => {
            try {
              cacheStats?.recordMiss();
              const result = await fetchAction(api.knowledge.searchKnowledge, params, { token });
              return sanitizeBigInts(result);
            } catch (error) {
              // The per-user search limit (knowledgeSearch in rateLimitConfig)
              // is a wait, not a bad question: say so, with the wait. It used
              // to come back as "try rephrasing your question".
              const limited = rateLimitedToolResult(error, 'knowledge-base searches');
              if (limited) return limited;
              console.error(`[Chat API] searchKnowledge error:`, {
                error,
                errorMessage: error instanceof Error ? error.message : String(error),
                errorType: error instanceof Error ? error.constructor.name : typeof error,
                // Not the query: it's the person's own words, often a client's name.
                queryLength: typeof (params as { query?: unknown }).query === 'string' ? (params as { query: string }).query.length : undefined,
              });
              captureError(error);
              return {
                error: "The knowledge base didn't answer just now.",
                suggestion: "Tell the person the knowledge base didn't answer just now, and answer from what you know, saying so.",
                errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
              };
            }
          },
        });

        const duration = Date.now() - startTime;
        const typedResult = result as { context?: string; sources?: unknown[] };
        const preview = {
          contextLength: typedResult?.context?.length || 0,
          sourcesCount: typedResult?.sources?.length || 0,
        };
        chatDebug(`[Chat API] searchKnowledge result (${duration}ms):`, preview);
        chatDebug(`[Chat API] searchKnowledge context preview:`, truncateForLog(typedResult?.context || ''));
        return withGuides(result, params.query);
      },
    },

    searchWeb: {
      description: SEARCH_WEB_DESCRIPTION,
      inputSchema: SearchWebInputSchema,
      execute: async (params: SearchWebInput) => {
        const startTime = Date.now();
        chatDebug(`[Chat API] searchWeb called with:`, truncateForLog(params));

        const result = await executeWithCache({
          conversationId,
          toolName: 'search_web' as CacheableToolName,
          params: params as Record<string, unknown>,
          token,
          execute: async () => {
            try {
              cacheStats?.recordMiss();
              const result = await fetchAction(api.webSearch.searchWeb, params, { token });
              // No provider answered: a spent daily quota or a failure. Say
              // which (and when the quota comes back) instead of handing the
              // model an empty list it reads as "the web has nothing". The
              // result carries an `error` key, so the cache never keeps it.
              const unavailable = webSearchUnavailableResult(result, new Date());
              if (unavailable) return unavailable;
              return sanitizeBigInts(result);
            } catch (error) {
              // A per-account limit is an answer, not a fault: say when searches come back, and keep it out of Sentry.
              const limited = rateLimitedToolResult(error, 'web searches');
              if (limited) return limited;
              console.error(`[Chat API] searchWeb error:`, {
                error,
                errorMessage: error instanceof Error ? error.message : String(error),
                errorType: error instanceof Error ? error.constructor.name : typeof error,
                // Not the query: it's the person's own words, often a client's name.
                queryLength: typeof (params as { query?: unknown }).query === 'string' ? (params as { query: string }).query.length : undefined,
              });
              captureError(error);
              return {
                error: 'Web search temporarily unavailable',
                suggestion: 'I can still answer using my knowledge base. Try asking a different way.',
                errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
              };
            }
          },
        });

        const duration = Date.now() - startTime;
        const typedResult = result as { source?: string; results?: unknown[]; answer?: string | null };
        const preview = {
          source: typedResult?.source || 'unknown',
          resultsCount: typedResult?.results?.length || 0,
          hasAnswer: !!typedResult?.answer,
        };
        chatDebug(`[Chat API] searchWeb result (${duration}ms):`, preview);
        return result;
      },
    },

    getPageContext: {
      description: `Get detailed information about what the user is currently viewing.
Use when user says "this case" or "what I'm looking at".
Returns the page and, on a case's own page, that case.
AUTONOMOUS: No confirmation needed.`,
      inputSchema: z.object({
        includeVisibleCaseData: z.boolean().optional()
          .describe('If true, fetch the full data of the case on the page (increases response size)'),
      }),
      execute: async (params: { includeVisibleCaseData?: boolean }) => {
        chatDebug(`[Chat API] getPageContext called with:`, truncateForLog(params));

        if (!pageContext) {
          return {
            error: 'Page context not available',
            suggestion: 'Page context is only available when the chat widget is open on a page.',
          };
        }

        const result: Record<string, unknown> = {
          path: pageContext.path,
          pageType: pageContext.pageType,
          timestamp: pageContext.timestamp,
        };

        if (pageContext.currentCaseId) {
          result.currentCaseId = pageContext.currentCaseId;
          result.hint = 'User is viewing a specific case. Use this ID for operations on "this case".';

          if (params.includeVisibleCaseData && !validateConvexId(pageContext.currentCaseId, 'case ID')) {
            try {
              const caseData = await fetchQuery(
                api.cases.get,
                { id: pageContext.currentCaseId as Id<'cases'> },
                { token }
              );
              const shown = caseData ? caseForAssistant(caseData) : caseData;
              if (shown && side === 'waiting') for (const field of EMPLOYER_KEPT_FIELDS) delete shown[field];
              result.currentCaseData = shown;
            } catch (e) {
              console.error('[Chat API] Error fetching current case data:', e);
              captureError(e);
              // Said to the model, so it never tells the person it can't see the case or answers from nothing.
              result.currentCaseDataError = "The case on screen couldn't be read just now. Say so, and offer to try again.";
            }
          }
        }

        if (pageContext.visibleCaseIds && pageContext.visibleCaseIds.length > 0) {
          result.visibleCaseIds = pageContext.visibleCaseIds;
          result.visibleCaseCount = pageContext.visibleCaseIds.length;
          result.hint = `User sees ${pageContext.visibleCaseIds.length} cases on screen. Use these IDs for operations on "visible cases" or "these cases".`;
        }

        if (pageContext.selectedCaseIds && pageContext.selectedCaseIds.length > 0) {
          result.selectedCaseIds = pageContext.selectedCaseIds;
          result.selectedCaseCount = pageContext.selectedCaseIds.length;
        }

        if (pageContext.filters) result.activeFilters = pageContext.filters;
        if (pageContext.pagination) result.pagination = pageContext.pagination;

        return { success: true, pageContext: result };
      },
    },

    // =========================================================================
    // NAVIGATION TOOLS (AUTONOMOUS)
    // =========================================================================

    // =========================================================================
    // PUBLIC RECORDS (AUTONOMOUS): DOL's and State's records, as the API reads them
    // =========================================================================

    lookupDolCase: {
      description: chatRecordWords.lookupDolCase,
      inputSchema: LookupDolCaseInputSchema,
      execute: async ({ caseNumber }: { caseNumber: string }) =>
        publicRecord((): Promise<ReadResult<unknown>> => (caseNumbersIn(caseNumber).length > 1 ? readCaseList(caseNumber) : readCase(caseNumber))),
    },

    findDolCase: {
      description: chatRecordWords.findDolCase,
      inputSchema: FindDolCaseInputSchema,
      execute: async (a: z.infer<typeof FindDolCaseInputSchema>) =>
        publicRecord(() =>
          findCases({
            employer: a.employer ?? null,
            job: a.job ?? null,
            firm: a.firm ?? null,
            filed: a.filed ?? null,
            from: a.from ?? null,
            to: a.to ?? null,
            program: a.program ?? null,
            state: a.state ?? null,
            city: a.city ?? null,
            decidedFrom: a.decidedFrom ?? null,
            decidedTo: a.decidedTo ?? null,
            wageMin: a.wageMin ?? null,
            wageMax: a.wageMax ?? null,
            sort: a.sort ?? null,
          }),
        ),
    },

    estimateDecision: {
      description: chatRecordWords.estimateDecision,
      inputSchema: EstimateDecisionInputSchema,
      execute: async ({ caseNumber, filed }: { caseNumber?: string; filed?: string }) =>
        publicRecord(() => readEstimate({ caseNumber: caseNumber ?? null, filed: filed ?? null })),
    },

    dolQueue: {
      description: chatRecordWords.dolQueue,
      inputSchema: DolQueueInputSchema,
      execute: async () =>
        publicRecord(async () => {
          const r = await readQueue();
          return r.ok ? { ...r, data: withDaysSaid(r.data, Date.now()) } : r;
        }),
    },

    visaBulletin: {
      description: chatRecordWords.visaBulletin,
      inputSchema: VisaBulletinInputSchema,
      execute: async (ask: z.infer<typeof VisaBulletinInputSchema>) => publicRecord(() => bulletin(ask)),
    },

    searchSponsors: {
      description: chatRecordWords.searchSponsors,
      inputSchema: SearchSponsorsInputSchema,
      execute: async ({ kind, name = '' }: { kind: PermKind; name?: string }) =>
        publicRecord((): Promise<ReadResult<unknown>> => (isGroupWord(kind) ? findGroups(kind, name, 10) : searchEntities(SPONSOR_KIND[kind], name, 10))),
    },

    sponsorProfile: {
      description: chatRecordWords.sponsorProfile,
      inputSchema: SponsorProfileInputSchema,
      execute: async ({ kind, slug, time }: { kind: PermKind; slug: string; time?: string }) =>
        publicRecord(() => (isGroupWord(kind) ? readGroup(kind, slug) : readEntity(SPONSOR_KIND[kind], slug, time))),
    },

    findSocCode: {
      description: chatRecordWords.findSocCode,
      inputSchema: FindSocCodeInputSchema,
      execute: async ({ query }: { query: string }) => publicRecord(() => lookupSoc(query)),
    },

    uscisFigures: {
      description: chatRecordWords.uscisFigures,
      inputSchema: UscisFiguresInputSchema,
      execute: async ({ form, visa, premium, thisMonth, time, family }: { form?: 'I-130' | 'I-140' | 'I-485' | 'I-129' | 'I-589'; visa?: string; premium?: boolean; thisMonth?: boolean; time?: string; family?: string }) =>
        publicRecord(() => (family ? readUscisQuarterlyFigures(family) : time && form === 'I-129' ? readUscisRfeRates(visa ?? null, time) : time ? readUscisDecisions(form ?? null, time) : premium ? readUscisPremium(null) : thisMonth ? readUscisMonthSoFar(form ?? null) : form === 'I-129' ? readUscisRfeRates(visa ?? null) : form === 'I-130' ? readUscisI130() : form === 'I-589' ? readUscisAsylum() : form === 'I-485' ? readUscisI485() : readUscisI140())),
    },

    h1bSixYearLimit: {
      description: chatRecordWords.h1bSixYearLimit,
      inputSchema: H1bSixYearLimitInputSchema,
      execute: async ({ start, daysOutside, permFiled }: { start: string; daysOutside?: number; permFiled?: string }) =>
        publicRecord(() => readH1bLimit({ start, daysOutside, permFiled })),
    },

    checkRecruitmentDates: {
      description: CHECK_RECRUITMENT_DATES_DESCRIPTION,
      inputSchema: RecruitmentDatesInputSchema,
      execute: async ({ caseId, ...dates }: z.infer<typeof RecruitmentDatesInputSchema>): Promise<Record<string, unknown>> => {
        let saved: Record<string, unknown> | null = null;
        if (caseId) {
          const idError = validateConvexId(caseId, 'case ID');
          if (idError) return idError;
          try {
            saved = await fetchQuery(api.cases.get, { id: caseId as Id<'cases'> }, { token });
          } catch (error) {
            captureError(error);
          }
          // Checked without the case, an answer would leave out the dates it has to fit.
          if (!saved) return { error: "That case couldn't be read, so its dates weren't checked.", suggestion: 'Say so, and offer to check the dates on their own.' };
        }
        return checkRecruitment(dates, saved, easternDay());
      },
    },

    receiptSample: {
      description: chatRecordWords.receiptSample,
      inputSchema: ReceiptSampleInputSchema,
      execute: async ({ block, form, byMonth }: { block?: string; form?: string; byMonth?: boolean }) =>
        publicRecord(() => (block ? readReceiptBlock(block, form) : byMonth ? readReceiptMonths(form ?? null) : readReceiptBlocks(form ?? null))),
    },

    uscisStepTimes: {
      description: chatRecordWords.uscisStepTimes,
      inputSchema: UscisStepTimesInputSchema,
      execute: async ({ form, office }: { form?: string; office?: string }) =>
        publicRecord(() => readStepTimes({ form: form ?? null, office: office ?? null })),
    },

    uscisProcessingTimes: {
      description: chatRecordWords.uscisProcessingTimes,
      inputSchema: UscisProcessingTimesInputSchema,
      execute: async (ask: z.infer<typeof UscisProcessingTimesInputSchema>) => publicRecord(() => processingTimes(ask)),
    },

    lcaWages: {
      description: chatRecordWords.lcaWages,
      inputSchema: LcaWagesInputSchema,
      execute: async ({ soc, state, fiscalYear, levels }: { soc: string; state?: string; fiscalYear?: string; levels?: boolean }) =>
        publicRecord(() => (levels ? readWageLevels({ soc, state }) : readLcaWages({ soc, state, fiscalYear }))),
    },

    uscisFilingCharts: {
      description: chatRecordWords.uscisFilingCharts,
      inputSchema: UscisFilingChartsInputSchema,
      execute: async () => publicRecord(() => readUscisFilingCharts()),
    },

    n400Offices: {
      description: chatRecordWords.n400Offices,
      inputSchema: N400OfficesInputSchema,
      execute: async ({ office, filed }: { office?: string; filed?: string }) => publicRecord(() => readN400Offices({ office, filed })),
    },

    borderWaits: {
      description: chatRecordWords.borderWaits,
      inputSchema: BorderWaitsInputSchema,
      execute: async ({ crossing }: { crossing?: string }) => publicRecord(() => readBorderWaits(crossing)),
    },

    airportWaits: {
      description: chatRecordWords.airportWaits,
      inputSchema: AirportWaitsInputSchema,
      execute: async ({ airport, weekday }: { airport?: string; weekday?: string }) => publicRecord(() => readAirportWaits(airport, weekday)),
    },

    immigrationPrograms: {
      description: chatRecordWords.immigrationPrograms,
      inputSchema: ImmigrationProgramsInputSchema,
      execute: async ({ program }: { program?: string }) => publicRecord(() => readImmigrationPrograms(program)),
    },

    accountNextCodes: {
      description: chatRecordWords.accountNextCodes,
      inputSchema: AccountNextCodesInputSchema,
      execute: async ({ form, code }: { form?: string; code?: string }) => publicRecord(() => readNextCodes(form, code)),
    },

    accountUpdates: {
      description: chatRecordWords.accountUpdates,
      inputSchema: AccountUpdatesInputSchema,
      execute: async (ask: z.infer<typeof AccountUpdatesInputSchema>) => publicRecord(() => accountUpdates(ask)),
    },

    consulates: {
      description: chatRecordWords.consulates,
      inputSchema: ConsulatesInputSchema,
      execute: async ({ slug }: { slug?: string }) => publicRecord(() => (slug ? readConsulate(slug) : readConsulates()), slug ? undefined : "listConsulates"),
    },

    immigrationCourts: {
      description: chatRecordWords.immigrationCourts,
      inputSchema: ImmigrationCourtsInputSchema,
      execute: async (ask: z.infer<typeof ImmigrationCourtsInputSchema>) => publicRecord(() => courts(ask)),
    },

    timesAtPlace: {
      description: TIMES_AT_PLACE_DESCRIPTION,
      inputSchema: TimesAtPlaceInputSchema,
      execute: async ({ place, form, basis }: { place: string; form?: string; basis?: 'employment' | 'family' }) =>
        publicRecord(() => timesAtPlace({ place, form: form ?? null, basis: basis ?? null })),
    },

    reportedTimelines: {
      description: chatRecordWords.reportedTimelines,
      inputSchema: ReportedTimelinesInputSchema,
      execute: async ({ office, consulate, basis, view, step, center }: { office?: string; consulate?: string; basis?: 'employment' | 'family'; view?: 'places'; step?: string; center?: string }) =>
        publicRecord(() => readTimelines({ office: office ?? null, consulate: consulate ?? null, basis: basis ?? null, view: view ?? null, step: view ? (step ?? null) : null, center: center ?? null })),
    },

    estimateAccuracy: {
      description: chatRecordWords.estimateAccuracy,
      inputSchema: EstimateAccuracyInputSchema,
      execute: async () => publicRecord(() => readAccuracy()),
    },

    masterSearch: {
      description: chatRecordWords.masterSearch,
      inputSchema: MasterSearchInputSchema,
      execute: async (ask: MasterSearchInput): Promise<Record<string, unknown>> => {
        try {
          return await masterSearch(ask, clientIp);
        } catch (error) {
          captureError(error);
          return { error: "The search couldn't be read just now.", suggestion: 'Tell the person and try again in a moment.' };
        }
      },
    },

    calculateDate: {
      description: chatRecordWords.calculateDate,
      inputSchema: CalculateDateInputSchema,
      execute: async ({ calculation, values }: z.infer<typeof CalculateDateInputSchema>) => {
        const sent = new URLSearchParams(values);
        return publicRecord(() => readDateCalculation(calculation, (name) => sent.get(name) ?? ''));
      },
    },

    whichUscisForm: {
      description: chatRecordWords.whichUscisForm,
      inputSchema: WhichUscisFormInputSchema,
      execute: async ({ step }: { step?: string }) => publicRecord(() => readUscisForm(step ?? '')),
    },

    ...(side === 'waiting'
      ? {
          myRoad: {
            description: MY_ROAD_DESCRIPTION,
            inputSchema: MyRoadInputSchema,
            execute: async (): Promise<Record<string, unknown>> => {
              try {
                // Loaded when asked for: it brings the home's builder and six routes, which no other tool needs.
                const { readHomeForChat } = await import('@/lib/greenCard/homeForChat');
                return await readHomeForChat(token);
              } catch (error) {
                captureError(error);
                return { error: "Their home page couldn't be read just now.", suggestion: 'Tell the person and try again in a moment.' };
              }
            },
          },
        }
      : {}),

    sharedCases: ownRead('sharedCases', SHARED_CASES_DESCRIPTION, () => readSharedCases(token)),
    myAlerts: ownRead('myAlerts', MY_ALERTS_DESCRIPTION, () => readMyAlerts(token)),

    navigate: {
      description: NAVIGATE_DESCRIPTION,
      inputSchema: NavigateInputSchema,
      execute: async (params: NavigateInput) => {
        chatDebug(`[Chat API] navigate called with:`, truncateForLog(params));
        let target: { href: string; name: string };
        if (params.publicPage) {
          const found = findPublicPage(params.publicPage);
          if ('near' in found) {
            return {
              success: false,
              error: `No page of the site has the name "${params.publicPage}".`,
              suggestion: found.near.length > 0 ? `Pages with near names: ${found.near.join('; ')}.` : 'Ask the person which page they mean.',
            };
          }
          target = found;
        } else {
          // The schema holds that one of the two is there.
          const path = params.path!;
          target = { href: path === '/cases' && params.list ? caseListHref(params.list) : path, name: path };
        }
        return {
          success: true,
          clientAction: { type: 'navigate' as const, payload: { path: target.href, reason: params.reason } },
          message: params.reason || `Navigating to ${target.name}`,
        };
      },
    },

    viewCase: {
      description: VIEW_CASE_DESCRIPTION,
      inputSchema: ViewCaseInputSchema,
      execute: async (params: ViewCaseInput) => {
        chatDebug(`[Chat API] viewCase called with:`, truncateForLog(params));
        const idError = validateConvexId(params.caseId, 'case ID');
        if (idError) return idError;
        return {
          success: true,
          clientAction: { type: 'viewCase' as const, payload: { caseId: params.caseId, section: params.section } },
          message: `Opening case ${params.caseId}${params.section ? ` (${params.section})` : ''}`,
        };
      },
    },

    scrollTo: {
      description: SCROLL_TO_DESCRIPTION,
      inputSchema: ScrollToInputSchema,
      execute: async (params: ScrollToInput) => {
        chatDebug(`[Chat API] scrollTo called with:`, truncateForLog(params));
        return {
          success: true,
          clientAction: { type: 'scrollTo' as const, payload: { target: params.target, smooth: params.smooth !== undefined ? params.smooth : true } },
          message: `Scrolling to ${params.target}`,
        };
      },
    },

    refreshPage: {
      description: REFRESH_PAGE_DESCRIPTION,
      inputSchema: RefreshPageInputSchema,
      execute: async (params: RefreshPageInput) => {
        chatDebug(`[Chat API] refreshPage called with:`, truncateForLog(params));
        return {
          success: true,
          clientAction: { type: 'refreshPage' as const, payload: { reason: params.reason } },
          message: params.reason || 'Refreshing page',
        };
      },
    },

    // =========================================================================
    // CASE CRUD TOOLS (CONFIRM tier)
    // =========================================================================

    // Stands in for the two forms below until the words ask for a change (asked-tools.ts toolsForStep).
    openCaseForm: {
      description: OPEN_CASE_FORM_DESCRIPTION,
      inputSchema: OpenCaseFormInputSchema,
      execute: async ({ to }: OpenCaseFormInput) => ({ ready: to === 'add' ? 'createCase' : 'updateCase', next: 'It can be called now. Nothing has changed yet.' }),
    },
    createCase: actionTool('createCase', text(createCaseTool.description), CreateCaseInputSchema),
    updateCase: actionTool('updateCase', text(updateCaseTool.description), side === 'waiting' ? UpdateOwnCaseInputSchema : UpdateCaseInputSchema),
    archiveCase: actionTool('archiveCase', text(archiveCaseTool.description), ArchiveCaseInputSchema),
    reopenCase: actionTool('reopenCase', text(reopenCaseTool.description), ReopenCaseInputSchema),
    deleteCase: actionTool('deleteCase', text(deleteCaseTool.description), DeleteCaseInputSchema),
    // The managing side's, as its paste box is: a number someone adds to their own road also starts its alert.
    ...(side === 'waiting' ? {} : { addCasesByNumber: actionTool('addCasesByNumber', ADD_CASES_BY_NUMBER_DESCRIPTION, AddCasesByNumberInputSchema) }),
    setRoadGoal: actionTool('setRoadGoal', SET_ROAD_GOAL_DESCRIPTION, SetRoadGoalInputSchema),
    labelDocument: actionTool('labelDocument', LABEL_DOCUMENT_DESCRIPTION, LabelDocumentInputSchema),
    followCase: actionTool('followCase', FOLLOW_CASE_DESCRIPTION, FollowCaseInputSchema),
    followReceipt: actionTool('followReceipt', FOLLOW_RECEIPT_DESCRIPTION, FollowReceiptInputSchema),
    exportCases: actionTool('exportCases', EXPORT_CASES_DESCRIPTION, ExportCasesInputSchema),
    addReminderRecipient: actionTool('addReminderRecipient', ADD_REMINDER_RECIPIENT_DESCRIPTION, InviteInputSchema),
    removeReminderRecipient: actionTool('removeReminderRecipient', REMOVE_REMINDER_RECIPIENT_DESCRIPTION, RemoveReminderRecipientInputSchema),
    inviteClient: actionTool('inviteClient', INVITE_CLIENT_DESCRIPTION, InviteInputSchema),
    restoreCase: actionTool('restoreCase', RESTORE_CASE_DESCRIPTION, RestoreCaseInputSchema),
    setBulletinAlert: actionTool('setBulletinAlert', SET_BULLETIN_ALERT_DESCRIPTION, SetBulletinAlertInputSchema),
    linkFamilyCase: actionTool('linkFamilyCase', LINK_FAMILY_CASE_DESCRIPTION, LinkFamilyCaseInputSchema),
    // A case manager starts a family member's case on the case form; a person waiting on their own has it made at once.
    ...(side === 'waiting' ? { startFamilyCase: actionTool('startFamilyCase', START_FAMILY_CASE_DESCRIPTION, StartFamilyCaseInputSchema) } : {}),
    ...(side === 'waiting' ? {} : { answerSuggestedDate: actionTool('answerSuggestedDate', ANSWER_SUGGESTED_DATE_DESCRIPTION, AnswerSuggestedDateInputSchema) }),
    changeClientLink: actionTool('changeClientLink', CHANGE_CLIENT_LINK_DESCRIPTION, ChangeClientLinkInputSchema),

    // =========================================================================
    // CALENDAR, NOTIFICATIONS, SETTINGS
    // =========================================================================

    syncToCalendar: actionTool('syncToCalendar', SYNC_TO_CALENDAR_DESCRIPTION, SyncToCalendarInputSchema),
    unsyncFromCalendar: actionTool('unsyncFromCalendar', UNSYNC_FROM_CALENDAR_DESCRIPTION, UnsyncFromCalendarInputSchema),
    markNotificationRead: actionTool('markNotificationRead', MARK_NOTIFICATION_READ_DESCRIPTION, MarkNotificationReadInputSchema),
    markAllNotificationsRead: actionTool('markAllNotificationsRead', MARK_ALL_NOTIFICATIONS_READ_DESCRIPTION, MarkAllNotificationsReadInputSchema),
    deleteNotification: actionTool('deleteNotification', DELETE_NOTIFICATION_DESCRIPTION, DeleteNotificationInputSchema),
    clearAllNotifications: actionTool('clearAllNotifications', CLEAR_ALL_NOTIFICATIONS_DESCRIPTION, ClearAllNotificationsInputSchema),
    updateSettings: actionTool('updateSettings', UPDATE_SETTINGS_DESCRIPTION, UpdateSettingsInputSchema),

    getSettings: {
      description: GET_SETTINGS_DESCRIPTION,
      inputSchema: GetSettingsInputSchema,
      execute: async (params: GetSettingsInput) => {
        const startTime = Date.now();
        chatDebug(`[Chat API] getSettings called with:`, truncateForLog(params));

        try {
          const profile = await fetchQuery(api.users.currentUserProfile, {}, { token });
          const duration = Date.now() - startTime;
          chatDebug(`[Chat API] getSettings result (${duration}ms):`, truncateForLog(profile));

          if (!profile) {
            return { error: 'User profile not found', suggestion: 'Please ensure you are logged in.' };
          }

          const category = params.category || 'all';
          const calendar = calendarSettingsOf(profile);

          if (category === 'all') {
            return {
              success: true,
              settings: {
                notifications: {
                  emailNotificationsEnabled: profile.emailNotificationsEnabled,
                  pushNotificationsEnabled: profile.pushNotificationsEnabled,
                  emailDeadlineReminders: profile.emailDeadlineReminders,
                  urgentDeadlineDays: profile.urgentDeadlineDays ? Number(profile.urgentDeadlineDays) : 7,
                  quietHoursEnabled: profile.quietHoursEnabled,
                  quietHoursStart: profile.quietHoursStart,
                  quietHoursEnd: profile.quietHoursEnd,
                },
                calendar,
                preferences: {
                  darkModeEnabled: profile.darkModeEnabled,
                  privacyModeEnabled: profile.privacyModeEnabled === true,
                  timezone: profile.timezone,
                },
              },
            };
          }

          if (category === 'notifications') {
            return {
              success: true,
              settings: {
                emailNotificationsEnabled: profile.emailNotificationsEnabled,
                pushNotificationsEnabled: profile.pushNotificationsEnabled,
                emailDeadlineReminders: profile.emailDeadlineReminders,
                urgentDeadlineDays: profile.urgentDeadlineDays ? Number(profile.urgentDeadlineDays) : 7,
                quietHoursEnabled: profile.quietHoursEnabled,
                quietHoursStart: profile.quietHoursStart,
                quietHoursEnd: profile.quietHoursEnd,
              },
            };
          }

          if (category === 'calendar') {
            return {
              success: true,
              settings: calendar,
            };
          }

          if (category === 'preferences') {
            return {
              success: true,
              settings: {
                darkModeEnabled: profile.darkModeEnabled,
                privacyModeEnabled: profile.privacyModeEnabled === true,
                timezone: profile.timezone,
              },
            };
          }

          return { success: true, settings: profile };
        } catch (error) {
          captureError(error);
          return buildToolError('getSettings', error);
        }
      },
    },

    // =========================================================================
    // BULK OPERATION TOOLS (DESTRUCTIVE)
    // =========================================================================

    bulkUpdateStatus: actionTool('bulkUpdateStatus', BULK_UPDATE_STATUS_DESCRIPTION, BulkUpdateStatusInputSchema),
    bulkArchiveCases: actionTool('bulkArchiveCases', BULK_ARCHIVE_CASES_DESCRIPTION, BulkArchiveCasesInputSchema),
    bulkDeleteCases: actionTool('bulkDeleteCases', BULK_DELETE_CASES_DESCRIPTION, BulkDeleteCasesInputSchema),
    bulkCalendarSync: actionTool('bulkCalendarSync', BULK_CALENDAR_SYNC_DESCRIPTION, BulkCalendarSyncInputSchema),
    bulkMarkCases: actionTool('bulkMarkCases', BULK_MARK_CASES_DESCRIPTION, BulkMarkCasesInputSchema),

    // =========================================================================
    // JOB DESCRIPTION TEMPLATE TOOLS
    // =========================================================================

    listJobDescriptionTemplates: {
      description: LIST_JOB_DESC_TEMPLATES_DESCRIPTION,
      inputSchema: ListJobDescriptionTemplatesInputSchema,
      execute: async (params: ListJobDescriptionTemplatesInput) => {
        const startTime = Date.now();
        chatDebug(`[Chat API] listJobDescriptionTemplates called with:`, truncateForLog(params));

        try {
          const templates = params.searchQuery
            ? await fetchQuery(api.jobDescriptionTemplates.searchByName, { query: params.searchQuery }, { token })
            : await fetchQuery(api.jobDescriptionTemplates.list, {}, { token });

          const duration = Date.now() - startTime;
          chatDebug(`[Chat API] listJobDescriptionTemplates result (${duration}ms): ${templates.length} templates`);
          return { success: true, templates: sanitizeBigInts(templates), count: templates.length };
        } catch (error) {
          captureError(error);
          return buildToolError('listJobDescriptionTemplates', error);
        }
      },
    },

    createJobDescriptionTemplate: actionTool('createJobDescriptionTemplate', CREATE_JOB_DESC_TEMPLATE_DESCRIPTION, CreateJobDescriptionTemplateInputSchema),
    updateJobDescriptionTemplate: actionTool('updateJobDescriptionTemplate', UPDATE_JOB_DESC_TEMPLATE_DESCRIPTION, UpdateJobDescriptionTemplateInputSchema),
    deleteJobDescriptionTemplate: actionTool('deleteJobDescriptionTemplate', DELETE_JOB_DESC_TEMPLATE_DESCRIPTION, DeleteJobDescriptionTemplateInputSchema),
  };

  // Context-aware tool selection: only include tools relevant to current page
  // Full set is 29 tools (~4k+ tokens). Reducing to 8-12 saves ~2-3k tokens,
  // critical for fallback models with tight TPM/context limits (Groq 12k, Cerebras 8k).
  const selectedTools = selectRelevantTools(toolsObj, pageContext, actionMode, said);
  chatDebug(`[Chat API] Tools created: ${Object.keys(selectedTools).length} of ${Object.keys(toolsObj).length} (${Object.keys(selectedTools).join(', ')})`);
  return selectedTools;
}

/**
 * Select only tools relevant to the current page context and action mode.
 * Core tools (query, search, navigate) are always included.
 * Page-specific tools are added based on pageType.
 */
function selectRelevantTools(
  allTools: Record<string, Tool>,
  pageContext?: PageContext,
  actionMode?: ActionMode,
  said = '',
): Record<string, Tool> {
  // Core tools — always included. The public records are read-only and answer on any page.
  const coreNames = ['queryCases', 'searchKnowledge', 'searchWeb', 'getPageContext', 'navigate', 'viewCase', 'myRoad', 'sharedCases', 'myAlerts', 'timesAtPlace', ...Object.values(PUBLIC_RECORD_TOOLS)];

  // CRUD tools — included when actions are enabled
  const crudNames = ['openCaseForm', 'createCase', 'updateCase', 'archiveCase', 'reopenCase', 'deleteCase'];

  // Start with core tools
  const selected: Record<string, Tool> = {};
  for (const name of coreNames) {
    if (allTools[name] && !BROUGHT_BY_WORDS.has(name)) selected[name] = allTools[name];
  }

  // Add CRUD tools if actions are enabled
  if (actionMode !== 'off') {
    for (const name of crudNames) {
      if (allTools[name]) selected[name] = allTools[name];
    }
  }

  // And whatever they asked for, wherever they are
  for (const name of toolsAskedFor(said)) {
    if (allTools[name] && (actionMode !== 'off' || getToolPermission(name) === 'autonomous')) selected[name] = allTools[name];
  }

  // Add page-specific tools
  const pageType = pageContext?.pageType;

  if (pageType === 'case-detail' || pageType === 'case-edit') {
    for (const name of ['syncToCalendar', 'unsyncFromCalendar', 'scrollTo', 'refreshPage']) {
      if (allTools[name]) selected[name] = allTools[name];
    }
  }

  if (pageType === 'cases-list' || pageType === 'cases') {
    // Add bulk ops only when cases are selected
    if (pageContext?.selectedCaseIds && pageContext.selectedCaseIds.length > 0) {
      for (const name of ['bulkUpdateStatus', 'bulkArchiveCases', 'bulkDeleteCases', 'bulkCalendarSync', 'bulkMarkCases']) {
        if (allTools[name]) selected[name] = allTools[name];
      }
    }
    if (allTools['refreshPage']) selected['refreshPage'] = allTools['refreshPage'];
  }

  if (pageType === 'settings') {
    for (const name of ['updateSettings', 'getSettings']) {
      if (allTools[name]) selected[name] = allTools[name];
    }
  }

  if (pageType === 'notifications') {
    for (const name of ['markNotificationRead', 'markAllNotificationsRead', 'deleteNotification', 'clearAllNotifications']) {
      if (allTools[name]) selected[name] = allTools[name];
    }
  }

  // Job description templates — only on case creation/edit pages
  if (pageType === 'case-edit' || pageType === 'case-create') {
    for (const name of ['listJobDescriptionTemplates', 'createJobDescriptionTemplate', 'updateJobDescriptionTemplate', 'deleteJobDescriptionTemplate']) {
      if (allTools[name]) selected[name] = allTools[name];
    }
  }

  return selected;
}
