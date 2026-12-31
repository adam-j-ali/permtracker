/**
 * What each of the assistant's tools is called in words: on its card in the chat, and in a reply that names a tool by
 * its code name (`plainToolNames`). The prompt forbids code names, and a model breaks that rule now and then, so the
 * reply's text is checked too (plainDashes.ts, on the stream).
 */
import { CHAT_TOOL_NAMES } from '@convex/lib/chatTools';

export const TOOL_DISPLAY_NAMES: Record<(typeof CHAT_TOOL_NAMES)[number], string> & Record<string, string> = {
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
  borderWaits: 'Border waits',
  airportWaits: 'Airport waits',
  immigrationPrograms: 'Visa and parole programs',
  accountNextCodes: 'Account codes',
  accountUpdates: 'Account updates',
  n400Offices: 'N-400 waits by office',
  consulates: 'Consulates',
  reportedTimelines: 'Reported timelines',
  timesAtPlace: 'Times at one place',
  estimateAccuracy: 'Estimate record',
  masterSearch: 'Master search',
  calculateDate: 'Date calculator',
  whichUscisForm: 'Form finder',
  myRoad: 'Your road',
  sharedCases: 'Cases shared with you',
  myAlerts: 'What you follow',
  immigrationCourts: 'Immigration court figures',
  getPageContext: 'This page',

  // Case CRUD tools
  openCaseForm: 'Case form',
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
  startFamilyCase: 'Start a family case',
  answerSuggestedDate: "A client's suggested date",
  changeClientLink: 'Change who sees a case',

  // Other action tools
  syncCalendar: 'Sync calendar',
  searchCases: 'Search cases',
  generateDocument: 'Generate document',
  refreshData: 'Refresh data',

  // Job description templates
  listJobDescriptionTemplates: 'Job description templates',
  createJobDescriptionTemplate: 'Create job description template',
  updateJobDescriptionTemplate: 'Update job description template',
  deleteJobDescriptionTemplate: 'Delete job description template',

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
};

/**
 * A finished lookup's row, in the words a person would use for what was done: "Looked through your cases: 1 found". A step
 * that changes something keeps its name above (its card was titled with it).
 */
export const TOOL_ROW_WORDS: Record<string, string> = {
  queryCases: 'Looked through your cases',
  searchKnowledge: 'Searched our guides',
  searchWeb: 'Searched the web',
  lookupDolCase: "Looked up the case in DOL's records",
  findDolCase: "Looked for the case in that day's filings",
  estimateDecision: 'Worked out a decision estimate',
  dolQueue: "Read DOL's processing times",
  visaBulletin: 'Read the visa bulletin',
  searchSponsors: 'Searched the sponsor records',
  sponsorProfile: "Read the sponsor's record",
  findSocCode: 'Looked up the job code',
  uscisFigures: "Read USCIS's figures",
  h1bSixYearLimit: 'Worked out the H-1B six years',
  checkRecruitmentDates: 'Checked the recruitment dates',
  receiptSample: 'Read our receipt-number sample',
  uscisStepTimes: 'Read how long USCIS steps take',
  uscisProcessingTimes: "Read USCIS's processing times",
  lcaWages: 'Read H-1B wages',
  uscisFilingCharts: "Read USCIS's filing chart",
  borderWaits: 'Checked the border waits',
  airportWaits: 'Checked the airport waits',
  immigrationPrograms: 'Checked where the program stands',
  accountNextCodes: 'Looked up what came next',
  accountUpdates: 'Counted account updates',
  n400Offices: 'Read N-400 waits by office',
  consulates: 'Read the consulate figures',
  reportedTimelines: 'Read reported timelines',
  timesAtPlace: 'Read the times at that place',
  estimateAccuracy: "Read the estimates' record",
  masterSearch: 'Searched every record',
  calculateDate: 'Worked out a date',
  whichUscisForm: 'Found the form',
  myRoad: 'Read your home page',
  sharedCases: 'Looked at the cases shared with you',
  myAlerts: 'Looked at what you follow',
  immigrationCourts: 'Read immigration court figures',
  getPageContext: 'Looked at this page',
  getSettings: 'Read your settings',
  listJobDescriptionTemplates: 'Looked at your job description templates',
};

/** A one-word name ("navigate", "consulates") is also an English word, so only one set as code is a tool's. */
// eslint-disable-next-line security/detect-non-literal-regexp -- built from our own fixed list of names
const inText = new RegExp(`(?<![\\w/.])(${CHAT_TOOL_NAMES.filter((name) => /[A-Z]/.test(name)).join('|')})(?!\\w)(?:\\(\\))?`, 'g');
// eslint-disable-next-line security/detect-non-literal-regexp -- built from our own fixed list of names
const asCode = new RegExp(`^\`(${CHAT_TOOL_NAMES.join('|')})(?:\\(\\))?\`$`);

/** A piece of a reply with every tool's code name in words; a name set as code loses the code marks with it. */
export function plainToolNames(text: string): string {
  const code = asCode.exec(text);
  if (code) return TOOL_DISPLAY_NAMES[code[1]!]!;
  return text.replace(inText, (_, name: string) => TOOL_DISPLAY_NAMES[name]!);
}
