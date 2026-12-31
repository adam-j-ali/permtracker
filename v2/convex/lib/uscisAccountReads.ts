/**
 * A person's own USCIS account, as it reaches their PERM Tracker account: the rules for what's accepted, how it
 * merges, and which of their saved cases it fills. Pure, so it's tested without Convex.
 *
 * WHAT ARRIVES. Only what the paste reader's one parser (`readAccountValue`, src/lib/uscis/accountReader.ts) keeps,
 * run in the person's browser: it never reads under a key that holds a person or their details, so what's left is
 * receipt numbers, forms, statuses, and each update's code and day. This module checks each field's shape again: a
 * day must be a real calendar day, a form one USCIS numbers that way (the N-400 too), and a status one of USCIS's own
 * (src/lib/uscis/statusGroups.ts), so a sentence that names a person is never stored even if a browser sent one.
 *
 * WHAT IT FILLS. Which saved case a receipt belongs to is convex/lib/uscisAccountPlace.ts's rule. Nothing is ever
 * overwritten, and the case's stage (`caseStatus`, `progressStatus`) is never touched: the person's own record stays
 * theirs. Each fill is remembered on the read, so "Delete what it saved" can take back exactly those.
 *
 * NEWEST FIRST. A read older than the newest USCIS timestamp already kept is a replay: the updates and notices it
 * carries join, and nothing else it says replaces what's newer (`staleRead`). The newest timestamp is the one kept, and
 * a silent update is told once per timestamp.
 *
 * BEHIND A SWITCH. Convex's `USCIS_ACCOUNT_READING` must be "on", and stays off until the owner approves the Privacy
 * Policy's line. Off, every write here refuses and nothing is kept.
 *
 * NOTICES AND THE OFFICE. Each case's notices (USCIS's title, the day, the form) and the office holding it are kept
 * only while `USCIS_ACCOUNT_NOTICES` is "on" too, which waits for their own Privacy Policy line; off, they're dropped
 * like the rest. The office of an I-485 fills the case's `i485FieldOffice` when that's empty and this reading never
 * filled it before (so a value the person typed, or cleared, stays theirs), and follows a move while the field still
 * holds what this reading put there (`officeFill`).
 *
 * USCIS'S OWN ESTIMATE AND AN OPEN REQUEST FOR EVIDENCE. The estimate is the days it gives and the step it says comes
 * next, kept once for each day it was read so a case shows which way it moved (`estimateNow`); it counts down one a day,
 * so two are compared by the day each came to, never by their counts. A request for evidence is whether one is open and
 * the date the account gives for the answer, as of the day it was read. Each door keeps them only while its own switch
 * is on (convex/uscisAccountReads.ts), once the Privacy Policy's line on it is live.
 */
import { uscisStatusTitle } from "../../src/lib/uscis/statusGroups";
import { officeByCode } from "../../src/lib/uscisOffices";
import { addDaysToISO } from "./dateValidation";
import { isCalendarDay } from "./perm/validators/dates";
import { daysBetween, easternDay } from "./time";

export function noticesEnabled(env: string | undefined): boolean {
  return env === "on";
}
/**
 * The consent's version: a new wording is a new version. This one's Privacy Policy line also names adding updates to a
 * timeline the person shares.
 */
export const USCIS_READING_CONSENT_VERSION = "2026-12-24";

/**
 * The versions whose yes still reads an account. An older one never named the shared timeline, so it goes on covering
 * what it did name; the timeline's own box is a yes of its own (convex/uscisAccountReads.ts `forTimeline`), and an
 * extension installed before the new wording can still be turned on.
 */
export const USCIS_READING_VERSIONS: readonly string[] = ["2026-11-29", USCIS_READING_CONSENT_VERSION];

/** The consent line, word for word as the extension shows it (.planning M-extension-reading-policy-draft.md). */
export const USCIS_READING_CONSENT_TEXT =
  "Read my USCIS account in this browser. USCIS's account terms say you won't use a third-party tool to reach your account, and USCIS can close an account that does. It's your choice.";

export function readingEnabled(env: string | undefined): boolean {
  return env === "on";
}

/** The most receipts one save carries, and the most updates, silent updates and notices one receipt keeps. */
export const MAX_READS = 20;
export const MAX_UPDATES = 200;
export const MAX_SILENT = 60;
/** The most updates a person types on one receipt. */
export const MAX_TYPED = 60;
export const MAX_NOTICES = 50;

const RECEIPT = /^[A-Z]{3}\d{10}$/;
/**
 * A form as USCIS numbers it: an I- form with at most one letter after it (the I-821D; Supplement J, the I-485J, is a
 * form of its own), or the N-400. Every form a road files is one.
 */
