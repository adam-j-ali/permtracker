/**
 * What somebody's own words do and don't say about a change, read before its card is drawn: whether they gave a day,
 * and whether they mean to replace what's saved. Only words decide here, so the assistant can't answer for them.
 */

const MONTHS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const WEEKDAYS = "mon(?:day)?|tues?(?:day)?|wed(?:nesday)?|thu(?:rs?(?:day)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?";
const SAYS_A_DAY = new RegExp(
  [
    "\\b(?:today|tonight|yesterday|tomorrow|(?:just|right) now)\\b",
    "\\bthis (?:morning|afternoon|evening)\\b",
    "\\b(?:last|this|next) (?:night|week|month)\\b",
    "\\b(?:days?|weeks?|months?) ago\\b",
    `\\b(?:${MONTHS})\\.? ?\\d`,
    `\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:${MONTHS})\\b`,
    `\\b(?:${WEEKDAYS})\\b`,
    "\\b\\d{1,2}(?:st|nd|rd|th)\\b",
    "\\b\\d{1,4}[/.-]\\d{1,2}\\b",
  ].join("|"),
  "i",
);
/** A bare yes answers a question that already named the day, or the change. */
const SAYS_YES = /^\W*(?:y|yes|yeah|yea|yep|yup|correct|right|sure|ok|okay|exactly|please do|go ahead|do it)\b/i;
const MEANS_TO_REPLACE =
  /\b(?:renew\w*|new card|another|second|again|correct\w*|wrong|mistake|typo|fix\w*|chang\w*|updat\w*|edit\w*|actually|instead|sorry|not|should be|meant|replac\w*|exten\w*|set|put|make it)\b/i;
const MEANS_ONE_MORE = /\b(?:another|second|2nd|one more)\b/i;

/** Whether the words give any day at all, or say yes to one that was asked about. */
export const givesADay = (lately: string, newest: string): boolean => SAYS_A_DAY.test(lately) || SAYS_YES.test(newest);

/** Whether the newest message means to put something in place of what's saved. */
export const meansToReplace = (newest: string): boolean => MEANS_TO_REPLACE.test(newest) || SAYS_YES.test(newest);

/** Whether the newest message asks for a spouse's case without a word of a second one. An answer to the question isn't that. */
export const asksAsIfNone = (newest: string): boolean => /\b(?:spouse|wife|husband|partner)\b/i.test(newest) && !MEANS_ONE_MORE.test(newest) && !SAYS_YES.test(newest);

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const HOUR = 3_600_000;

/** Every day that is "today" somewhere right now, so the guard holds in whatever zone the person is in. */
function todaysDays(now: number): ReadonlySet<string> {
  return new Set([-12, 0, 14].map((h) => new Date(now + h * HOUR).toISOString().slice(0, 10)));
}

/** Whether a change holds today's date, anywhere in it. */
export function holdsToday(value: unknown, now: number): boolean {
  if (typeof value === "string") return DAY.test(value) && todaysDays(now).has(value);
  return value !== null && typeof value === "object" && Object.values(value).some((v) => holdsToday(v, now));
}
