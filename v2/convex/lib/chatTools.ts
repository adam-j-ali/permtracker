/**
 * The assistant's tools by name, so a count can only ever be filed under one of them: the browser sends the name, and
 * anything else it sends is counted as "other", never stored. Held to the chat's own list by
 * src/app/api/chat/__tests__/public-records.test.ts.
 */
export const CHAT_TOOL_NAMES = [
  "queryCases",
  "searchKnowledge",
  "searchWeb",
  "getPageContext",
  "lookupDolCase",
  "findDolCase",
  "estimateDecision",
  "dolQueue",
  "visaBulletin",
  "searchSponsors",
  "sponsorProfile",
  "findSocCode",
  "uscisFigures",
  "h1bSixYearLimit",
  "receiptSample",
  "uscisStepTimes",
  "uscisProcessingTimes",
  "lcaWages",
  "uscisFilingCharts",
  "consulates",
  "immigrationCourts",
  "timesAtPlace",
  "reportedTimelines",
  "estimateAccuracy",
  "myRoad",
  "navigate",
  "viewCase",
  "scrollTo",
  "refreshPage",
  "createCase",
  "updateCase",
  "archiveCase",
  "reopenCase",
  "deleteCase",
  "syncToCalendar",
  "unsyncFromCalendar",
  "markNotificationRead",
  "markAllNotificationsRead",
  "deleteNotification",
  "clearAllNotifications",
  "updateSettings",
  "getSettings",
  "listJobDescriptionTemplates",
  "createJobDescriptionTemplate",
  "updateJobDescriptionTemplate",
  "deleteJobDescriptionTemplate",
  "bulkUpdateStatus",
  "bulkArchiveCases",
  "bulkDeleteCases",
  "bulkCalendarSync",
  "bulkMarkCases",
] as const;

const NAMES: ReadonlySet<string> = new Set(CHAT_TOOL_NAMES);

export const OTHER_TOOL = "other";
export const countedTool = (name: string): string => (NAMES.has(name) ? name : OTHER_TOOL);