export const USCIS_FORM = /^(?:I-\d{3}[A-Z]?|N-\d{3})$/;
const CODE = /^[A-Z][A-Z0-9]{1,5}$/;
/**
 * A notice's title in USCIS's words: "Appointment Scheduled", "I-765 C09 Standalone Approval". Letters, digits and a
 * little punctuation, never a comma or an "@", never a run of four digits (a receipt, an A-Number, a letter's number).
 */
const TITLE = /^[A-Za-z0-9][A-Za-z0-9 .'()/&-]{1,118}[A-Za-z0-9.)]$/;

export function isNoticeTitle(t: string): boolean {
  return TITLE.test(t) && !/\d{4,}/.test(t);
}

/** A USCIS office's code, when the office list holds it (src/lib/uscisOffices.json); null otherwise. */
export function knownOffice(code: string | null | undefined): string | null {
  const c = typeof code === "string" ? code.trim().toUpperCase() : "";
  return c && officeByCode(c) ? c : null;
}

export interface Notice {
  on: string;
  title: string;
  form: string | null;
}

/** USCIS's own estimate for a case as one day's answer gave it: the days left to a decision and to the next step. */
export interface AccountEstimate {
  /** The day it was read: its counts are from there. */
  on: string;
  days: number | null;
  stepDays: number | null;
  /** The step it says comes next, in USCIS's words. */
  step: string | null;
}

/** Whether the account shows a request for evidence still open, and the date it gives for the answer. */
export interface AccountEvidence {
  open: boolean;
  dueOn: string | null;
}

/** The most days of estimates one receipt keeps, the newest. */
export const MAX_ESTIMATES = 40;
/** More days than USCIS could mean. */
const MAX_DAYS = 20_000;

/** A whole number of days USCIS could mean, or null. */
export const estimateDays = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 && v < MAX_DAYS ? Math.round(v) : null;

/** A step's name as USCIS writes one: a short phrase, no number, nothing that reads as a person's detail; else null. */
export function estimateStep(v: unknown): string | null {
  const t = typeof v === "string" ? v.trim() : "";
  return t.length >= 4 && t.length <= 80 && /^[A-Za-z][A-Za-z ()',/-]+$/.test(t) ? t : null;
}

/** One estimate as sent, checked: a real day and at least one count, or null. */
function cleanEstimate(raw: { on: string; days?: number | null; stepDays?: number | null; step?: string | null } | null | undefined): AccountEstimate | null {
  if (!raw || !isCalendarDay(raw.on)) return null;
  const e = { on: raw.on, days: estimateDays(raw.days), stepDays: estimateDays(raw.stepDays), step: estimateStep(raw.step) };
  return e.days === null && e.stepDays === null ? null : e;
}

/** The estimates kept with one more: one for each day it was read, a later save of the same day in its place, oldest first. */
export function mergeEstimates(kept: readonly AccountEstimate[], one: AccountEstimate | null): AccountEstimate[] {
  const by = new Map([...kept, ...(one ? [one] : [])].map((e) => [e.on, e] as const));
  return [...by.values()].sort((a, b) => a.on.localeCompare(b.on)).slice(-MAX_ESTIMATES);
}

export interface EstimateNow extends AccountEstimate {
  /** The day the count to a decision comes to. */
  decisionOn: string | null;
  /** Against the estimate before it: how many days later (or, below zero, earlier) that day is, and when that one was read. */
  moved: { days: number; since: string } | null;
}

/** The newest estimate, and how the day it comes to moved since the one before it. Null with none kept. */
export function estimateNow(kept: readonly AccountEstimate[]): EstimateNow | null {
  const sorted = [...kept].sort((a, b) => a.on.localeCompare(b.on));
  const last = sorted[sorted.length - 1];
  if (!last) return null;
  const comesTo = (e: AccountEstimate) => (e.days === null ? null : addDaysToISO(e.on, e.days));
  const decisionOn = comesTo(last);
  const before = decisionOn ? sorted.slice(0, -1).reverse().find((e) => e.days !== null) : undefined;
  return { ...last, decisionOn, moved: before && decisionOn ? { days: daysBetween(comesTo(before)!, decisionOn), since: before.on } : null };
}

export interface AccountRead {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
  /** When USCIS last touched the case (its updatedAtTimestamp), in USCIS's own shape; null when it didn't say. */
  stamp: string | null;
  notices: Notice[];
  office: string | null;
  estimate: AccountEstimate | null;
  /** Null when the answer says nothing about requests for evidence. */
  evidence: AccountEvidence | null;
}

/** A USCIS timestamp: the day, the time to the second, an optional fraction, Z. Checked apart, so no pattern nests. */
const STAMP_HEAD = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d/;
const STAMP_TAIL = /^(?:Z|\.\dZ|\.\d\dZ|\.\d\d\dZ)$/;
function cleanStamp(v: string | null | undefined): string | null {
  if (typeof v !== "string" || v.length > 30) return null;
  return STAMP_HEAD.test(v) && STAMP_TAIL.test(v.slice(19)) && isCalendarDay(v.slice(0, 10)) && Number.isFinite(Date.parse(v)) ? v : null;
}

/** One read as sent, checked field by field; null when it isn't one. */
export function cleanRead(raw: {
  receipt: string;
  form?: string | null;
  status?: string | null;
  receivedOn?: string | null;
  updates: { on: string; code?: string | null }[];
  stamp?: string | null;
  notices?: { on: string; title: string; form?: string | null }[];
  office?: string | null;
  estimate?: { on: string; days?: number | null; stepDays?: number | null; step?: string | null } | null;
  evidence?: { open: boolean; dueOn?: string | null } | null;
}): AccountRead | null {
  const receipt = raw.receipt.trim().toUpperCase();
  if (!RECEIPT.test(receipt)) return null;
  const formOf = (f: string | null | undefined) => (f && USCIS_FORM.test(f.trim().toUpperCase()) ? f.trim().toUpperCase() : null);
  const form = formOf(raw.form);
  const status = uscisStatusTitle(raw.status);
  const receivedOn = raw.receivedOn && isCalendarDay(raw.receivedOn) ? raw.receivedOn : null;
  const updates = raw.updates
    .slice(0, MAX_UPDATES * 2)
    .filter((u) => isCalendarDay(u.on))
    .map((u) => ({ on: u.on, code: u.code && CODE.test(u.code) ? u.code : null }));
  // A notice is kept whole or not at all: a real day and a title in plain words.
  const notices = (raw.notices ?? [])
    .slice(0, MAX_NOTICES * 2)
    .filter((n) => isCalendarDay(n.on) && isNoticeTitle(n.title.trim()))
    .map((n) => ({ on: n.on, title: n.title.trim(), form: formOf(n.form) }));
  return {
    receipt,
    form,
    status,
    receivedOn,
    updates: mergeUpdates([], updates),
    stamp: cleanStamp(raw.stamp),
    notices: mergeNotices([], notices),
    office: knownOffice(raw.office),
    estimate: cleanEstimate(raw.estimate),
    evidence: raw.evidence ? { open: raw.evidence.open, dueOn: raw.evidence.open && raw.evidence.dueOn && isCalendarDay(raw.evidence.dueOn) ? raw.evidence.dueOn : null } : null,
  };
}

/** An update as a person types it: a real day that has come, and a code in USCIS's shape or none. The words to say when it isn't. */
export function typedUpdate(raw: { on: string; code?: string | null }, today: string): { on: string; code: string | null } | { problem: string } {
  const code = raw.code?.trim().toUpperCase() || null;
  if (!isCalendarDay(raw.on)) return { problem: "Enter the day your account showed." };
  if (raw.on > today) return { problem: "That day hasn't come yet." };
  if (code && !CODE.test(code)) return { problem: "A code is 2 to 6 letters and digits, starting with a letter." };
  return { on: raw.on, code };
}

/** Two lists of notices as one: each day and title once, oldest first, the newest MAX_NOTICES kept. */
export function mergeNotices(a: readonly Notice[], b: readonly Notice[]): Notice[] {
  const seen = new Map<string, Notice>();
  for (const n of [...a, ...b]) {
    const key = `${n.on}|${n.title}`;
    seen.set(key, { on: n.on, title: n.title, form: n.form ?? seen.get(key)?.form ?? null });
  }
  return [...seen.values()].sort((x, y) => x.on.localeCompare(y.on) || x.title.localeCompare(y.title)).slice(-MAX_NOTICES);
}

/** The I-485 field office's case field. */
export const OFFICE_FIELD = "i485FieldOffice";

/**
 * What an I-485's office read from the account does to its case's field office: null to leave it, or the code to
 * write. It writes into an empty field this reading never filled, and follows a move while the field still holds the
 * office this reading put there. A value the person typed is never touched, and one they cleared stays cleared.
 */
export function officeFill(
  read: Pick<AccountRead, "form" | "office">,
  field: unknown,
  row: { office?: string; filled?: readonly string[] } | null,
): string | null {
  // Only an I-485's: Supplement J (the I-485J) is a form of its own.
  if (!read.office || read.form !== "I-485") return null;
  const have = typeof field === "string" ? field.trim() : "";
  const ours = row?.filled?.includes(OFFICE_FIELD) === true;
  if (have === "") return ours ? null : read.office;
  return ours && have === row?.office && have !== read.office ? read.office : null;
}

/**
 * The day USCIS last touched a case when that's newer than its newest update: one answer alone shows this much of a
 * silent update, with nothing to compare it with. Null with no update to be newer than.
 */
export function movedPastUpdates(movedOn: string | null | undefined, updates: readonly { on: string }[]): string | null {
  const newest = updates.reduce((last, u) => (u.on > last ? u.on : last), "");
  return movedOn && newest !== "" && movedOn > newest ? movedOn : null;
}

/** A day as a USCIS timestamp keeps it, for a paste, which keeps the day alone: noon in London is that day in every US zone. */
export const dayStamp = (on: string): string => `${on}T12:00:00.000Z`;

/** A first read's silent update: its timestamp, when its day is past every update the answer lists. */
export function silentOnFirstRead(prev: { stamp?: string } | null, read: Pick<AccountRead, "stamp" | "updates">): string | null {
  return !prev?.stamp && read.stamp && movedPastUpdates(easternDay(Date.parse(read.stamp)), read.updates) ? read.stamp : null;
}

/**
 * A silent update: USCIS touched the case (its timestamp moved to a later day) with no new event and no new status.
 * People watch for these by hand; USCIS doesn't say what changed. One a day, so the same day read again, by a paste that
 * keeps no time or by the extension, is never a second. Never on a first read (`silentOnFirstRead` keeps that one and
 * nobody is told of it as news), never when anything else moved, since that's an ordinary change. The new timestamp
 * when it is one, else null.
 */
export function silentUpdate(
  prev: { stamp?: string; status?: string; updates: readonly { on: string; code?: string | null }[]; } | null,
  read: AccountRead,
): string | null {
  if (!prev?.stamp || !read.stamp) return null;
  if (easternDay(Date.parse(read.stamp)) <= easternDay(Date.parse(prev.stamp))) return null;
  if (read.status && prev.status && read.status !== prev.status) return null;
  const seen = new Set(prev.updates.map((u) => `${u.on}|${u.code ?? ""}`));
  if (read.updates.some((u) => !seen.has(`${u.on}|${u.code ?? ""}`))) return null;
  return read.stamp;
}

/**
 * A read older than the newest USCIS timestamp already kept: a replay of an earlier answer (a tab left open, a page's
 * cache, a retried save). Its updates and notices still join; nothing else it says replaces what's newer.
 */
export function staleRead(prev: { stamp?: string } | null, read: Pick<AccountRead, "stamp">): boolean {
  return !!prev?.stamp && !!read.stamp && Date.parse(read.stamp) < Date.parse(prev.stamp);
}

/** The later of two USCIS timestamps, or the one there is; null when neither. */
export function newestStamp(a: string | null | undefined, b: string | null | undefined): string | null {
  if (!a || !b) return a || b || null;
  return Date.parse(b) > Date.parse(a) ? b : a;
}

/** A USCIS timestamp as people read it, in Eastern time: "Dec 8, 2026 at 3:12 PM ET". */
export function easternStamp(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", year: "numeric" });
  const time = d.toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });
  return `${day} at ${time} ET`;
}

