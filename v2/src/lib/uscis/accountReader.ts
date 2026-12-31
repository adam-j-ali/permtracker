/**
 * Read what a person copies from their own USCIS online account, in their browser only: the case data their browser
 * received (JSON) or the updates as text. Nothing here sends, stores or logs anything; the page that uses it keeps it
 * that way, and a test holds it.
 *
 * USCIS publishes no format for this data, so the reader looks for its shape rather than for fixed names: an object
 * carrying a receipt number and a form is a case; a list of objects each carrying a code and a date is that case's
 * updates. A pasted text is read line by line: a line holding a date and a code it reads for (LISTED) is an update.
 *
 * A receipt number is never kept whole: the reader returns it masked, with the center its letters name.
 *
 * Nothing that names the person gets through (USCIS's account terms, plan M, Nov 29 2026). A whole response can carry
 * the applicant's name, the A-Number, the date of birth, the address and family members' records: the reader never
 * reads under a key that holds a person or their details (isPersonKey), never takes a birthday or an expiry as an
 * update's day, never reads a copied line that names one, and takes no day before the timeline's own floor. What the
 * timeline form gets (timelineFrom) is built only from checked days, the listed forms and centers, and code-shaped
 * codes, so a reading made any other way can't carry more.
 */
import {
  ACCOUNT_CODES,
  EARLIEST_DAY,
  EVENT_FORMS,
  I485_CENTERS,
  MAX_ACCOUNT_EVENTS,
  TYPED_CODE,
  type EventFormId,
  type TimelineInput,
} from "@/lib/communityTimeline";
import { accountCode, ACCOUNT_CODE_STEP, OBSERVED_CODES } from "@/lib/uscis/accountCodes";
import { MAX_SOURCE, splitAnswers, type SplitSource } from "@/lib/uscis/pastedAnswers";
import { RECEIPT_PREFIXES, decodeReceipt } from "@/lib/uscis/receipt";
import { isCalendarDay } from "@convex/lib/perm/validators/dates";
import { daysBetween } from "@convex/lib/time";
import { dayStamp, movedPastUpdates } from "@convex/lib/uscisAccountReads";
import type { StepKey } from "@convex/lib/uscisRoad";

export interface ReadUpdate {
  /** The Eastern day the update shows. */
  on: string;
  code: string | null;
  /** The moment, when the data gives a time with its zone. Only for a reader that asks (`times`): no save carries it. */
  at?: number;
}

export interface ReadCase {
  /** The receipt, masked: the three letters and the last four digits. Null when the data named none. */
  receipt: string | null;
  /** The form as the data names it ("I-485"), and the timeline form's id for it when it records that form. */
  formLabel: string | null;
  form: EventFormId | null;
  /** The service center the receipt's letters name, as one of the six centers' codes; null for IOE and the rest. */
  center: string | null;
  /** The day USCIS received it, when the data says. */
  receivedOn: string | null;
  updates: ReadUpdate[];
  /** The day USCIS last touched the case, when the data gives its timestamp. Past the newest update, it's a silent one. */
  movedOn?: string | null;
  /** The case's status in the account's own words ("Case Was Received"), when the data names one. */
  status?: string | null;
  /**
   * The whole receipt number, only for a reader that saves to the person's own account (`readAccountValue` with
   * `fullReceipts`, the Chrome extension); the paste reader never asks for it.
   */
  receiptNumber?: string | null;
}

export interface ReadOptions {
  fullReceipts?: boolean;
  /** Keep each update's moment, for the page to show the time beside the day. */
  times?: boolean;
}

export interface ReadResult {
  kind: "json" | "text" | "none";
  cases: ReadCase[];
}

const RECEIPT = /\b([A-Z]{3})(\d{10})\b/;
/** A form as an account writes it: "I-485", "I485", "I-485J", or the N-400. */
const FORM = /^([IN])-?(\d{3})([A-Z])?$/i;
const FORM_IN_TEXT = /\b([IN])-?(\d{3})([A-Z])?\b/i;
/**
 * The codes a copied line of text may hold: the form's list and every code seen in people's own updates. Never the
 * whole government list in free text, whose two-letter codes (IN, IS, IT, OF) are everyday words.
 */
