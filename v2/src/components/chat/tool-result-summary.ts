/**
 * Tool Result Summary Utilities
 *
 * Functions to generate brief, human-readable summaries from tool results.
 * Used by ToolCallCard to display compact result information.
 *
 * Design Philosophy:
 * - Keep summaries SHORT (under 40 chars ideally)
 * - Use counts and key info only
 * - Handle errors gracefully
 * - Detect permission requests and show appropriate status
 */

import { isPermissionRequest } from '@/lib/ai/tool-confirmation-types';

/**
 * Tool call structure from AI SDK
 */
export interface ToolCall {
  tool: string;
  arguments: string;
  result?: string;
  status: 'pending' | 'success' | 'error';
  executedAt?: number;
}

/**
 * Summarize tool result into a brief string
 * @param tool - Tool name
 * @param result - JSON string of tool output
 * @returns Human-readable summary
 */
export function summarizeToolResult(tool: string, result?: string): string {
  if (!result) return '';

  try {
    const parsed = JSON.parse(result);

    // CRITICAL: Check for permission request FIRST
    // This prevents showing "Created: case" when the tool is awaiting confirmation
    if (isPermissionRequest(parsed)) {
      return 'Awaiting confirmation...';
    }

    // A limit says which limit, for any tool (src/lib/ai/limits.ts marks
    // these results with a `reason`). Saying why beats keeping it short:
    // "No results found" over a spent quota was the silent case.
    if (parsed && typeof parsed.error === 'string' && ['quota', 'failed', 'rate_limited'].includes(parsed.reason)) {
      return parsed.reason === 'quota' && parsed.resetsAtLocal
        ? `${parsed.error} Back at ${parsed.resetsAtLocal}.`
        : parsed.error;
    }

    // A change another tab or an identical card made first: the card says what was done, whatever the tool.
    if (parsed && parsed.alreadyDone === true && typeof parsed.message === 'string') return truncate(parsed.message, 60);

    // A write that needs a date or a detail first changed nothing.
    if (parsed && parsed.needsInfo === true) return 'Needs a detail first, so nothing changed';
    if (parsed && parsed.changed === false && typeof parsed.message === 'string') return truncate(parsed.message, 60);

    switch (tool) {
      case 'queryCases': {
        // A list that stopped at its cap says so ("Showing 100 of 340").
        if (typeof parsed.note === 'string') return parsed.note;
        const count = parsed.count ?? parsed.cases?.length ?? 0;
        return `${count} case${count !== 1 ? 's' : ''} found`;
      }

      case 'searchKnowledge': {
        const sourceCount = (parsed.sources?.length ?? 0) + (parsed.guides?.length ?? 0);
        if (sourceCount === 0) return 'No matches found';
        return `${sourceCount} source${sourceCount !== 1 ? 's' : ''} found`;
      }

      case 'lookupDolCase':
      case 'findDolCase':
      case 'estimateDecision':
      case 'dolQueue':
      case 'visaBulletin':
      case 'searchSponsors':
      case 'sponsorProfile':
      case 'findSocCode':
      case 'uscisFigures':
      case 'h1bSixYearLimit':
      case 'receiptSample':
      case 'uscisStepTimes':
      case 'uscisProcessingTimes':
      case 'lcaWages':
      case 'uscisFilingCharts':
      case 'borderWaits':
      case 'airportWaits':
      case 'immigrationPrograms':
      case 'accountNextCodes':
      case 'accountUpdates':
      case 'n400Offices':
      case 'consulates':
      case 'reportedTimelines':
      case 'timesAtPlace':
      case 'estimateAccuracy':
      case 'calculateDate':
      case 'whichUscisForm':
      case 'myRoad': {
        // The read's own words when it found nothing; otherwise its source and the date it's true for.
        if (typeof parsed.error === 'string') return truncate(parsed.error, 60);
        if (parsed.found === false) return truncate(String(parsed.message).split('. ')[0]!, 60);
        if (Array.isArray(parsed.choices)) return `${parsed.choices.length} places by that name`;
        return parsed.asOf ? `From ${parsed.source ? String(parsed.source).split(',')[0] : 'the record'}, ${parsed.asOf}` : 'Read';
      }

      case 'sharedCases':
        return typeof parsed.error === 'string' ? truncate(parsed.error, 60) : `${parsed.count} shared case${parsed.count === 1 ? '' : 's'}`;

      case 'myAlerts': {
        if (typeof parsed.error === 'string') return truncate(parsed.error, 60);
        const n = Array.isArray(parsed.follows) ? parsed.follows.length : 0;
        return `${n} follow${n === 1 ? '' : 's'}`;
      }

      case 'masterSearch': {
        if (typeof parsed.error === 'string') return truncate(parsed.error, 60);
        if (Array.isArray(parsed.lists)) return 'Found where to look';
        return parsed.source ? `From ${String(parsed.source).split(',')[0]}` : 'Read';
      }

      case 'checkRecruitmentDates': {
        if (typeof parsed.error === 'string') return truncate(parsed.error, 60);
        const n = Array.isArray(parsed.problems) ? parsed.problems.length : 0;
        return n === 0 ? 'Dates checked' : `${n} problem${n === 1 ? '' : 's'} found`;
      }

      case 'searchWeb': {
        const resultCount = parsed.results?.length ?? 0;
        if (resultCount === 0) return 'No results found';
        return `${resultCount} result${resultCount !== 1 ? 's' : ''} found`;
      }

      case 'createCase': {
        if (parsed.error) return 'Not created';
        return parsed.stage ? `Case created, ${parsed.stage}` : 'Case created';
      }

      case 'addCasesByNumber': {
        const n = (parsed as { successCount?: number }).successCount || 0;
        return n ? `Added ${n} case${n === 1 ? '' : 's'}` : 'Not added';
      }
      case 'setRoadGoal':
      case 'labelDocument':
        return parsed.success ? 'Saved' : 'Not saved';

      case 'followCase':
      case 'followReceipt':
      case 'exportCases':
      case 'addReminderRecipient':
      case 'removeReminderRecipient':
      case 'inviteClient':
      case 'restoreCase':
      case 'setBulletinAlert':
      case 'linkFamilyCase':
      case 'startFamilyCase':
      case 'answerSuggestedDate':
      case 'changeClientLink':
        // The result's own sentence: what was sent or stopped, or why it wasn't.
        return truncate(String(parsed.message ?? parsed.error ?? 'Done'), 90);

      case 'updateCase': {
        if (parsed.error) return 'Not saved';
        if (parsed.success === false) return Array.isArray(parsed.notSaved) && parsed.notSaved.length ? 'Partly saved' : 'Not saved';
        return parsed.stage ? `Saved, stage ${parsed.stage}` : 'Saved';
      }

      case 'openCaseForm':
        return 'Ready';

      case 'archiveCase':
        return parsed.success ? 'Case closed' : 'Not closed';

      case 'reopenCase':
        return parsed.success ? 'Case reopened' : 'Reopen failed';

      case 'deleteCase':
        return parsed.success ? 'Case deleted' : 'Delete failed';

      case 'syncCalendar': {
        const synced = parsed.syncedCount ?? 0;
        return `${synced} event${synced !== 1 ? 's' : ''} synced`;
      }

      // Navigation tools
      case 'navigate':
        return `Navigated to ${parsed.path || 'page'}`;
      case 'viewCase':
        return 'Opened case';
      case 'scrollTo':
        return `Scrolled to ${parsed.target || 'section'}`;
      case 'refreshPage':
        return 'Page refreshed';

      // Calendar sync tools
      case 'syncToCalendar':
        return parsed.success ? 'Synced to calendar' : 'Sync failed';
      case 'unsyncFromCalendar':
        return parsed.success ? 'Removed from calendar' : 'Remove failed';

      // Notification tools
      case 'markNotificationRead':
        return parsed.success ? 'Marked as read' : 'Mark failed';
      case 'markAllNotificationsRead': {
        const count = parsed.count ?? parsed.markedCount ?? 0;
        return parsed.success !== false
          ? `Marked ${count} as read`
          : 'Mark all failed';
      }
      case 'deleteNotification':
        return parsed.success ? 'Deleted notification' : 'Delete failed';
      case 'clearAllNotifications': {
        const count = parsed.count ?? parsed.deletedCount ?? 0;
        return parsed.success !== false
          ? `Cleared ${count} notification${count !== 1 ? 's' : ''}`
          : 'Clear failed';
      }

      // Settings tools
      case 'updateSettings': {
        // The action reads the settings back: `saved` lists each one asked for, `notSaved` the ones that didn't take.
        const count = Array.isArray(parsed.saved) ? parsed.saved.length : 0;
        if (parsed.success === false) return Array.isArray(parsed.notSaved) && parsed.notSaved.length ? "Some settings didn't save" : 'Update failed';
        return `Updated ${count} setting${count !== 1 ? 's' : ''}`;
      }
      case 'getSettings':
        return parsed.category
          ? `Retrieved ${parsed.category} settings`
          : 'Retrieved settings';

      // Bulk operation tools
      case 'bulkUpdateStatus': {
        const r = parsed as { successCount?: number };
        return `Changed ${r.successCount || 0} case${r.successCount === 1 ? '' : 's'}`;
      }
      case 'bulkArchiveCases': {
        const r = parsed as { successCount?: number };
        return `Closed ${r.successCount || 0} case${r.successCount === 1 ? '' : 's'}`;
      }
      case 'bulkDeleteCases': {
        const r = parsed as { successCount?: number };
        return `Deleted ${r.successCount || 0} case${r.successCount === 1 ? '' : 's'}`;
      }
      case 'bulkCalendarSync': {
        const r = parsed as { successCount?: number; action?: string };
        const n = r.successCount || 0;
        return `${r.action === 'bulk_calendar_sync_enabled' ? 'Synced' : 'Unsynced'} ${n} case${n === 1 ? '' : 's'}`;
      }

      case 'bulkMarkCases': {
        const n = (parsed as { successCount?: number }).successCount || 0;
        return `Updated ${n} case${n === 1 ? '' : 's'}`;
      }

      default:
        // Generic handling for unknown tools
        if (typeof parsed === 'object') {
          if ('count' in parsed) return `${parsed.count} items`;
          if ('success' in parsed) return parsed.success ? 'Completed' : 'Failed';
          if ('message' in parsed) return truncate(String(parsed.message), 40);
        }
        return 'Completed';
    }
  } catch {
    // If result is not valid JSON, return truncated string
    return truncate(result, 40);
  }
}

