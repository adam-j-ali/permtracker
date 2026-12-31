/**
 * Tool Icons and Color Configuration
 *
 * Centralized mapping of tool names to their icons and colors.
 * Used by ToolCallCard for consistent visual representation.
 *
 * Design: the site's calm look
 * - Icons from @phosphor-icons/react
 * - Colors follow semantic meaning
 */

import { ArchiveIcon, BookmarkSimpleIcon, CalendarCheckIcon, BuildingsIcon, ChartBarIcon, GlobeHemisphereWestIcon, PathIcon, TargetIcon, UsersThreeIcon, HourglassMediumIcon, ListNumbersIcon, TagIcon, ArrowCounterClockwiseIcon as RotateCcw, ArrowDownIcon, ArrowsClockwiseIcon as CalendarSync, ArrowsClockwiseIcon as RefreshCw, BellIcon, BellSlashIcon as BellOff, BookOpenIcon, CalendarIcon,
  MoneyIcon, CalendarMinusIcon, CalendarPlusIcon, CheckIcon, ChecksIcon as CheckCheck, DatabaseIcon, DownloadSimpleIcon, EnvelopeSimpleIcon, EyeIcon, FileTextIcon, GearIcon as Settings, GlobeIcon, MagnifyingGlassIcon as Search, NavigationArrowIcon as Navigation2, PencilIcon, PlusIcon, SlidersHorizontalIcon, TrashIcon as Trash2, UserMinusIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

import { TOOL_DISPLAY_NAMES } from '@/lib/ai/toolNames';

/**
 * Tool name to icon mapping
 * Keys match AI SDK tool names from convex/lib/chatTools.ts
 */
export const TOOL_ICONS: Record<string, PhosphorIcon> = {
  // Read-only tools (current)
  queryCases: DatabaseIcon,
  searchKnowledge: BookOpenIcon,
  searchWeb: GlobeIcon,

  // Public records
  lookupDolCase: Search,
  findDolCase: Search,
  estimateDecision: HourglassMediumIcon,
  dolQueue: ListNumbersIcon,
  visaBulletin: CalendarIcon,
  searchSponsors: Search,
  sponsorProfile: BuildingsIcon,
  findSocCode: TagIcon,
  uscisFigures: ListNumbersIcon,
  h1bSixYearLimit: CalendarIcon,
  checkRecruitmentDates: CalendarIcon,
  receiptSample: ChartBarIcon,
  uscisStepTimes: HourglassMediumIcon,
  uscisProcessingTimes: HourglassMediumIcon,
  lcaWages: MoneyIcon,
  uscisFilingCharts: CalendarIcon,
  borderWaits: GlobeHemisphereWestIcon,
  airportWaits: GlobeHemisphereWestIcon,
  immigrationPrograms: GlobeIcon,
  accountNextCodes: ListNumbersIcon,
  accountUpdates: ListNumbersIcon,
  n400Offices: BuildingsIcon,
  consulates: GlobeHemisphereWestIcon,
  reportedTimelines: UsersThreeIcon,
  timesAtPlace: BuildingsIcon,
  estimateAccuracy: TargetIcon,
  masterSearch: Search,
  calculateDate: CalendarIcon,
  whichUscisForm: BookOpenIcon,
  myRoad: PathIcon,
  sharedCases: UsersThreeIcon,
  myAlerts: BellIcon,

  // Case CRUD tools
  openCaseForm: PencilIcon,
  createCase: PlusIcon,
  updateCase: PencilIcon,
  archiveCase: ArchiveIcon,
  reopenCase: RotateCcw,
  deleteCase: Trash2,
  addCasesByNumber: PlusIcon,
  setRoadGoal: PathIcon,
  labelDocument: TagIcon,
  followCase: BellIcon,
  followReceipt: BellIcon,
  exportCases: DownloadSimpleIcon,
  addReminderRecipient: EnvelopeSimpleIcon,
  removeReminderRecipient: UserMinusIcon,
  inviteClient: UserPlusIcon,
  restoreCase: RotateCcw,
  setBulletinAlert: BellIcon,
  linkFamilyCase: UsersThreeIcon,
  startFamilyCase: UsersThreeIcon,
  answerSuggestedDate: CalendarCheckIcon,
  changeClientLink: UserMinusIcon,

  // Other action tools
  syncCalendar: CalendarIcon,
  searchCases: Search,
  generateDocument: FileTextIcon,
  refreshData: RefreshCw,

  // Navigation tools
  navigate: Navigation2,
  viewCase: EyeIcon,
  scrollTo: ArrowDownIcon,
  refreshPage: RefreshCw,

  // Calendar sync tools
  syncToCalendar: CalendarPlusIcon,
  unsyncFromCalendar: CalendarMinusIcon,

  // Notification tools
  markNotificationRead: CheckIcon,
  markAllNotificationsRead: CheckCheck,
  deleteNotification: BellIcon,
  clearAllNotifications: BellOff,

  // Settings tools
  updateSettings: Settings,
  getSettings: SlidersHorizontalIcon,

  // Bulk operation tools
  bulkUpdateStatus: RefreshCw,
  bulkArchiveCases: ArchiveIcon,
  bulkDeleteCases: Trash2,
  bulkCalendarSync: CalendarSync,
  bulkMarkCases: BookmarkSimpleIcon,
} as const;

/**
 * Tool name to color class mapping
 * Colors indicate tool type/category:
 * - Blue: Data queries (database operations)
 * - Ink: Knowledge, documentation and settings (stage colours mark stages only)
 * - Lime: External/web
 * - Amber: Modification (future)
 * - Red: Destructive (future)
 * - Teal: Sync operations (future)
 */
export const TOOL_COLORS: Record<string, string> = {
  // Read-only tools
  queryCases: 'text-data-info-ink ',
  searchKnowledge: 'text-foreground',
  searchWeb: 'text-primary ',

  // Case CRUD tools
  openCaseForm: 'text-muted-foreground ',
  createCase: 'text-primary ',
  updateCase: 'text-data-warn-ink ',
  archiveCase: 'text-muted-foreground ',
  reopenCase: 'text-data-info-ink ',
  deleteCase: 'text-destructive ',
  addCasesByNumber: 'text-primary ',
  setRoadGoal: 'text-primary ',
  labelDocument: 'text-primary ',
  followCase: 'text-primary ',
  followReceipt: 'text-primary ',
  exportCases: 'text-primary ',
  addReminderRecipient: 'text-primary ',
  removeReminderRecipient: 'text-primary ',
  inviteClient: 'text-primary ',
  restoreCase: 'text-primary ',
  setBulletinAlert: 'text-primary ',
  linkFamilyCase: 'text-primary ',
  startFamilyCase: 'text-primary ',
  answerSuggestedDate: 'text-primary ',
  changeClientLink: 'text-primary ',

  // Other action tools
  syncCalendar: 'text-primary ',
  searchCases: 'text-data-info-ink ',
  generateDocument: 'text-data-info-ink ',
  refreshData: 'text-data-info-ink ',

  // Navigation tools (slate/neutral for non-data actions)
  navigate: 'text-muted-foreground ',
  viewCase: 'text-data-info-ink ',
  scrollTo: 'text-muted-foreground ',
  refreshPage: 'text-muted-foreground ',

  // Calendar sync tools
  syncToCalendar: 'text-primary ',
  unsyncFromCalendar: 'text-data-warn-ink ',

  // Notification tools
  markNotificationRead: 'text-primary ',
  markAllNotificationsRead: 'text-primary ',
  deleteNotification: 'text-destructive ',
  clearAllNotifications: 'text-destructive ',

  // Settings tools
  updateSettings: 'text-foreground',
  getSettings: 'text-foreground',

  // Bulk operation tools (amber/red for destructive)
  bulkUpdateStatus: 'text-data-warn-ink ',
  bulkArchiveCases: 'text-muted-foreground ',
  bulkDeleteCases: 'text-destructive ',
  bulkCalendarSync: 'text-primary ',
  bulkMarkCases: 'text-primary ',
} as const;

/**
 * Tool loading messages (shown during pending state)
 */
export const TOOL_LOADING_MESSAGES: Record<string, string> = {
  // Read-only tools
  queryCases: 'Searching cases...',
  searchKnowledge: 'Searching knowledge base...',
  searchWeb: 'Searching the web...',

  // Public records
  lookupDolCase: "Reading DOL's record...",
  findDolCase: "Looking through that day's filings...",
  estimateDecision: 'Working out the estimate...',
  dolQueue: "Reading DOL's processing times...",
  visaBulletin: 'Reading the visa bulletin...',
  searchSponsors: "Searching DOL's records...",
  sponsorProfile: "Reading the sponsor's record...",
  findSocCode: 'Finding the SOC code...',
  uscisFigures: "Reading USCIS's figures...",
  h1bSixYearLimit: 'Working out the six years...',
  checkRecruitmentDates: 'Checking the dates...',
  receiptSample: "Reading the receipt-number sample...",
  uscisStepTimes: 'Reading how long USCIS steps take...',
  uscisProcessingTimes: "Reading USCIS's posted processing times...",
  lcaWages: "Reading H-1B wages...",
  uscisFilingCharts: "Reading USCIS's filing chart notice...",
  borderWaits: "Reading CBP's border waits...",
  airportWaits: "Reading CBP's airport waits...",
  immigrationPrograms: "Reading where the program stands...",
  accountNextCodes: "Looking up what came next...",
  accountUpdates: "Counting account updates...",
  n400Offices: "Reading USCIS's N-400 counts...",
  consulates: "Reading State's consulate figures...",
  reportedTimelines: 'Reading the reported timelines...',
  timesAtPlace: 'Reading the times there...',
  estimateAccuracy: "Reading the estimates' record...",
  masterSearch: 'Searching every record...',
  calculateDate: 'Working out the date...',
  whichUscisForm: 'Finding the form...',
  myRoad: 'Reading your home page...',
  sharedCases: 'Reading the cases shared with you...',
  myAlerts: 'Reading what you follow...',

  // Case CRUD tools
  openCaseForm: 'Opening the case form...',
  createCase: 'Creating case...',
  updateCase: 'Updating case...',
  archiveCase: 'Closing case...',
  reopenCase: 'Reopening case...',
  deleteCase: 'Deleting case...',
  addCasesByNumber: 'Adding cases...',
  setRoadGoal: 'Setting the road...',
  labelDocument: 'Filing the document...',
  followCase: 'Changing the alert...',
  followReceipt: 'Changing the alert...',
  exportCases: 'Gathering the cases...',
  addReminderRecipient: 'Sending the invitation...',
  removeReminderRecipient: 'Removing them...',
  inviteClient: 'Sending the invitation...',
  restoreCase: 'Bringing it back...',
  setBulletinAlert: 'Changing the alert...',
  linkFamilyCase: 'Linking the cases...',
  startFamilyCase: 'Starting the case...',
  answerSuggestedDate: 'Checking the dates...',
  changeClientLink: 'Changing who sees it...',

  // Other action tools
  syncCalendar: 'Syncing calendar...',

  // Navigation tools
  navigate: 'Navigating...',
  viewCase: 'Opening case...',
  scrollTo: 'Scrolling...',
  refreshPage: 'Refreshing...',

  // Calendar sync tools
  syncToCalendar: 'Syncing to calendar...',
  unsyncFromCalendar: 'Removing from calendar...',

  // Notification tools
  markNotificationRead: 'Marking as read...',
  markAllNotificationsRead: 'Marking all as read...',
  deleteNotification: 'Deleting notification...',
  clearAllNotifications: 'Clearing notifications...',

  // Settings tools
  updateSettings: 'Updating settings...',
  getSettings: 'Retrieving settings...',

  // Bulk operation tools
  bulkUpdateStatus: 'Updating case statuses...',
  bulkArchiveCases: 'Closing cases...',
  bulkDeleteCases: 'Deleting cases...',
  bulkCalendarSync: 'Updating calendar sync...',
  bulkMarkCases: 'Updating cases...',
} as const;

/**
 * Get color class for a tool, with fallback
 */
export function getToolColor(tool: string): string {
  return TOOL_COLORS[tool] ?? 'text-muted-foreground ';
}

/**
 * Get display name for a tool, with fallback
 */
export function getToolDisplayName(tool: string): string {
  return TOOL_DISPLAY_NAMES[tool] ?? formatToolName(tool);
}

/**
 * Get loading message for a tool, with fallback
 */
export function getToolLoadingMessage(tool: string): string {
  return TOOL_LOADING_MESSAGES[tool] ?? 'Processing...';
}

/**
 * Format a tool name to human-readable form (fallback)
 * e.g., "queryCases" -> "Query Cases"
 */
function formatToolName(name: string): string {
  return name
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (str) => str.toUpperCase())
    .trim();
}