const LISTED = new Set<string>([...ACCOUNT_CODES, ...OBSERVED_CODES]);
/** A clock time beside a line's date, and a receipt number as it's written or masked. */
const TIME_IN_TEXT = /\b\d{1,2}:\d{2}[:\d]{0,3} ?(?:[AP]M)?\b/gi;
const RECEIPT_IN_TEXT = /\b[A-Z]{3}[\dX*]{10}\b/gi;

/**
 * The code on a line that holds nothing else: a form, a day, maybe a time or a receipt, and one word in capitals. There
 * a two-letter code can't be an everyday word, so the whole government list counts ("I-765  DA  07/20/2026").
 */
function loneCode(line: string, day: string): string | null {
  const rest = line.replace(day, " ").replace(/\s+/g, " ").replace(RECEIPT_IN_TEXT, " ").replace(FORM_IN_TEXT, " ").replace(TIME_IN_TEXT, " ").replace(/[,;:|\t]+/g, " ").trim();
  return /^[A-Z][A-Z0-9]{1,5}$/.test(rest) && accountCode(rest) ? rest : null;
}

/** "I-485" (or "I485", "I-485J") to the timeline form's id, when it records that form. */
export function formIdOf(label: string | null): EventFormId | null {
  const m = label ? FORM.exec(label.trim()) : null;
  if (!m) return null;
  return savedForm(`${m[1]!.toLowerCase()}${m[2]}${(m[3] ?? "").toLowerCase()}`);
}

/** A form's id as the timeline records it, or null for a form it doesn't (EVENT_FORMS, the one list). */
function savedForm(id: string | null): EventFormId | null {
  return EVENT_FORMS.find((f) => f.id === id)?.id ?? null;
}

/** The six centers by the name their receipt letters carry (src/lib/uscis/receipt.ts), so neither list is copied. */
function centerOf(prefix: string | null): string | null {
  const name = prefix ? RECEIPT_PREFIXES[prefix]?.name : undefined;
  return (name && I485_CENTERS.find((c) => c.label === name)?.id) || null;
}

function mask(receipt: string): string {
  return `${receipt.slice(0, 3)}••••••${receipt.slice(-4)}`;
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
/**
 * A day written as an HTTP date at midnight GMT, the way USCIS's receipt details write one ("Wed, 15 Jan 2025 00:00:00
 * GMT"): the day itself, never a moment, so it's read in GMT. Moved into Eastern time it would be the day before.
 */
const HTTP_MIDNIGHT = /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} 00:00:00 GMT$/;

/**
 * A date or timestamp to the Eastern calendar day: "2026-06-01T03:10:00Z" was May 31 in Washington. A bare day stays
 * as written, and so does a day written as an HTTP date at midnight GMT (HTTP_MIDNIGHT). Null for anything that isn't
 * a date, and for a day before the timeline's floor (EARLIEST_DAY, 2005): no account update is that old, and a date of
 * birth usually is.
 */
export function easternDay(raw: unknown): string | null {
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const s = String(raw).trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s);
  let day: string | null = null;
  if (us) day = `${us[3]}-${us[1]!.padStart(2, "0")}-${us[2]!.padStart(2, "0")}`;
  else if (ISO_DAY.test(s)) day = s;
  else if (HTTP_MIDNIGHT.test(s)) {
    const t = Date.parse(s);
    day = Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
  } else {
    const t = typeof raw === "number" ? raw : Date.parse(s);
    if (Number.isFinite(t)) day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(t);
  }
  // A real calendar day: February 31 is no day, though Date.parse rolls it into March.
  return day !== null && isCalendarDay(day) && day >= EARLIEST_DAY ? day : null;
}

// eslint-disable-next-line security/detect-unsafe-regex -- fixed-width digits with bounded optional parts; linear
const ZONED_TIME = /\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?\s*(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i;
/** Midnight in the data's own zone is how a day with no time gets written. */
// eslint-disable-next-line security/detect-unsafe-regex -- fixed-width digits with bounded optional parts; linear
const MIDNIGHT = /[T ]00:00(?::00(?:\.0+)?)?\s*(?:Z|GMT|UTC|[+-]\d{2}:?\d{2})$/i;

/** The moment a stamp names: a time with its zone. Null for a bare day, a midnight, or a time with no zone. */
export function momentOf(raw: unknown): number | null {
  if (typeof raw !== "string") return null;
  const s = raw.trim();
  if (!ZONED_TIME.test(s) || MIDNIGHT.test(s)) return null;
  const t = Date.parse(s);
  return Number.isFinite(t) ? t : null;
}

const codeOf = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  const c = raw.trim().toUpperCase();
  return TYPED_CODE.test(c) ? c : null;
};

