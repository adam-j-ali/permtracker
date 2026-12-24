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

import { ArchiveIcon, BookmarkSimpleIcon, BuildingsIcon, ChartBarIcon, GlobeHemisphereWestIcon, PathIcon, TargetIcon, UsersThreeIcon, HourglassMediumIcon, ListNumbersIcon, TagIcon, ArrowCounterClockwiseIcon as RotateCcw, ArrowDownIcon, ArrowsClockwiseIcon as CalendarSync, ArrowsClockwiseIcon as RefreshCw, BellIcon, BellSlashIcon as BellOff, BookOpenIcon, CalendarIcon,
  MoneyIcon, CalendarMinusIcon, CalendarPlusIcon, CheckIcon, ChecksIcon as CheckCheck, DatabaseIcon, DownloadSimpleIcon, EnvelopeSimpleIcon, EyeIcon, FileTextIcon, GearIcon as Settings, GlobeIcon, MagnifyingGlassIcon as Search, NavigationArrowIcon as Navigation2, PencilIcon, PlusIcon, SlidersHorizontalIcon, TrashIcon as Trash2, UserMinusIcon, UserPlusIcon } from "@phosphor-icons/react/ssr";
import type { Icon as PhosphorIcon } from "@phosphor-icons/react";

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
  consulates: GlobeHemisphereWestIcon,
  reportedTimelines: UsersThreeIcon,
  timesAtPlace: BuildingsIcon,
  estimateAccuracy: TargetIcon,
  myRoad: PathIcon,

  // Case CRUD tools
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
 * Human-readable tool display names
 */
export const TOOL_DISPLAY_NAMES: Record<string, string> = {
  // Read-only tools
  queryCases: 'Query cases',
  searchKnowledge: 'Search knowledge',
  searchWeb: 'Web search',

  // Public records
  lookupDolCase: 'DOL case lookup',
  findDolCase: 'Case finder',
  estimateDecision: 'Decision estimate',
  dolQueue: 'DOL processing times',
  visaBulletin: 'Visa bulletin',
  searchSponsors: 'Sponsor search',
  sponsorProfile: 'Sponsor record',
  findSocCode: 'SOC code',
  uscisFigures: 'USCIS figures',
  h1bSixYearLimit: 'H-1B six-year limit',
  checkRecruitmentDates: 'Recruitment dates',
  receiptSample: 'Receipt-number sample',
  uscisStepTimes: 'USCIS step times',
  uscisProcessingTimes: 'USCIS processing times',
  lcaWages: "H-1B wages",
  uscisFilingCharts: "USCIS's filing chart",
  consulates: 'Consulates',
  reportedTimelines: 'Reported timelines',
  timesAtPlace: 'Times at one place',
  estimateAccuracy: 'Estimate record',
  myRoad: 'Your road',

  // Case CRUD tools
  createCase: 'Create case',
  updateCase: 'Update case',
  archiveCase: 'Close case',
  reopenCase: 'Reopen case',
  deleteCase: 'Delete case',
  addCasesByNumber: 'Add cases by number',
  setRoadGoal: 'Set the road',
  labelDocument: 'File a document',
  followCase: 'Follow at DOL',
  followReceipt: 'Follow a receipt',
  exportCases: 'Export cases',
  addReminderRecipient: 'Add to reminders',
  removeReminderRecipient: 'Remove from reminders',
  inviteClient: 'Invite to a case',
  restoreCase: 'Restore a case',
  setBulletinAlert: 'Visa bulletin alert',
  linkFamilyCase: 'Link a family case',
  changeClientLink: 'Change who sees a case',

  // Other action tools
  syncCalendar: 'Sync calendar',
  searchCases: 'Search cases',
  generateDocument: 'Generate document',
  refreshData: 'Refresh data',

  // Navigation tools
  navigate: 'Navigate',
  viewCase: 'View case',
  scrollTo: 'Scroll to',
  refreshPage: 'Refresh page',

  // Calendar sync tools
  syncToCalendar: 'Sync to calendar',
  unsyncFromCalendar: 'Remove from calendar',

  // Notification tools
  markNotificationRead: 'Mark as read',
  markAllNotificationsRead: 'Mark all read',
  deleteNotification: 'Delete notification',
  clearAllNotifications: 'Clear notifications',

  // Settings tools
  updateSettings: 'Update settings',
  getSettings: 'Get settings',

  // Bulk operation tools
  bulkUpdateStatus: 'Bulk update status',
  bulkArchiveCases: 'Bulk close cases',
  bulkDeleteCases: 'Bulk delete cases',
  bulkCalendarSync: 'Bulk calendar sync',
  bulkMarkCases: 'Bookmarks and timeline',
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
  consulates: "Reading State's consulate figures...",
  reportedTimelines: 'Reading the reported timelines...',
  timesAtPlace: 'Reading the times there...',
  estimateAccuracy: "Reading the estimates' record...",
  myRoad: 'Reading your home page...',

  // Case CRUD tools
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
