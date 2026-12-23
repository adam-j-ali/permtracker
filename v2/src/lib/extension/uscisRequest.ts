/**
 * The body of POST /api/extension/uscis, read before anything else runs: a length cap, then JSON, then each field's
 * shape. A field outside the allowlist the browser scrubs with (src/lib/uscis/scrub.ts) refuses the whole request, so
 * nothing the extension had no right to send is read, saved or logged. Convex checks every field again
 * (convex/lib/uscisAccountReads.ts). The extension builds the same shapes (extension/src/uscis/reading.ts).
 */

import type { AccountNotice } from "@/lib/uscis/accountNotices";
import { easternDay, readAccountValue } from "@/lib/uscis/accountReader";
import { caseBody, onlyAllowed } from "@/lib/uscis/scrub";
import { officeCode } from "@/lib/uscisOffices";
import { MAX_READS, USCIS_FORM, estimateDays, estimateStep, isNoticeTitle, type AccountEstimate } from "@convex/lib/uscisAccountReads";

export { officeCode };

/** A USCIS account's answers, scrubbed in the browser, run to tens of kilobytes; this is room and to spare. */
export const USCIS_BODY_MAX = 400_000;
/** The most answers one capture carries (the extension's MAX_ITEMS). */
const MAX_ITEMS = 8;
const MAX_UPDATES = 400;
/** The most notices one receipt carries in a save (Convex keeps its own, smaller, cap). */
const MAX_NOTICES = 100;

export interface ReadBody {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
  /** When USCIS last touched the case (its updatedAtTimestamp): a silent update is this moving with nothing else. */
  stamp?: string | null;
  /** Each notice USCIS generated for it: title, Eastern day, form (`noticesIn`). */
  notices?: AccountNotice[];
  /** The USCIS office holding it, as a code from the office list. */
  office?: string | null;
  /** USCIS's own estimate for it, counted from the day it was read. */
  estimate?: AccountEstimate;
}

/**
 * One answer the person's USCIS page received, as the extension handed it on (already scrubbed there): its body alone.
 * The address it came from, and that address's query, stay in the browser; one an older extension still sends is read
 * past and never kept.
 */
export interface CaptureItem {
  body: unknown;
}

export type UscisRequest =
  | { do: "consent"; version: string }
  | { do: "save"; reads: ReadBody[] }
  | { do: "capture"; items: CaptureItem[] }
  | { do: "off"; deleteSaved: boolean }
  | { do: "session"; background: boolean; signedIn: boolean | null };

export type Parsed = { ok: true; value: UscisRequest } | { ok: false; message: string };

const strOrNull = (v: unknown, max: number): string | null | undefined =>
  v === null || v === undefined ? null : typeof v === "string" && v.length <= max ? v : undefined;

/** Whether an object holds only these fields. */
const holdsOnly = (o: Record<string, unknown>, fields: readonly string[]): boolean => Object.keys(o).every((k) => fields.includes(k));

/** The refusal's words name no field and no value: what arrived may be a person's detail. */
const NOT_ALLOWED = "That held something the extension isn't allowed to send, so nothing was saved. Update the extension and try again.";

function readOf(r: unknown): ReadBody | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const o = r as Record<string, unknown>;
  if (!holdsOnly(o, ["receipt", "form", "status", "receivedOn", "updates"])) return null;
  if (typeof o.receipt !== "string" || o.receipt.length > 20 || !Array.isArray(o.updates) || o.updates.length > MAX_UPDATES) return null;
  const form = strOrNull(o.form, 12);
  const status = strOrNull(o.status, 160);
  const receivedOn = strOrNull(o.receivedOn, 10);
  if (form === undefined || status === undefined || receivedOn === undefined) return null;
  const updates: ReadBody["updates"] = [];
  for (const u of o.updates) {
    if (!u || typeof u !== "object") return null;
    const x = u as Record<string, unknown>;
    if (!holdsOnly(x, ["on", "code"])) return null;
    const code = strOrNull(x.code, 6);
    if (typeof x.on !== "string" || x.on.length > 10 || code === undefined) return null;
    updates.push({ on: x.on, code });
  }
  return { receipt: o.receipt, form, status, receivedOn, updates };
}

