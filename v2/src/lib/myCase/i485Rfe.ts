/**
 * A request for evidence on the person's own I-485, as their road records it: one entry in the case's rfeEntries that
 * names the I-485 (convex/lib/perm/rfeForms.ts), saved through the case's own update, so the status, the road, the
 * home's "To do now", the calendar and the estimates all read it. The due day is the one printed on the notice, typed
 * by the person and never worked out. Every other entry on the case is kept exactly as it was.
 */
import { newEntryId } from "@convex/lib/ids";
import { longDate } from "@convex/lib/months";
import { RFE_ENTRY_FORMS, rfeEntriesOn, validateRFE, type RfeEntryForm } from "@/lib/perm";

/** An RFE entry as the case stores it and its update takes it. */
export interface StoredRfeEntry {
  id: string;
  title?: string;
  description?: string;
  notes?: string;
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate?: string;
  createdAt: number;
  form?: RfeEntryForm;
}

/** What the person types: the day it came, the due day on the notice, and the day they answered (optional). */
export interface I485RfeDraft {
  receivedDate: string;
  responseDueDate: string;
  responseSubmittedDate: string | null;
}

const text = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/** The case's entries, each with its own fields only, so the update takes them back; anything unreadable is left out. */
export function storedRfeEntries(entries: unknown): StoredRfeEntry[] {
  if (!Array.isArray(entries)) return [];
  const out: StoredRfeEntry[] = [];
  for (const raw of entries) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    const id = text(e.id);
    const receivedDate = text(e.receivedDate);
    const responseDueDate = text(e.responseDueDate);
    if (!id || receivedDate === undefined || responseDueDate === undefined || typeof e.createdAt !== "number") continue;
    const form = (RFE_ENTRY_FORMS as readonly unknown[]).includes(e.form) ? (e.form as RfeEntryForm) : undefined;
    const entry: StoredRfeEntry = { id, receivedDate, responseDueDate, createdAt: e.createdAt };
    for (const key of ["title", "description", "notes", "responseSubmittedDate"] as const) {
      const value = text(e[key]);
      if (value !== undefined) entry[key] = value;
    }
    if (form) entry.form = form;
    out.push(entry);
  }
  return out;
}

/** The I-485's newest request, the one the road shows and edits; null when there's none. */
export function i485RfeOf(entries: unknown): StoredRfeEntry | null {
  const own = rfeEntriesOn(storedRfeEntries(entries), "I-485");
  return own.reduce<StoredRfeEntry | null>((newest, e) => (newest === null || e.receivedDate > newest.receivedDate ? e : newest), null);
}

/** The three questions, in the order they're asked: the day it came, the due date on the notice, the day answered. */
export type I485RfeQuestion = keyof I485RfeDraft;
export const I485_RFE_QUESTIONS: readonly I485RfeQuestion[] = ["receivedDate", "responseDueDate", "responseSubmittedDate"];

export interface I485RfeProblem {
  question: I485RfeQuestion;
  message: string;
}

/**
 * What's wrong with a draft, in plain words, each on the question it belongs to, in the order they're asked; none when
 * it can be saved. The central RFE rules (V-RFE-01 against the I-485's filing, V-RFE-02, V-RFE-03), both required days,
 * and no day after today for the request or the answer.
 */
export function i485RfeProblems(draft: I485RfeDraft, i485FilingDate: string | null, today: string): I485RfeProblem[] {
  const out: I485RfeProblem[] = [];
  if (!draft.receivedDate) out.push({ question: "receivedDate", message: "Add the day the request came." });
  else if (draft.receivedDate > today) out.push({ question: "receivedDate", message: "The day the request came can't be after today." });
  if (!draft.responseDueDate) out.push({ question: "responseDueDate", message: "Add the due date printed on the notice." });
  if (draft.responseSubmittedDate && draft.responseSubmittedDate > today) {
    out.push({ question: "responseSubmittedDate", message: "The day you answered can't be after today." });
  }
  const result = validateRFE({
    form: "I-485",
    i140_filing_date: null,
    i485_filing_date: i485FilingDate,
    rfe_received_date: draft.receivedDate || null,
    rfe_due_date: draft.responseDueDate || null,
    rfe_submitted_date: draft.responseSubmittedDate,
  });
  for (const { ruleId } of result.errors) {
    if (ruleId === "V-RFE-01") {
      const filed = longDate(i485FilingDate) ?? i485FilingDate;
      out.push({ question: "receivedDate", message: `Your I-485 was filed on ${filed}. A request for evidence comes after that day, so check the date on the notice.` });
    }
    if (ruleId === "V-RFE-02") out.push({ question: "responseDueDate", message: "The due date has to come after the day the request came." });
    if (ruleId === "V-RFE-03") out.push({ question: "responseSubmittedDate", message: "The day you answered can't be before the day the request came." });
  }
  return out.sort((a, b) => I485_RFE_QUESTIONS.indexOf(a.question) - I485_RFE_QUESTIONS.indexOf(b.question));
}

/**
 * The case's whole list with one I-485 request saved: the I-485 entry `id` changed in place, or, with no such entry, a
 * new one added naming the I-485, with a new id and the time now unless given. Every other entry is kept as it was.
 */
export function savingI485Rfe(
  entries: unknown,
  id: string | null,
  draft: I485RfeDraft,
  made: { newId: string; now: number } = { newId: newEntryId("rfe"), now: Date.now() },
): StoredRfeEntry[] {
  const list = storedRfeEntries(entries);
  const dates = (e: StoredRfeEntry): StoredRfeEntry => {
    const { responseSubmittedDate: _answered, ...rest } = e;
    return {
      ...rest,
      receivedDate: draft.receivedDate,
      responseDueDate: draft.responseDueDate,
      ...(draft.responseSubmittedDate ? { responseSubmittedDate: draft.responseSubmittedDate } : {}),
      form: "I-485",
    };
  };
  const mine = (e: StoredRfeEntry) => e.id === id && e.form === "I-485";
  if (list.some(mine)) return list.map((e) => (mine(e) ? dates(e) : e));
  return [...list, dates({ id: made.newId, receivedDate: "", responseDueDate: "", createdAt: made.now })];
}

/** The case's whole list without the I-485 request `id`; a request on any other form is never removed here. */
export function removingI485Rfe(entries: unknown, id: string): StoredRfeEntry[] {
  return storedRfeEntries(entries).filter((e) => !(e.id === id && e.form === "I-485"));
}