/**
 * Summarize tool arguments into compact key-value pairs
 * @param tool - Tool name
 * @param args - JSON string of tool arguments
 * @returns Array of key-value pairs for display (max 3)
 */
export function summarizeToolArgs(
  tool: string,
  args: string
): Array<{ key: string; value: string }> {
  try {
    const parsed = JSON.parse(args);
    const entries: Array<{ key: string; value: string }> = [];

    // Tool-specific argument prioritization
    const priorityKeys = getToolPriorityKeys(tool);

    // First, add priority keys if they exist
    for (const key of priorityKeys) {
      if (key in parsed && parsed[key] !== undefined && parsed[key] !== null) {
        entries.push({
          key: formatArgKey(key),
          value: formatArgValue(parsed[key]),
        });
      }
    }

    // Then add remaining keys (up to max 3 total)
    for (const [key, value] of Object.entries(parsed)) {
      if (entries.length >= 3) break;
      if (priorityKeys.includes(key)) continue; // Already added
      if (value === undefined || value === null) continue;
      if (key === 'countOnly' && value === false) continue; // Skip default values

      entries.push({
        key: formatArgKey(key),
        value: formatArgValue(value),
      });
    }

    return entries.slice(0, 3);
  } catch {
    return [];
  }
}

/**
 * Get priority keys for each tool type
 * These are the most important args to show first
 */