/** Two lists of updates as one: each day and code once, oldest first, the newest MAX_UPDATES kept. */
export function mergeUpdates(
  a: readonly { on: string; code: string | null }[],
  b: readonly { on: string; code: string | null }[],
): { on: string; code: string | null }[] {
  const seen = new Map<string, { on: string; code: string | null }>();
  for (const u of [...a, ...b]) seen.set(`${u.on}|${u.code ?? ""}`, { on: u.on, code: u.code });
  return [...seen.values()].sort((x, y) => x.on.localeCompare(y.on) || (x.code ?? "").localeCompare(y.code ?? "")).slice(-MAX_UPDATES);
}

/** Every update a receipt's row holds: the ones the account showed, its silent days, and the ones typed in. */
export function updateDays(read: {
  updates: readonly { on: string; code?: string | null }[];
  silentAt?: readonly string[];
  typed?: readonly { on: string; code?: string | null }[];
}): { on: string; code: string | null }[] {
  const coded = (list: readonly { on: string; code?: string | null }[]) => list.map((u) => ({ on: u.on, code: u.code ?? null }));
  const silent = (read.silentAt ?? []).map((at) => ({ on: easternDay(Date.parse(at)), code: null }));
  return mergeUpdates(mergeUpdates(coded(read.updates), silent), coded(read.typed ?? []));
}

/** A receipt as a notification shows it: the letters and the last four digits. */
export function maskedReceipt(receipt: string): string {
  return `${receipt.slice(0, 3)}••••••${receipt.slice(-4)}`;
}
