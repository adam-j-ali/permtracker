import { CHAT_MAX_STEPS } from "@/lib/ai/limits";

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
  [/\b(calendars?|sync\w*|unsync\w*)\b/i, ["syncToCalendar", "unsyncFromCalendar", "bulkCalendarSync", "updateSettings", "getSettings"]],
  [/\b(settings?|preferences?|remind\w*|notif\w*|emails?|quiet|dark|light|theme|urgent)\b/i, ["updateSettings", "getSettings"]],
  [/\b(notif\w*|alerts?|unread)\b/i, ["markNotificationRead", "markAllNotificationsRead", "deleteNotification", "clearAllNotifications"]],
  [
    /\b(templates?|job descriptions?)\b/i,
    ["listJobDescriptionTemplates", "createJobDescriptionTemplate", "updateJobDescriptionTemplate", "deleteJobDescriptionTemplate"],
  ],
  [/\b(refresh|reload)\b/i, ["refreshPage"]],
  // A recruitment date being planned, before there's anything to save.
  [/\b(recruit\w*|sundays?|ads?|advert\w*|newspapers?|journal|job orders?|notice of filing|post(?:ed|ing)|pwd|wage determinations?|9089|file|filed|filing)\b/i, ["checkRecruitmentDates"]],
  [/\b(blur\w*|mask\w*|screen.?shar\w*|shar\w* my screen)\b/i, ["updateSettings", "getSettings"]],
  // A DOL number as it's pasted, dashes or not.
  [/\b[cghip][\s-]?\d{3}[\s-]?\d{5}[\s-]?\d{4,}|\bby number\b/i, ["addCasesByNumber"]],
  [/\b(goal|road|journey|niw|national interest|self.?petition\w*|eb.?1a?|family|kind of case|working toward)\b/i, ["setRoadGoal"]],
  [/\b(documents?|files|uploads?|uploaded|label\w*|proof|proves?)\b/i, ["labelDocument"]],
  [/\b(follow\w*|unfollow\w*|watch\w*|track\w*|alerts?|e?mail me|let me know|tell me when)\b/i, ["followCase", "followReceipt"]],
  [/\b(export\w*|download\w*|csv|json|spreadsheets?|excel)\b/i, ["exportCases"]],
  // Someone else on a case: an address in the message is one of the ways to ask.
  [/\b(remind\w*|paralegal|recipients?|second person|copy|cc)\b|@/i, ["addReminderRecipient", "removeReminderRecipient"]],
  [/\b(invit\w*|shar(?:e|es|ed|ing)|clients?|attorney|lawyer)\b|@/i, ["inviteClient", "changeClientLink"]],
  [/\b(undo\w*|restor\w*|undelet\w*|deleted|bring (?:it|them|that|this|back)|get (?:it|them|that|this) back|by mistake)\b/i, ["restoreCase"]],
  [/\b(link\w*|unlink\w*|household|spouse\w*|wife\w*|husband\w*|child\w*|kids?|son|daughter)\b/i, ["linkFamilyCase", "startFamilyCase"]],
  [/\b(suggest\w*)\b/i, ["answerSuggestedDate"]],
  [
    /\b(deadline\w*|due|last day|how long do (?:i|we) have|respond|response|answer|audit\w*|rfe|evidence|expir\w*|valid\w*|renew\w*|extend\w*|extension|cap.?gap|opt|work permit|ead|i-?751|conditional|citizenship|naturaliz\w*|days (?:abroad|outside)|asylum clock|unlawful presence|laid off|layoff|change jobs?|new job|portab\w*|ac21|cspa|age out|ages? out|turns? 21)\b/i,
    ["calculateDate"],
  ],
  [/\b(which|what) (?:uscis )?form\b|\bform (?:do|should|to)\b/i, ["whichUscisForm"]],
  [/\b(follow\w*|watch\w*|track\w*|alerts?|e?mails?|subscri\w*|notif\w*|updates?|chang\w*|news)\b/i, ["myAlerts"]],
  [/\b(bulletin|priority date|alerts?|e?mail me|let me know|tell me when)\b/i, ["setBulletinAlert"]],
];

/** Public reads whose own words are long, or that few questions need: they come with the words that ask for them alone. */
export const BROUGHT_BY_WORDS: ReadonlySet<string> = new Set(["calculateDate", "whichUscisForm", "myAlerts"]);

/**
 * The two forms that hold every date and number a case has: as large as all the other tools together. They come with
 * words that make or change a case, or a date to put on one. Until then openCaseForm stands in for them, and calling it
 * brings them from the reply's next step, so a change asked for in any other words still goes through.
 */
const CASE_FORMS: ReadonlySet<string> = new Set(["createCase", "updateCase"]);
const FORM_OPENER = "openCaseForm";
const CHANGES_A_CASE =
  /\b(add\w*|creat\w*|new case|set|chang\w*|updat\w*|edit\w*|fix\w*|correct\w*|mark\w*|mov(?:e|ed|ing)|record it|sav(?:e|ed|ing)|notes?|put|enter\w*|clear\w*|remov\w*|renam\w*|bookmark\w*|favou?rite\w*|(?:un)?star|(?:un)?pin|off my timeline|priority to|start(?:ed)? a)\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/i;

type Step = { toolCalls: readonly { toolName: string }[] };

/** The tools a reply's next step is sent, or undefined when there's nothing to hold back (actions are off). */
export function toolsForStep(tools: readonly string[], words: string, steps: readonly Step[]): string[] | undefined {
  if (!tools.includes(FORM_OPENER)) return undefined;
  const open = CHANGES_A_CASE.test(words) || steps.some((s) => s.toolCalls.some((c) => c.toolName === FORM_OPENER));
  return tools.filter((name) => (open ? name !== FORM_OPENER : !CASE_FORMS.has(name)));
}

/** Looking things up stops here, and the reply is written from what was read: the rest of its time is for the words. */
const LAST_LOOKUP_MS = 30_000;
export const ANSWER_FROM_WHAT_WAS_READ =
  "Answer now from what the tools have already given you: there's no time for another look-up in this reply. Give every figure you have, say plainly which part you couldn't find, and name the page where it can be looked up.";

/** A question that has looked long enough is answered with what it has. A change to a case keeps its steps, so its card still comes. */
export function timeToAnswer(words: string, steps: readonly Step[], sinceMs: number): boolean {
  if (steps.length === 0 || CHANGES_A_CASE.test(words) || steps.some((s) => s.toolCalls.some((c) => c.toolName === FORM_OPENER))) return false;
  return sinceMs >= LAST_LOOKUP_MS || steps.length >= CHAT_MAX_STEPS - 1;
}

/** How many of the person's latest messages are read: "yes, do that" follows the message that named the change. */
const MESSAGES_READ = 3;

type Said = { role?: string; parts?: readonly { type: string; text?: string }[] };

/** The person's latest words, newest messages only. */
export function latestWords(messages: readonly Said[], howMany = MESSAGES_READ): string {
  return messages
    .filter((m) => m.role === "user")
    .slice(-howMany)
    .flatMap((m) => m.parts ?? [])
    .map((p) => (p.type === "text" ? (p.text ?? "") : ""))
    .join("\n");
}

/** The tools those words ask for, beyond the ones the page brings. */
export function toolsAskedFor(words: string): string[] {
  return [...new Set(ASKS.flatMap(([asked, tools]) => (asked.test(words) ? tools : [])))];
}
