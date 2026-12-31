/**
 * Tool Permission System
 *
 * Defines permission levels for AI chatbot tools to control
 * which actions require user confirmation before execution.
 *
 * Permission Levels:
 * - autonomous: No confirmation needed, executes immediately
 * - confirm: Requires confirmation in CONFIRM mode, auto-executes in AUTO mode
 * - destructive: Always requires confirmation, even in AUTO mode
 *
 * @module tool-permissions
 */

import type { CHAT_TOOL_NAMES } from '@convex/lib/chatTools';

/** A tool's name, from the one list of them. */
type ChatToolName = (typeof CHAT_TOOL_NAMES)[number];

/**
 * Permission level for a tool
 */
export type PermissionLevel = 'autonomous' | 'confirm' | 'destructive';

/**
 * Action mode for the chatbot
 * - off: Actions are disabled
 * - confirm: Confirm-level tools require user approval
 * - auto: Confirm-level tools execute automatically
 */
export type ActionMode = 'off' | 'confirm' | 'auto';

/**
 * Tool permission registry
 *
 * Maps tool names to their permission levels.
 * Default is 'confirm' for any tool not listed here.
 *
 * Uses ChatToolName for type safety - prevents typos in tool names.
 */
export const TOOL_PERMISSIONS: Partial<Record<ChatToolName, PermissionLevel>> = {
  // ==========================================================================
  // AUTONOMOUS - No confirmation needed
  // These tools only read data or perform non-destructive navigation
  // ==========================================================================

  // Data queries (read-only)
  queryCases: 'autonomous',
  searchKnowledge: 'autonomous',
  searchWeb: 'autonomous',

  // Public records (read-only): the /v1 API's and the MCP server's reads
  lookupDolCase: 'autonomous',
  findDolCase: 'autonomous',
  estimateDecision: 'autonomous',
  dolQueue: 'autonomous',
  visaBulletin: 'autonomous',
  searchSponsors: 'autonomous',
  sponsorProfile: 'autonomous',
  findSocCode: 'autonomous',
  uscisFigures: 'autonomous',
  h1bSixYearLimit: 'autonomous',
  checkRecruitmentDates: 'autonomous',
  receiptSample: 'autonomous',
  uscisStepTimes: 'autonomous',
  uscisProcessingTimes: 'autonomous',
  lcaWages: 'autonomous',
  uscisFilingCharts: 'autonomous',
  borderWaits: 'autonomous',
  airportWaits: 'autonomous',
  immigrationPrograms: 'autonomous',
  accountNextCodes: 'autonomous',
  accountUpdates: 'autonomous',
  masterSearch: 'autonomous',
  calculateDate: 'autonomous',
  whichUscisForm: 'autonomous',
  n400Offices: 'autonomous',
  consulates: 'autonomous',
  immigrationCourts: 'autonomous',
  reportedTimelines: 'autonomous',
  timesAtPlace: 'autonomous',
  estimateAccuracy: 'autonomous',

  // The waiting side's own home page (read-only)
  myRoad: 'autonomous',

  // The person's own, read-only: cases shared with them and what they follow
  sharedCases: 'autonomous',
  myAlerts: 'autonomous',

  // Navigation tools (non-destructive)
  navigate: 'autonomous',
  viewCase: 'autonomous',
  scrollTo: 'autonomous',
  refreshPage: 'autonomous',

  // ==========================================================================
  // CONFIRM - Ask in CONFIRM mode, auto in AUTO mode
  // These tools modify data but changes are reversible
  // ==========================================================================

  // Case CRUD operations (reversible)
  openCaseForm: 'autonomous',
  createCase: 'confirm',
  updateCase: 'confirm',
  archiveCase: 'confirm', // Closes case
  reopenCase: 'confirm',
  addCasesByNumber: 'confirm',
  setRoadGoal: 'confirm', // Only a road with no step filled in
  labelDocument: 'confirm', // A label; the file isn't touched
  followCase: 'confirm', // Emails to the account's own address
  followReceipt: 'confirm', // The same
  setBulletinAlert: 'confirm', // The same
  linkFamilyCase: 'confirm', // Unlinking undoes it
  startFamilyCase: 'confirm', // Deleting the new case undoes it
  answerSuggestedDate: 'confirm', // Saving or leaving out one date the firm can edit
  restoreCase: 'confirm', // Deleting it again undoes it
  exportCases: 'confirm', // A link to the person's own file

  // Calendar tools (reversible)
  syncToCalendar: 'confirm',
  unsyncFromCalendar: 'confirm',

  // Notification tools (single item - reversible or low impact)
  markNotificationRead: 'confirm',

  // Settings tools
  updateSettings: 'confirm', // Modifies user preferences
  getSettings: 'autonomous', // Read-only

  // Job description template tools
  listJobDescriptionTemplates: 'autonomous', // Read-only
  createJobDescriptionTemplate: 'confirm', // Creates template

  // ==========================================================================
  // DESTRUCTIVE - Always ask, even in AUTO mode
  // These tools cause irreversible changes
  // ==========================================================================

  // An email to someone else, or taking them off: a yes on the card every time, in auto mode too
  addReminderRecipient: 'destructive',
  removeReminderRecipient: 'destructive',
  inviteClient: 'destructive',
  changeClientLink: 'destructive',

  // Permanent deletion, or text written over with no earlier copy kept
  deleteCase: 'destructive',
  deleteNotification: 'destructive',
  updateJobDescriptionTemplate: 'destructive',
  deleteJobDescriptionTemplate: 'destructive',

  // Bulk notification operations (irreversible batch actions)
  markAllNotificationsRead: 'destructive',
  clearAllNotifications: 'destructive',

  // Bulk case operations (DESTRUCTIVE - always require confirmation)
  bulkMarkCases: 'confirm', // Bookmarks and the timeline: undone the same way
  bulkUpdateStatus: 'destructive',
  bulkArchiveCases: 'destructive',
  bulkDeleteCases: 'destructive',
  bulkCalendarSync: 'destructive',
};