const isCodeKey = (k: string) => /^(event|action|history)?_?code$|eventcode|actioncode/i.test(k);
/** A day that belongs to a person or a document, never to an update: a birthday, a death, an expiry. */
const PERSON_DAY = /birth|dob|born|death|deceased|expir/i;
const isDateKey = (k: string) => /date|time|timestamp|created|updated/i.test(k) && !PERSON_DAY.test(k);
const isFormKey = (k: string) => /^form(type|number|name|_type|_number)?$/i.test(k);
const isReceivedKey = (k: string) => /submi|received|filed|receipt_?date|receiptdate/i.test(k) && !PERSON_DAY.test(k);

/**
 * The words of a key that holds a person or their details. A key is read as its words ("applicantName" is applicant
 * and name, "aNumber" is a and number), so "dataNumber" or "receiptNumber" never matches by accident.
 */
const PERSON_WORDS = new Set([
  "name", "names", "firstname", "lastname", "fullname", "birth", "birthdate", "dob", "born", "alien", "ssn", "passport",
  "i94", "address", "addresses", "addressee", "street", "city", "zip", "zipcode", "postal", "phone", "telephone",
  "mobile", "email", "applicant", "beneficiary", "petitioner", "attorney", "representative", "preparer", "interpreter",
  "spouse", "child", "children", "parent", "parents", "relative", "relatives", "member", "members", "dependent",
  "dependents", "person", "people", "profile", "contact", "contacts", "signature",
]);
const PERSON_PAIRS = [["a", "number"], ["account", "number"], ["account", "id"], ["social", "security"]] as const;

function keyWords(k: string): string[] {
  return k
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z])([A-Z][a-z])/g, "$1 $2")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Whether a key holds a person or their details. A form's own key never does. */
export function isPersonKey(k: string): boolean {
  if (isFormKey(k)) return false;
  const words = keyWords(k);
  if (words.some((w) => PERSON_WORDS.has(w))) return true;
  return PERSON_PAIRS.some(([a, b]) => words.some((w, i) => w === a && words[i + 1] === b));
}

/** An object's entries, with every key that holds a person or their details left out. */
const withoutPerson = (o: Record<string, unknown>): [string, unknown][] => Object.entries(o).filter(([k]) => !isPersonKey(k));
/** A case's own status key, read with "_" taken out: "status", "caseStatus", "status_text", "currentStatus". */
const STATUS_KEYS = new Set(["status", "casestatus", "statustext", "statusdesc", "statusdescription", "statustitle", "casestatustext", "casestatusdescription", "currentstatus"]);
const isStatusKey = (k: string) => STATUS_KEYS.has(k.toLowerCase().replace(/_/g, ""));
/**
 * A status in words ("Case Was Received"), for a reader that saves to the person's own account: never a bare code, a
 * sentence-long note, or a line that names a person's details (PERSON_LINE, below) or carries a long number.
 */
const statusOf = (raw: unknown): string | null => {
  if (typeof raw !== "string") return null;
  const t = raw.trim();
  return t.length >= 4 && t.length <= 120 && /\s/.test(t) && !PERSON_LINE.test(t) && !/\d{5,}/.test(t) ? t : null;
};

/** One update from an object, when it carries a code and a date. */
function updateOf(o: Record<string, unknown>, times = false): ReadUpdate | null {
  let code: string | null = null;
  let on: string | null = null;
  let at: number | null = null;
  for (const [k, v] of withoutPerson(o)) {
    if (code === null && isCodeKey(k)) code = codeOf(v);
    if (on === null && isDateKey(k)) {
      on = easternDay(v);
      if (on !== null && times) at = momentOf(v);
    }
  }
  return code !== null && on !== null ? { on, code, ...(at === null ? {} : { at }) } : null;
}

