/**
 * The page a person is on picks which of the assistant's tools go with each message, to keep the message small. What
 * they ask for picks more: "close all my PWD cases" or "turn off email reminders" works from any page, not only from
 * the list with cases ticked or from Settings. Matching too many words only costs tokens; every change still shows
 * its card (src/lib/ai/tool-permissions.ts).
 */
const ASKS: readonly (readonly [words: RegExp, tools: readonly string[]])[] = [
  [
    /\b(all|every|each|both|these|those|them|selected|several|multiple|bulk|cases)\b/i,
    ["bulkUpdateStatus", "bulkArchiveCases", "bulkDeleteCases", "bulkCalendarSync", "bulkMarkCases"],
  ],
  [/\b(calendars?|sync\w*|unsync\w*)\b/i, ["syncToCalendar", "unsyncFromCalendar", "bulkCalendarSync"]],
  [/\b(settings?|preferences?|remind\w*|notif\w*|emails?|quiet|dark|light|theme|urgent)\b/i, ["updateSettings", "getSettings"]],
  [/\b(notif\w*|alerts?|unread)\b/i, ["markNotificationRead", "markAllNotificationsRead", "deleteNotification", "clearAllNotifications"]],
  [
    /\b(templates?|job descriptions?)\b/i,
    ["listJobDescriptionTemplates", "createJobDescriptionTemplate", "updateJobDescriptionTemplate", "deleteJobDescriptionTemplate"],
  ],
  [/\b(refresh|reload)\b/i, ["refreshPage"]],
];

/** How many of the person's latest messages are read: "yes, do that" follows the message that named the change. */
const MESSAGES_READ = 3;

type Said = { role?: string; parts?: readonly { type: string; text?: string }[] };

/** The person's latest words, newest messages only. */
export function latestWords(messages: readonly Said[]): string {
  return messages
    .filter((m) => m.role === "user")
    .slice(-MESSAGES_READ)
    .flatMap((m) => m.parts ?? [])
    .map((p) => (p.type === "text" ? (p.text ?? "") : ""))
    .join("\n");
}

/** The tools those words ask for, beyond the ones the page brings. */
export function toolsAskedFor(words: string): string[] {
  return [...new Set(ASKS.flatMap(([asked, tools]) => (asked.test(words) ? tools : [])))];
}
