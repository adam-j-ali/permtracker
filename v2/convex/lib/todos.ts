/**
 * A case's to-dos: the person's own, never a legal deadline. A note on a case that's still to be done and has a day IS
 * one. Every list, the reminder emails and the calendar address read this one rule (docs: the notes are the case's
 * `notes`, there's no second kind of to-do and no table).
 */
import { outsideTodoWords } from "./calendarNames";
import { isValidISODate } from "./perm/dates/dateUtils";

/** The to-do's name in every list's `type`, never one of the central deadline types. */
export const TODO_TYPE = "todo";

/** How much of a long note a row, a subject line or a calendar entry carries. */
const TODO_WORDS_MAX = 120;

export interface TodoNote {
  id: string;
  content: string;
  status: "pending" | "done" | "deleted";
  dueDate?: string;
}

export interface TodoCase {
  caseBasis?: unknown;
  courtHearings?: readonly unknown[];
  caseStatus?: string;
  deletedAt?: number;
  notes?: readonly TodoNote[];
}

export interface Todo {
  noteId: string;
  /** The note's first line, cut to TODO_WORDS_MAX. */
  words: string;
  /** "YYYY-MM-DD". */
  day: string;
  done: boolean;
}

/** A note's first line, short enough for a row. */
export function todoWords(content: string): string {
  const line = content.trim().split("\n")[0]?.trim() ?? "";
  return line.length > TODO_WORDS_MAX ? `${line.slice(0, TODO_WORDS_MAX - 1)}…` : line;
}

/** What a list, an email and a calendar call one: marked as the person's own, so nobody takes it for a legal deadline. */
export const todoLabel = (words: string): string => (words ? `Your to-do: ${words}` : "Your to-do");

/** A case's to-dos, ticked ones too: none for a closed or deleted case. */
export function todosOf(c: TodoCase): Todo[] {
  if (c.caseStatus === "closed" || c.deletedAt !== undefined) return [];
  return (c.notes ?? []).flatMap((n) =>
    n.status !== "deleted" && isValidISODate(n.dueDate) ? [{ noteId: n.id, words: todoWords(n.content), day: n.dueDate, done: n.status === "done" }] : [],
  );
}

/** The ones still to be done, which lists, reminders and calendars show. */
export const openTodosOf = (c: TodoCase): Todo[] => todosOf(c).filter((t) => !t.done);

/**
 * Open to-dos on one day, as one line ("Call the employer; send the letter"), for a reminder that names a day once.
 * It leaves the app, so each one's words go through outsideTodoWords.
 */
export function todosByDay(c: TodoCase): { day: string; words: string }[] {
  const days = new Map<string, string[]>();
  for (const t of openTodosOf(c)) days.set(t.day, [...(days.get(t.day) ?? []), outsideTodoWords(c, t.words)]);
  return [...days].map(([day, words]) => ({ day, words: words.filter(Boolean).join("; ") }));
}

/** Whether a line a page prints is a to-do's (todoLabel), which the screen-sharing mask blurs. */
export const isTodoLabel = (line: string): boolean => line.startsWith(todoLabel(""));

/**
 * Whether a to-do leaves the app in an email, a push or a calendar address: off until the Privacy Policy names it
 * (the Convex env var TODO_REMINDERS_OPEN, "on"). The app's own pages show them either way.
 */
export const todoRemindersOpen = (): boolean => process.env.TODO_REMINDERS_OPEN === "on";