function readJson(value: unknown, opts: ReadOptions = {}): ReadCase[] {
  const cases: ReadCase[] = [];
  const walk = (node: unknown, inherited: ReadCase | null): void => {
    if (Array.isArray(node)) {
      for (const x of node) walk(x, inherited);
      return;
    }
    if (typeof node !== "object" || node === null) return;
    const o = node as Record<string, unknown>;
    const own = withoutPerson(o);
    let here = inherited;
    const update = updateOf(o, opts.times);
    const receiptRaw = own.map(([, v]) => v).find((v) => typeof v === "string" && RECEIPT.test(v.toUpperCase()));
    const formRaw = own.find(([k, v]) => isFormKey(k) && typeof v === "string" && FORM.test(v.trim()))?.[1] as string | undefined;
    // A case is an object naming a receipt or a form and carrying no code itself; an update may repeat its case's
    // receipt or form, and stays that case's update.
    if (!update && (receiptRaw !== undefined || formRaw !== undefined)) {
      const decoded = typeof receiptRaw === "string" ? decodeReceipt(RECEIPT.exec(receiptRaw.toUpperCase())![0]) : null;
      const receivedRaw = own.find(([k]) => isReceivedKey(k))?.[1];
      const formLabel = formRaw ? formRaw.trim().toUpperCase().replace(/^([IN])(\d)/, "$1-$2") : null;
      const statusRaw = own.find(([k]) => isStatusKey(k))?.[1];
      here = {
        receipt: decoded ? mask(decoded.receipt) : null,
        formLabel,
        form: formIdOf(formLabel),
        center: decoded ? centerOf(decoded.prefix) : null,
        receivedOn: easternDay(receivedRaw),
        updates: [],
        status: statusOf(statusRaw),
        ...(opts.fullReceipts ? { receiptNumber: decoded && !decoded.masked ? decoded.receipt : null } : {}),
      };
      cases.push(here);
    }
    if (update) {
      if (!here) {
        here = { receipt: null, formLabel: null, form: null, center: null, receivedOn: null, updates: [] };
        cases.push(here);
      }
      here.updates.push(update);
      return;
    }
    // Never under a key that holds a person: the applicant's details, a family member's record, an address.
    for (const [, v] of own) walk(v, here);
  };
  walk(value, null);
  return cases;
}

/** A day written in a line of text, either way round. A time after it is left out: a line gives its day as shown. */
const ISO_DAY_IN_TEXT = /\b\d{4}-\d{2}-\d{2}/;
const US_DAY_IN_TEXT = /\b\d{1,2}\/\d{1,2}\/\d{4}\b/;
/** A copied line that names a person's details: its date is theirs, never an update's. ("Name check" stays an update.) */
const PERSON_LINE = /\b(?:born|birth|birthday|dob|a-?number|alien|ssn|social security|passport|address|street|phone|e-?mail)\b|@/i;

function readText(text: string): ReadCase[] {
  const byForm = new Map<string, ReadCase>();
  for (const line of text.split(/\r?\n/)) {
    if (PERSON_LINE.test(line)) continue;
    const date = ISO_DAY_IN_TEXT.exec(line) ?? US_DAY_IN_TEXT.exec(line);
    if (!date) continue;
    const on = easternDay(date[0]);
    if (!on) continue;
    // In free text only a code the form lists counts: "EAD" or "USCIS" on the line isn't a code.
    const code = [...line.toUpperCase().matchAll(/\b[A-Z][A-Z0-9]{1,5}\b/g)].map((m) => m[0]).find((t) => LISTED.has(t)) ?? loneCode(line, date[0]);
    if (!code) continue;
    const formMatch = FORM_IN_TEXT.exec(line);
    const formLabel = formMatch ? `${formMatch[1]!.toUpperCase()}-${formMatch[2]}${(formMatch[3] ?? "").toUpperCase()}` : null;
    const key = formLabel ?? "";
    const c = byForm.get(key) ?? { receipt: null, formLabel, form: formIdOf(formLabel), center: null, receivedOn: null, updates: [] };
    c.updates.push({ on, code });
    byForm.set(key, c);
  }
  return [...byForm.values()];
}