function getToolPriorityKeys(tool: string): string[] {
  switch (tool) {
    case 'queryCases':
      return ['caseStatus', 'progressStatus', 'hasOverdueDeadline', 'searchText'];
    case 'searchKnowledge':
      return ['query'];
    case 'searchWeb':
      return ['query'];
    case 'createCase':
      return ['employerName', 'positionTitle', 'foreignWorkerId'];
    case 'updateCase':
      return ['caseId', 'updates'];
    case 'archiveCase':
      return ['caseId', 'reason'];
    case 'setRoadGoal':
      return ['goal'];
    case 'labelDocument':
      return ['documentName', 'category', 'step'];
    case 'followReceipt':
      return ['receipt'];
    case 'exportCases':
      return ['format', 'status', 'searchQuery'];
    case 'addReminderRecipient':
    case 'inviteClient':
      return ['email'];
    case 'restoreCase':
      return ['name'];
    case 'setBulletinAlert':
      return ['on'];
    case 'linkFamilyCase':
      return ['role'];
    case 'startFamilyCase':
      return ['whose'];
    case 'answerSuggestedDate':
      return ['field', 'add'];
    case 'changeClientLink':
      return ['change', 'email'];
    case 'reopenCase':
      return ['caseId', 'reason'];
    case 'deleteCase':
      return ['caseId'];
    case 'syncCalendar':
      return ['caseIds'];
    // Navigation tools
    case 'navigate':
      return ['path', 'reason'];
    case 'viewCase':
      return ['caseId', 'section'];
    case 'scrollTo':
      return ['target'];
    case 'refreshPage':
      return ['reason'];
    // Calendar sync tools
    case 'syncToCalendar':
      return ['caseId'];
    case 'unsyncFromCalendar':
      return ['caseId'];
    // Notification tools
    case 'markNotificationRead':
      return ['notificationId'];
    case 'markAllNotificationsRead':
      return ['confirm'];
    case 'deleteNotification':
      return ['notificationId'];
    case 'clearAllNotifications':
      return ['confirm'];
    // Settings tools
    case 'updateSettings':
      return ['settings'];
    case 'getSettings':
      return ['category'];
    // Bulk operation tools
    case 'bulkUpdateStatus':
      return ['caseIds', 'status'];
    case 'bulkArchiveCases':
      return ['caseIds'];
    case 'bulkDeleteCases':
      return ['caseIds'];
    case 'bulkCalendarSync':
      return ['caseIds', 'enabled'];
    case 'bulkMarkCases':
      return ['bookmarked', 'onTimeline'];
    default:
      return [];
  }
}

