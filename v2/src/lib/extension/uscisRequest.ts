/**
 * The body of POST /api/extension/uscis, read before anything else runs: a length cap, then JSON, then each field's
 * shape. Convex checks every field again (convex/lib/uscisAccountReads.ts); this only keeps a malformed or oversized
 * body from reaching it. The extension builds the same three shapes (extension/src/uscis/reading.ts).
 */

import { readAccountValue } from "@/lib/uscis/accountReader";
import { caseBody } from "@/lib/uscis/scrub";

/** A USCIS account's answers, scrubbed in the browser, run to tens of kilobytes; this is room and to spare. */
export const USCIS_BODY_MAX = 400_000;
/** The most answers one capture carries (the extension's MAX_ITEMS). */
const MAX_ITEMS = 8;
const MAX_READS = 20;
const MAX_UPDATES = 400;

export interface ReadBody {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
  /** When USCIS last touched the case (its updatedAtTimestamp): a silent update is this moving with nothing else. */
  stamp?: string | null;
}

/** One answer the person's USCIS page received, as the extension handed it on (already scrubbed there). */
export interface CaptureItem {
  url: string;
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

function readOf(r: unknown): ReadBody | null {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const o = r as Record<string, unknown>;
  if (typeof o.receipt !== "string" || o.receipt.length > 20 || !Array.isArray(o.updates) || o.updates.length > MAX_UPDATES) return null;
  const form = strOrNull(o.form, 12);
  const status = strOrNull(o.status, 160);
  const receivedOn = strOrNull(o.receivedOn, 10);
  if (form === undefined || status === undefined || receivedOn === undefined) return null;
  const updates: ReadBody["updates"] = [];
  for (const u of o.updates) {
    if (!u || typeof u !== "object") return null;
    const x = u as Record<string, unknown>;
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
      if (typeof o.url !== "string" || o.url.length > 2_000 || !o.url.startsWith("/") || o.url.startsWith("//")) return bad;
      items.push({ url: o.url, body: o.body });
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

/**
 * The cases in a capture, read here on the site: each answer is scrubbed again (src/lib/uscis/scrub.ts), so one that
 * slipped a detail past the browser still never reaches a save, then read with the paste reader's one parser. Reading
 * lives here, not in the extension, so a change in USCIS's layout is fixed on the site the same day.
 */
export function readsFromCapture(items: readonly CaptureItem[]): ReadBody[] {
  const byReceipt = new Map<string, ReadBody>();
  for (const item of items) {
    const body = caseBody(item.body);
    if (body === null) continue;
    for (const c of readAccountValue(body, { fullReceipts: true }).cases) {
      if (!c.receiptNumber || byReceipt.has(c.receiptNumber)) continue;
      byReceipt.set(c.receiptNumber, {
        receipt: c.receiptNumber,
        form: c.formLabel,
        status: c.status ?? null,
        receivedOn: c.receivedOn,
        updates: c.updates.slice(0, MAX_UPDATES).map((u) => ({ on: u.on, code: u.code })),
        stamp: caseStamp(body, c.receiptNumber),
      });
    }
  }
  return [...byReceipt.values()].slice(0, MAX_READS);
}