function tidy(found: ReadCase[]): ReadCase[] {
  // One case per receipt: the same receipt read twice (a summary and its detail) is one case.
  const merged: ReadCase[] = [];
  for (const c of found) {
    const same = c.receipt ? merged.find((m) => m.receipt === c.receipt) : undefined;
    if (!same) {
      merged.push({ ...c, updates: [...c.updates] });
      continue;
    }
    same.updates.push(...c.updates);
    same.formLabel ??= c.formLabel;
    same.form ??= c.form;
    same.center ??= c.center;
    same.receivedOn ??= c.receivedOn;
    same.status ??= c.status;
    if (c.receiptNumber !== undefined) same.receiptNumber ??= c.receiptNumber;
  }
  return merged
    .map((c) => {
      const seen = new Map(c.updates.map((u) => [`${u.on}|${u.code ?? ""}`, u]));
      return { ...c, updates: [...seen.values()].sort((a, b) => a.on.localeCompare(b.on) || (a.at ?? 0) - (b.at ?? 0) || (a.code ?? "").localeCompare(b.code ?? "")) };
    })
    .filter((c) => c.updates.length > 0 || c.receipt !== null);
}

/** The most of a paste the reader reads. */
export const MAX_PASTE = MAX_SOURCE;

/**
 * Read what was found in a paste or its files (splitAnswers): every case any of its answers holds, one case a receipt.
 * A source with no case in its answers is read line by line. Never throws: a reading of nothing is `kind: "none"`.
 */
export function readSplit(sources: readonly SplitSource[], opts: ReadOptions = {}): ReadResult {
  let kind: ReadResult["kind"] = "none";
  const found: ReadCase[] = [];
  for (const s of sources) {
    const fromAnswers = readJson(s.answers.map((a) => a.value), opts);
    if (tidy(fromAnswers).length > 0) {
      found.push(...fromAnswers);
      kind = "json";
      continue;
    }
    const fromLines = readText(s.rest);
    if (fromLines.length > 0) {
      found.push(...fromLines);
      if (kind === "none") kind = "text";
    }
  }
  const cases = tidy(found);
  return cases.length > 0 ? { kind, cases } : { kind: "none", cases: [] };
}

/** Read a paste. Never throws: data it can't read comes back as `kind: "none"`. */
export function readAccount(text: string, opts: ReadOptions = {}): ReadResult {
  return readSplit([splitAnswers({ name: null, text: text.slice(0, MAX_PASTE) })], opts);
}

/**
 * Read case data that's already a value (the Chrome extension hands over what the account page received), by the
 * same rules as a pasted JSON. Never throws.
 */
export function readAccountValue(value: unknown, opts: ReadOptions = {}): ReadResult {
  try {
    const cases = tidy(readJson(value, opts));
    return cases.length > 0 ? { kind: "json", cases } : { kind: "none", cases: [] };
  } catch {
    return { kind: "none", cases: [] };
  }
}

const STEP_GROUP: Partial<Record<StepKey, string>> = { approved: "approved", card: "approved", evidence: "rfe" };

/** One line on a case's own timeline: the day USCIS received it, an update, or a touch with no code to show for it. */
export interface AccountStep {
  kind: "received" | "update" | "touch";
  on: string;
  code: string | null;
  /** The moment, when the account gives one. */
  at?: number;
  /** The status colour's group, from the step the code names. A code that names none waits. */
  group: string;
  /** Days since USCIS received it, or since its first update when the paste gives no received day. */
  afterDays: number | null;
}

/**
 * One case's updates by date, as the page draws them. `silentOn` is the day USCIS last touched it when that's newer than
 * its newest update. It stays in the browser like the rest of the reading, and never joins the sample's figures.
 */
export function accountSteps(c: ReadCase, silentOn: string | null = null, silentAt: number | null = null): AccountStep[] {
  const updates = [...c.updates].sort((a, b) => a.on.localeCompare(b.on));
  const start = c.receivedOn ?? updates[0]?.on ?? null;
  const step = (kind: AccountStep["kind"], on: string, code: string | null, group: string, at?: number | null): AccountStep => ({
    kind, on, code, ...(at ? { at } : {}), group, afterDays: start && on >= start ? daysBetween(start, on) : null,
  });
  return [
    ...(c.receivedOn ? [step("received", c.receivedOn, null, "waiting")] : []),
    ...updates.map((u) => step("update", u.on, u.code, STEP_GROUP[(u.code ? ACCOUNT_CODE_STEP[u.code] : undefined) ?? "other"] ?? "waiting", u.at)),
    ...(silentOn ? [step("touch", silentOn, null, "waiting", silentAt)] : []),
  ];
}