export function parseUscisRequest(text: string): Parsed {
  const bad = { ok: false as const, message: "Send one JSON object." };
  if (text.length === 0 || text.length > USCIS_BODY_MAX) return bad;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return bad;
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return bad;
  const b = body as Record<string, unknown>;
  if (b.do === "consent") {
    return typeof b.version === "string" && b.version.length <= 20 ? { ok: true, value: { do: "consent", version: b.version } } : bad;
  }
  if (b.do === "session") {
    const signedIn = b.signedIn === null || typeof b.signedIn === "boolean" ? (b.signedIn as boolean | null) : undefined;
    return typeof b.background === "boolean" && signedIn !== undefined
      ? { ok: true, value: { do: "session", background: b.background, signedIn } }
      : bad;
  }
  if (b.do === "off") {
    return typeof b.deleteSaved === "boolean" ? { ok: true, value: { do: "off", deleteSaved: b.deleteSaved } } : bad;
  }
  if (b.do === "save") {
    if (!Array.isArray(b.reads) || b.reads.length > MAX_READS) return { ok: false, message: `Send up to ${MAX_READS} receipts.` };
    const reads = b.reads.map(readOf);
    if (reads.some((r) => r === null)) return { ok: false, message: "A receipt in that isn't in the shape the extension sends." };
    return { ok: true, value: { do: "save", reads: reads as ReadBody[] } };
  }
  if (b.do === "capture") {
    if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > MAX_ITEMS) return { ok: false, message: `Send 1 to ${MAX_ITEMS} answers.` };
    const items: CaptureItem[] = [];
    for (const x of b.items) {
      if (!x || typeof x !== "object" || Array.isArray(x)) return bad;
      const o = x as Record<string, unknown>;
      // An older extension's address must still be one on the account's own site; it goes no further than this check.
      if (o.url !== undefined && (typeof o.url !== "string" || o.url.length > 2_000 || !o.url.startsWith("/") || o.url.startsWith("//"))) return bad;
      if (!holdsOnly(o, ["url", "body"]) || !onlyAllowed(o.body)) return { ok: false, message: NOT_ALLOWED };
      items.push({ body: o.body });
    }
    return { ok: true, value: { do: "capture", items } };
  }
  return { ok: false, message: 'Say what to do: "consent", "save", "capture", "session" or "off".' };
}

/**
 * A case's own "last touched" timestamp in a scrubbed answer: the object that holds the receipt and the case itself
 * (its form or its events), never one of its events, which carry the same field names. The newest when several.
 */
export function caseStamp(body: unknown, receipt: string): string | null {
  let best: string | null = null;
  const visit = (v: unknown, depth: number) => {
    if (depth > 12 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 200)) visit(x, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const isCase = o.receiptNumber === receipt && ("formType" in o || Array.isArray(o.events));
    const t = isCase ? (typeof o.updatedAtTimestamp === "string" ? o.updatedAtTimestamp : null) : null;
    if (t && (!best || Date.parse(t) > Date.parse(best))) best = t;
    for (const x of Object.values(o)) visit(x, depth + 1);
  };
  visit(body, 0);
  return best;
}

const RECEIPT = /^[A-Z]{3}\d{10}$/;
/** The lists a case's notices sit in (src/lib/uscis/scrub.ts keeps a notice's words only inside them). */
const NOTICE_LISTS = new Set(["notices", "documents"]);

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

function receiptOf(o: Record<string, unknown>): string | null {
  const r = str(o.receiptNumber) ?? str(o.receipt_number);
  return r && RECEIPT.test(r) ? r : null;
}