/**
 * Get the permission level for a tool
 *
 * @param toolName - The name of the tool
 * @returns The permission level (defaults to 'confirm' if not found)
 */
export function getToolPermission(toolName: string): PermissionLevel {
  // Cast to ChatToolName for lookup, defaulting to 'confirm' for unknown tools
  return (TOOL_PERMISSIONS as Record<string, PermissionLevel>)[toolName] ?? 'confirm';
}

/**
 * Check if a tool requires user confirmation before execution
 *
 * @param toolName - The name of the tool
 * @param actionMode - Current action mode setting
 * @returns true if confirmation is required, false otherwise
 *
 * @example
 * // In CONFIRM mode
 * requiresConfirmation('queryCases', 'confirm'); // false (autonomous)
 * requiresConfirmation('createCase', 'confirm'); // true (confirm-level)
 * requiresConfirmation('deleteCase', 'confirm'); // true (destructive)
 *
 * @example
 * // In AUTO mode
 * requiresConfirmation('queryCases', 'auto'); // false (autonomous)
 * requiresConfirmation('createCase', 'auto'); // false (auto-executes)
 * requiresConfirmation('deleteCase', 'auto'); // true (always confirm)
 *
 * @example
 * // In OFF mode (actions disabled)
 * requiresConfirmation('queryCases', 'off'); // false (read-only allowed)
 * requiresConfirmation('createCase', 'off'); // true (blocked)
 */
export function requiresConfirmation(
  toolName: string,
  actionMode: ActionMode
): boolean {
  const permission = getToolPermission(toolName);

  // Autonomous tools never require confirmation
  if (permission === 'autonomous') {
    return false;
  }

  // Destructive tools always require confirmation
  if (permission === 'destructive') {
    return true;
  }

  // Confirm-level tools:
  // - In AUTO mode: no confirmation needed
  // - In CONFIRM mode: confirmation required
  // - In OFF mode: confirmation required (will be blocked)
  if (actionMode === 'auto') {
    return false;
  }

  return true;
}

/**
 * Check if a tool is allowed to execute based on action mode
 *
 * This is different from requiresConfirmation - this checks if the
 * tool can be executed at all in the current mode.
 *
 * @param toolName - The name of the tool
 * @param actionMode - Current action mode setting
 * @returns true if the tool can be executed, false if blocked
 */
export function isToolAllowed(
  toolName: string,
  actionMode: ActionMode
): boolean {
  const permission = getToolPermission(toolName);

  // Autonomous tools are always allowed (they're read-only/navigation)
  if (permission === 'autonomous') {
    return true;
  }

  // In OFF mode, only autonomous tools are allowed
  if (actionMode === 'off') {
    return false;
  }

  // In CONFIRM or AUTO mode, all tools are allowed (with appropriate confirmation)
  return true;
}
