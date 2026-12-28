/**
 * A listed timeline's row (BoardRow, what the public list on green card timelines shows) read the same way by the
 * list and by the master search: its steps, the one month it gives, and the search's flat columns. Nothing here reads a
 * timeline: the search holds what the list's own rows say, days from the first step with one month, and nothing more.
 */
import { officeByCode } from "../../src/lib/uscisOffices";
import { DATE_FIELDS, DETAIL_DATES, type BoardRow } from "./communityTimeline";
import { postNameFromSlug } from "./consularReport";

/** Every step a row can name, in the order they happen, with its short name. */
export const BOARD_STOPS = [
  { id: "permFiledOn", short: "PERM filed" },
  { id: "permCertifiedOn", short: "PERM certified" },
  ...DATE_FIELDS.map((f) => ({ id: f.id as string, short: f.short as string })),
  ...DETAIL_DATES.map((f) => ({ id: f.id as string, short: f.short as string })),
  { id: "i140DeniedOn", short: "I-140 denied" },
  { id: "i485DeniedOn", short: "I-485 denied" },
  { id: "i130InterviewOn", short: "I-130 interview" },
  { id: "interviewScheduledOn", short: "Interview scheduled" },
  // A case finishing abroad: the National Visa Center's steps, then what comes after the interview (the visa's own mark is the green card's).
  { id: "nvcReceivedOn", short: "NVC case created" },
  { id: "nvcWelcomeLetterOn", short: "Welcome letter" },
  { id: "nvcFeesPaidOn", short: "NVC fees paid" },
  { id: "ds260SubmittedOn", short: "DS-260 submitted" },
  { id: "nvcDocumentarilyCompleteOn", short: "Documentarily complete" },
  { id: "consularAdminProcessingOn", short: "On hold under 221(g)" },
  { id: "consularDocumentsSentOn", short: "Documents sent" },
  { id: "passportReturnedOn", short: "Passport back" },
  { id: "usEntryOn", short: "Entered the US" },
];

export const stopName = (id: string, route: string | null = null): string =>
  id === "greenCardOn" && route === "consular" ? "Visa issued" : (BOARD_STOPS.find((s) => s.id === id)?.short ?? id);

/** The first step a row's days count from. A backend older than Dec 26 2026 names only the PERM filing. */
export const rowStart = (r: BoardRow) => r.start ?? (r.filedMonth ? { id: "permFiledOn" as const, month: r.filedMonth } : null);

/** A row's dated steps in the order they happened, each with its days from the row's first one. */
export function rowMarks(r: BoardRow): { id: string; day: number }[] {
  const start = rowStart(r);
  if (!start) return [];
  const dated = r.stops.flatMap((s) => {
    const day = s.fromStart === undefined ? s.day : s.fromStart;
    return day !== null && day >= 0 ? [{ id: s.id as string, day }] : [];
  });
  // The PERM filing is a row's start and never one of its stops.
  return [...(start.id === "permFiledOn" ? [{ id: "permFiledOn", day: 0 }] : []), ...dated].sort((a, b) => a.day - b.day);
}

/** The row's one month: the I-485's where it has one that shows, else its start's (communityTimeline.ts settled). */
export const rowMonth = (r: BoardRow) => {
  const start = rowStart(r);
  if (start?.month) return { id: start.id as string, month: start.month };
  const stands = start ? r.stops.find((s) => s.month && (s.fromStart ?? null) !== null) : undefined;
  return stands ? { id: stands.id as string, month: stands.month! } : null;
};

/** The column holding a step's days from the row's first one. */
export const dayColumn = (stop: string) => `days_${stop}`;

/** The forms a row's RFEs are on, each with its own columns (the first RFE on that form). */
export const RFE_COLUMN_FORMS = ["i140", "i485"] as const;

const rfeColumn = (form: string, part: "notice" | "day" | "answered_day" | "outcome") => `${form}_rfe_${part}`;

const NUMBER_COLUMNS = [
  "premium", "contacts", "h4_extension_days", "h4_work_permit_days", "rfes", "updates", "update_last_day",
  ...RFE_COLUMN_FORMS.flatMap((f) => [rfeColumn(f, "day"), rfeColumn(f, "answered_day")]),
  ...BOARD_STOPS.filter((s) => s.id !== "permFiledOn").map((s) => dayColumn(s.id)),
];
const TEXT_COLUMNS = [
  "category", "country", "route", "applicant", "interview", "covered", "start_step", "month_step", "month",
  "contact_kinds", "office", "center", "consulate", "update_codes",
  ...RFE_COLUMN_FORMS.flatMap((f) => [rfeColumn(f, "notice"), rfeColumn(f, "outcome")]),
];

/** The search table's columns as the server creates them; `row_no` is its row's place in the list. */
export const LISTED_COLUMNS: readonly (readonly [string, "TEXT" | "INTEGER"])[] = [
  ["row_no", "INTEGER"],
  ...TEXT_COLUMNS.map((c) => [c, "TEXT"] as const),
  ...NUMBER_COLUMNS.map((c) => [c, "INTEGER"] as const),
];

/**
 * The list's rows as the search stores them. Each value is one the list says on the row: a dependent and a waived
 * interview are the only ones it names, a premium I-140 only when there was one. An empty column is left out.
 */
export function listedSearchRows(rows: readonly BoardRow[]): Record<string, string | number>[] {
  return rows.map((r, i) => {
    const start = rowStart(r);
    const at = rowMonth(r);
    const values: Record<string, string | number | null | undefined> = {
      row_no: i + 1,
      category: r.category,
      country: r.country,
      route: r.route,
      applicant: r.applicant === "dependent" ? r.applicant : null,
      interview: r.interview === "waived" ? r.interview : null,
      covered: r.covered,
      premium: r.premium ? 1 : null,
      start_step: start?.id,
      month_step: at?.id,
      month: at?.month,
      contacts: r.contacts?.count,
      contact_kinds: r.contacts?.kinds.join(" "),
      h4_extension_days: r.h4?.extensionDays,
      h4_work_permit_days: r.h4?.workPermitDays,
      office: r.office ? officeByCode(r.office)?.name : null,
      center: r.center ? officeByCode(r.center)?.name : null,
      consulate: r.consulate ? postNameFromSlug(r.consulate) : null,
      rfes: r.rfes.length || null,
      updates: r.updates?.count || null,
      update_codes: r.updates?.codes.join(" "),
      update_last_day: r.updates?.lastDay,
    };
    for (const form of RFE_COLUMN_FORMS) {
      const e = r.rfes.find((x) => x.form === form);
      if (!e) continue;
      values[rfeColumn(form, "notice")] = e.notice ?? "rfe";
      values[rfeColumn(form, "day")] = e.issuedDay;
      values[rfeColumn(form, "answered_day")] = e.answeredDay;
      values[rfeColumn(form, "outcome")] = e.outcome;
    }
    for (const m of rowMarks(r)) if (m.id !== start?.id) values[dayColumn(m.id)] = m.day;
    return Object.fromEntries(Object.entries(values).filter((v): v is [string, string | number] => v[1] !== null && v[1] !== undefined && v[1] !== ""));
  });
}