/** Walk a scrubbed answer, each object with the nearest receipt above it (its own first) and whether it's in a notice list. */
function walkCases(value: unknown, visit: (o: Record<string, unknown>, receipt: string | null, inNotices: boolean) => void): void {
  const go = (v: unknown, receipt: string | null, inNotices: boolean, depth: number): void => {
    if (depth > 12 || !v || typeof v !== "object") return;
    if (Array.isArray(v)) {
      for (const x of v.slice(0, 200)) go(x, receipt, inNotices, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const here = receiptOf(o) ?? receipt;
    visit(o, here, inNotices);
    for (const [k, x] of Object.entries(o)) go(x, here, inNotices || NOTICE_LISTS.has(k), depth + 1);
  };
  go(value, null, false, 0);
}

/**
 * One notice: an entry of a case's `notices` or `documents` list with a title (`actionType`, or a document's `type`)
 * and a day (`generationDate`, or a document's `createDate`). A document whose source isn't USCIS (the person's own
 * upload, "Applicant Provided") is no notice. Only the title, the Eastern day and the form are taken.
 */
function noticeOf(o: Record<string, unknown>): AccountNotice | null {
  const source = str(o.sourceType);
  if (source !== null && !/uscis/i.test(source)) return null;
  const title = str(o.actionType) ?? str(o.type);
  const raw = str(o.generationDate) ?? str(o.createDate);
  const on = raw ? easternDay(raw) : null;
  if (!title || !on || !isNoticeTitle(title)) return null;
  const own = (str(o.formType) ?? str(o.form))?.toUpperCase() ?? null;
  // Its own form, else the form its title starts with ("I-765 C09 Standalone Approval").
  const first = title.split(" ", 1)[0]!.toUpperCase();
  const form = own && USCIS_FORM.test(own) ? own : USCIS_FORM.test(first) ? first : null;
  return { on, title, form };
}

/** Every notice in a scrubbed answer, with the receipt it belongs to; each receipt's day and title once. */
export function noticesIn(body: unknown): { receipt: string; notice: AccountNotice }[] {
  const out = new Map<string, { receipt: string; notice: AccountNotice }>();
  walkCases(body, (o, receipt, inNotices) => {
    if (!inNotices || !receipt) return;
    const n = noticeOf(o);
    if (n) out.set(`${receipt}|${n.on}|${n.title}`, { receipt, notice: n });
  });
  return [...out.values()];
}

/** Every letter in a scrubbed documents list that names no receipt anywhere: shown to the person, never saved. */
export function noticesInDocuments(body: unknown): AccountNotice[] {
  const out = new Map<string, AccountNotice>();
  walkCases(body, (o, receipt, inNotices) => {
    const n = inNotices && !receipt ? noticeOf(o) : null;
    if (n) out.set(`${n.on}|${n.title}`, n);
  });
  return [...out.values()];
}

/** The day of the appointment each notice in a scrubbed answer sets, with the notice's own day and title. */
export function appointmentsIn(body: unknown): { receipt: string; title: string; noticeOn: string; on: string }[] {
  const out: { receipt: string; title: string; noticeOn: string; on: string }[] = [];
  walkCases(body, (o, receipt, inNotices) => {
    const n = inNotices && receipt ? noticeOf(o) : null;
    const at = str(o.appointmentDateTime);
    const on = at ? easternDay(at) : null;
    if (n && on) out.push({ receipt: receipt!, title: n.title, noticeOn: n.on, on });
  });
  return out;
}

/**
 * Each request for evidence a scrubbed case answer lists (`evidenceRequests`): the day the account gives for the
 * answer, and whether one was received. A paste saved to a case keeps only whether one is open and its date (src/lib/uscis/pastedDetails.ts); the date on the letter is the one that counts.
 */
export function evidenceIn(body: unknown): { receipt: string | null; dueOn: string | null; answered: boolean }[] {
  const out: { receipt: string | null; dueOn: string | null; answered: boolean }[] = [];
  walkCases(body, (o, receipt) => {
    if (!Array.isArray(o.evidenceRequests)) return;
    for (const r of o.evidenceRequests.slice(0, 20)) {
      if (!r || typeof r !== "object") continue;
      const e = r as Record<string, unknown>;
      const due = str(e.expirationDate);
      const answered = e.isRespondedTo === true || (typeof e.responseCount === "number" && e.responseCount > 0);
      const dueOn = due ? easternDay(due) : null;
      if (dueOn || answered) out.push({ receipt, dueOn, answered });
    }
  });
  return out;
}

/**
 * The office a scrubbed answer says holds each receipt: a receipt detail's `location` ("receipt"), or a case status's
 * `jurisdiction`, else its description ("status"). Only an office the list holds.
 */
export function officesIn(body: unknown): { receipt: string; office: string; from: "receipt" | "status" }[] {
  const out: { receipt: string; office: string; from: "receipt" | "status" }[] = [];
  walkCases(body, (o, receipt) => {
    if (!receipt) return;
    const fromReceipt = officeCode(o.location);
    if (fromReceipt) out.push({ receipt, office: fromReceipt, from: "receipt" });
    const fromStatus = officeCode(o.jurisdiction) ?? officeCode(o.jurisdictionDescription);
    if (fromStatus) out.push({ receipt, office: fromStatus, from: "status" });
  });
  return out;
}

/** The part of an answer that holds USCIS's own estimate, or null. */
export function estimateIn(value: unknown, depth = 0): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value) || depth > 4) return null;
  const o = value as Record<string, unknown>;
  if (typeof o.overall_days_remaining === "number" || typeof o.milestone_days_remaining === "number") return o;
  for (const v of Object.values(o)) {
    const found = estimateIn(v, depth + 1);
    if (found) return found;
  }
  return null;
}

/** The estimate in an answer the extension wrapped with its receipt (accountAddresses.ts `withReceipt`), or null. */
function wrappedEstimate(body: unknown): { receipt: string; estimate: Omit<AccountEstimate, "on"> } | null {
  const o = body as { receiptNumber?: unknown; processingTimes?: unknown };
  const e = typeof o.receiptNumber === "string" ? estimateIn(o.processingTimes) : null;
  return e ? { receipt: o.receiptNumber as string, estimate: { days: estimateDays(e.overall_days_remaining), stepDays: estimateDays(e.milestone_days_remaining), step: estimateStep(e.display_text) } } : null;
}