/**
 * Format argument key for display
 * e.g., "caseStatus" -> "status", "hasOverdueDeadline" -> "overdue"
 */
function formatArgKey(key: string): string {
  const keyMap: Record<string, string> = {
    caseStatus: 'status',
    progressStatus: 'progress',
    hasOverdueDeadline: 'overdue',
    deadlineWithinDays: 'within',
    hasRfi: 'RFI',
    hasRfe: 'RFE',
    searchText: 'search',
    isProfessionalOccupation: 'professional',
    countOnly: 'count only',
    returnAllFields: 'all fields',
    query: 'query',
    // Navigation tools
    path: 'page',
    target: 'target',
    section: 'section',
  };

  return keyMap[key] ?? key.replace(/([A-Z])/g, ' $1').toLowerCase().trim();
}

/**
 * Format argument value for display
 * Handles booleans, arrays, objects, and long strings
 */
function formatArgValue(value: unknown): string {
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }

  if (Array.isArray(value)) {
    if (value.length === 0) return 'none';
    if (value.length <= 2) return value.join(', ');
    return `${value.length} items`;
  }

  if (typeof value === 'object' && value !== null) {
    return JSON.stringify(value).slice(0, 20) + '...';
  }

  const str = String(value);
  return truncate(str, 25);
}

/**
 * Truncate string with ellipsis
 */
function truncate(str: string, maxLength: number): string {
  if (str.length <= maxLength) return str;
  return str.slice(0, maxLength - 1) + '…';
}

/**
 * Check if a tool result indicates user denial
 * Used by UI components to style denied tools differently from errors
 */
export function isToolDenied(result?: string): boolean {
  if (!result) return false;
  try {
    const parsed = JSON.parse(result);
    return parsed.denied === true;
  } catch {
    return false;
  }
}

export interface WebResultLink {
  title: string;
  url: string;
  /** The site's name, from its address. */
  host: string;
}

/** A web search's results as links: only web addresses, each with its title and site. */
export function webResultLinks(result: string | undefined): WebResultLink[] {
  if (!result) return [];
  try {
    const parsed: unknown = JSON.parse(result);
    const rows = (parsed as { results?: unknown } | null)?.results;
    if (!Array.isArray(rows)) return [];
    return rows.flatMap((row) => {
      const { title, url } = (row ?? {}) as { title?: unknown; url?: unknown };
      // An address that can't be read loses only its own link.
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || !URL.canParse(url)) return [];
      const host = new URL(url).hostname.replace(/^www\./, '');
      return [{ title: typeof title === 'string' && title.trim() ? title.trim() : host, url, host }];
    });
  } catch {
    // An answer that can't be read draws no links.
    return [];
  }
}
