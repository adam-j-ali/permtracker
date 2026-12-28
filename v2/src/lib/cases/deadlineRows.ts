import type { DeadlineItem } from "@convex/lib/dashboardTypes";
import { lowerFirst } from "@convex/lib/format";
import { TODO_TYPE } from "@convex/lib/todos";

/** Rows under one key as one: the first of them, its words joined to the others' ("PWD expires and ETA window closes"). A row with no key stays its own. */
export function joinedByKey<T>(items: readonly T[], keyOf: (d: T) => string | null, wordsOf: (d: T) => string, withWords: (d: T, words: string) => T): T[] {
  const rows = new Map<string | T, { first: T; words: string[] }>();
  for (const d of items) {
    const key = keyOf(d);
    const row = key === null ? undefined : rows.get(key);
    if (!row) rows.set(key ?? d, { first: d, words: [wordsOf(d)] });
    else if (!row.words.includes(wordsOf(d))) row.words.push(wordsOf(d));
  }
  return [...rows.values()].map(({ first, words: [lead = "", ...rest] }) => {
    if (rest.length === 0) return first;
    const more = rest.map(lowerFirst);
    return withWords(first, `${[lead, ...more.slice(0, -1)].join(", ")} and ${more.at(-1)}`);
  });
}

/**
 * A case's deadlines that fall on one day, as one: a wage determination that expires closes the ETA 9089 window the same
 * day, and a board that counted both called one missed case two late deadlines. The rows keep their order, and what's
 * due reads together: "PWD expiration and ETA 9089 filing window closes".
 */
export function oneRowADay(items: readonly DeadlineItem[]): DeadlineItem[] {
  // A to-do keeps its own row: it's ticked on its own, and it isn't a deadline.
  return joinedByKey(items, (d) => (d.type === TODO_TYPE ? null : `${d.caseId}|${d.dueDate}`), (d) => d.label, (d, label) => ({ ...d, label }));
}

/** "today", "tomorrow", "in 7 days". */
const inDays = (n: number): string => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n.toLocaleString("en-US")} days`);

/** A deadline is this week's up to seven days out (calculateUrgency, convex/lib/dashboardHelpers.ts). */
const WEEK_DAYS = 7;

/**
 * How many deadlines are late and how many are due this week, or how far off the next one is: the line the dashboard's
 * board and the calendar both open with. Null when there's no deadline at all.
 */
export function deadlineLine(deadlines: readonly { daysUntil: number }[]): string | null {
  const late = deadlines.filter((d) => d.daysUntil < 0).length;
  const ahead = deadlines.filter((d) => d.daysUntil >= 0).map((d) => d.daysUntil);
  const week = ahead.filter((n) => n <= WEEK_DAYS).length;
  const next = ahead.length > 0 ? Math.min(...ahead) : null;
  const lateWords = late > 0 ? `${late.toLocaleString("en-US")} ${late === 1 ? "deadline is" : "deadlines are"} late` : "";
  if (lateWords && week > 0) return `${lateWords} and ${week.toLocaleString("en-US")} more ${week === 1 ? "is" : "are"} due this week`;
  if (lateWords) return next === null ? lateWords : `${lateWords}, and the next is ${inDays(next)}`;
  if (next === null) return null;
  if (week > 1) return `${week.toLocaleString("en-US")} deadlines this week, the first ${inDays(next)}`;
  return `${week === 1 ? "1 deadline this week," : "The next deadline is"} ${inDays(next)}`;
}

/**
 * The dashboard's and the calendar's opening line for a board that holds the person's own to-dos too: the deadlines'
 * line, then how many to-dos are due, never counted as deadlines.
 */
export function boardLine(items: readonly { daysUntil: number; todo: boolean }[]): string | null {
  const deadlines = deadlineLine(items.filter((d) => !d.todo));
  const due = items.filter((d) => d.todo && d.daysUntil <= WEEK_DAYS).length;
  const todos = due > 0 ? `${due.toLocaleString("en-US")} ${due === 1 ? "to-do is" : "to-dos are"} due this week or late` : null;
  return deadlines && todos ? `${deadlines}. ${todos}` : (deadlines ?? todos);
}