/**
 * The cases in a capture, read here on the site: each answer is scrubbed again (src/lib/uscis/scrub.ts), so one that
 * slipped a detail past the browser still never reaches a save, then read with the paste reader's one parser. Reading
 * lives here, not in the extension, so a change in USCIS's layout is fixed on the site the same day.
 *
 * One receipt read in several answers (a list row and its detail) is one read, merged by USCIS's own timestamp
 * (`mergeRead`). Then each case's notices and the office holding it (`noticesIn`, `officesIn`) join its receipt's
 * read, whichever answer carried them: the office a receipt detail names before the one a case status names. USCIS's
 * estimate, asked with the receipt in its address, joins the same way, counted from the day it was read.
 */
export function readsFromCapture(items: readonly CaptureItem[], today: string = easternDay(new Date().toISOString())!): ReadBody[] {
  const byReceipt = new Map<string, ReadBody>();
  const bodies = items.map((i) => caseBody(i.body));
  for (const body of bodies) {
    if (body === null || wrappedEstimate(body)) continue;
    for (const c of readAccountValue(body, { fullReceipts: true }).cases) {
      if (!c.receiptNumber) continue;
      const read: ReadBody = {
        receipt: c.receiptNumber,
        form: c.formLabel,
        status: c.status ?? null,
        receivedOn: c.receivedOn,
        updates: c.updates.slice(0, MAX_UPDATES).map((u) => ({ on: u.on, code: u.code })),
        stamp: caseStamp(body, c.receiptNumber),
      };
      const seen = byReceipt.get(c.receiptNumber);
      byReceipt.set(c.receiptNumber, seen ? mergeRead(seen, read) : read);
    }
  }
  const officeFrom = new Map<string, "receipt" | "status">();
  for (const body of bodies) {
    if (body === null) continue;
    for (const { receipt, notice } of noticesIn(body)) {
      const read = byReceipt.get(receipt);
      if (!read) continue;
      const list = (read.notices ??= []);
      if (list.length < MAX_NOTICES && !list.some((n) => n.on === notice.on && n.title === notice.title)) list.push(notice);
    }
    for (const { receipt, office, from } of officesIn(body)) {
      const read = byReceipt.get(receipt);
      // What a receipt detail names wins over a case status's jurisdiction.
      if (!read || (read.office && (officeFrom.get(receipt) === "receipt" || from === "status"))) continue;
      read.office = office;
      officeFrom.set(receipt, from);
    }
    const its = wrappedEstimate(body);
    if (!its) continue;
    // A refresh can send the estimate in a later turn than its case: it still saves, on its receipt alone.
    const read = byReceipt.get(its.receipt) ?? { receipt: its.receipt, form: null, status: null, receivedOn: null, updates: [] };
    byReceipt.set(its.receipt, { ...read, estimate: { on: today, ...its.estimate } });
  }
  return [...byReceipt.values()];
}

/** A read's USCIS timestamp in ms; -1 when it has none, older than any real one. */
const stampMs = (r: ReadBody): number => {
  const t = r.stamp ? Date.parse(r.stamp) : Number.NaN;
  return Number.isFinite(t) ? t : -1;
};

/**
 * Two reads of one receipt as one. The answer USCIS stamped later says what the case is now (its form, status and
 * received day, each where it says one; an answer with no timestamp counts as the older); every update either carries
 * is kept, each day and code once, oldest first.
 */
export function mergeRead(a: ReadBody, b: ReadBody): ReadBody {
  const [newer, older] = stampMs(b) > stampMs(a) ? [b, a] : [a, b];
  const updates = new Map([...a.updates, ...b.updates].map((u) => [`${u.on}|${u.code ?? ""}`, u]));
  return {
    receipt: a.receipt,
    form: newer.form ?? older.form,
    status: newer.status ?? older.status,
    receivedOn: newer.receivedOn ?? older.receivedOn,
    updates: [...updates.values()].sort((x, y) => x.on.localeCompare(y.on) || (x.code ?? "").localeCompare(y.code ?? "")).slice(-MAX_UPDATES),
    stamp: newer.stamp ?? older.stamp ?? null,
  };
}

/**
 * One save's reads (Convex takes MAX_READS at most), the cases USCIS touched most recently first, and how many were left
 * out, so the answer can say so instead of dropping them unsaid.
 */
export function capReads(reads: readonly ReadBody[]): { reads: ReadBody[]; left: number } {
  const newestFirst = [...reads].sort((x, y) => stampMs(y) - stampMs(x));
  return { reads: newestFirst.slice(0, MAX_READS), left: Math.max(0, reads.length - MAX_READS) };
}

/** What a save adds when its capture held more receipts than one save carries; empty when it held none over. */
export function leftOverLine(left: number): string {
  if (left <= 0) return "";
  return ` One save carries ${MAX_READS} receipts at most, so the ${MAX_READS} USCIS updated most recently were saved and ${left === 1 ? "1 more wasn't" : `${left} more weren't`}.`;
}