/** A day as the timeline takes it, or null: a real day, written YYYY-MM-DD, from the floor on. */
const savedDay = (on: string | null): string | null => (on !== null && ISO_DAY.test(on) && easternDay(on) === on ? on : null);

/**
 * What the timeline form takes from a reading, and so all a save can send: every update's day, its form when the
 * timeline records that form, and its code, a silent one included with no code, the newest MAX_ACCOUNT_EVENTS of them;
 * and the I-485's center and the day
 * USCIS received it. Never a receipt number, a name or anything else the paste held. Each piece is checked again here
 * (a real day from the floor on, a listed form and center, a code-shaped code), so a reading made any other way can't
 * carry more: an update with a day or a code that isn't one is left out whole.
 */
export function timelineFrom(cases: readonly ReadCase[]): TimelineInput {
  const events = cases
    .flatMap((c) => {
      const silent = movedPastUpdates(c.movedOn, c.updates);
      return [...c.updates, ...(silent ? [{ on: silent, code: null }] : [])].flatMap((u) => {
        const on = savedDay(u.on);
        if (on === null || (u.code !== null && !TYPED_CODE.test(u.code))) return [];
        return [{ on, form: savedForm(c.form), code: u.code }];
      });
    })
    .sort((a, b) => a.on.localeCompare(b.on))
    .slice(-MAX_ACCOUNT_EVENTS);
  const i485 = cases.find((c) => savedForm(c.form) === "i485");
  const center = I485_CENTERS.find((x) => x.id === i485?.center)?.id;
  const filedOn = i485 ? savedDay(i485.receivedOn) : null;
  return {
    route: "adjustment",
    ...(events.length > 0 ? { accountEvents: events } : {}),
    ...(center ? { i485Center: center } : {}),
    ...(filedOn ? { i485FiledOn: filedOn } : {}),
  };
}

/** One receipt's read, as the save to the person's own case takes it (convex/uscisAccountReads.ts readArg). */
export interface PastedRead {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
  /** The day USCIS last touched the case, as the save keeps one (convex/lib/uscisAccountReads.ts dayStamp): never the time. */
  stamp?: string;
  /** The USCIS office holding it, a code the office list holds, from a pasted receipt detail (src/lib/uscis/pastedOffice.ts). */
  office?: string | null;
  /** USCIS's own estimate, the notices it lists and an open request for evidence (src/lib/uscis/pastedDetails.ts). */
  estimate?: { on: string; days: number | null; stepDays: number | null; step: string | null };
  notices?: { on: string; title: string }[];
  evidence?: { open: boolean; dueOn: string | null };
}

/** The most updates one receipt carries into a save: what a USCIS account sends (convex's own limit is 400). */
const MAX_PASTED_UPDATES = 400;

/**
 * What a pasted account history saves to the person's own case: each case whose whole receipt number the paste names
 * (its JSON; a copied line of text never names one whole), with its form, status, received day and updates. Only the
 * account reader's Save to my case asks for this; the reading shown on the page keeps the receipt masked.
 */
export function pastedReads(text: string): PastedRead[] {
  return savedReads(readAccount(text, { fullReceipts: true }).cases);
}

/** The cases a save can carry, from a reading made with `fullReceipts`. */
export function savedReads(cases: readonly ReadCase[]): PastedRead[] {
  return cases.flatMap((c) =>
    c.receiptNumber
      ? [{
          receipt: c.receiptNumber,
          form: c.formLabel,
          status: c.status ?? null,
          receivedOn: c.receivedOn,
          updates: c.updates.slice(0, MAX_PASTED_UPDATES).map((u) => ({ on: u.on, code: u.code })),
          ...(c.movedOn ? { stamp: dayStamp(c.movedOn) } : {}),
        }]
      : [],
  );
}
