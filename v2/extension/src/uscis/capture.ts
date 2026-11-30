/**
 * What a USCIS account page received, made safe to keep: read by the paste reader's one parser (`readAccountValue`,
 * src/lib/uscis/accountReader.ts), which never reads under a key that holds a person or their details, and reduced to
 * receipts, forms, statuses and update codes with their days. Pure, so it's tested without a page.
 *
 * Runs in the page (uscis-main.ts), so only these reads are ever handed on; the service worker checks each field's
 * shape again (`cleanReads`), and Convex once more.
 */
import { readAccountValue } from "../../../src/lib/uscis/accountReader";

export interface ReadBody {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
}

/** The most receipts one capture carries; an account holds a handful. */
export const MAX_CAPTURED = 20;

/** The reads in one JSON value, or an empty list when it holds no case. */
export function readsFrom(json: unknown): ReadBody[] {
  const found = readAccountValue(json, { fullReceipts: true });
  const reads: ReadBody[] = [];
  for (const c of found.cases) {
    if (!c.receiptNumber) continue;
    reads.push({
      receipt: c.receiptNumber,
      form: c.formLabel,
      status: c.status ?? null,
      receivedOn: c.receivedOn,
      updates: c.updates.map((u) => ({ on: u.on, code: u.code })),
    });
  }
  return reads.slice(0, MAX_CAPTURED);
}

const RECEIPT = /^[A-Z]{3}\d{10}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const strOr = (v: unknown, re: RegExp | null, max: number) =>
  typeof v === "string" && v.length <= max && (!re || re.test(v)) ? v : null;

/** Reads handed on from the page, each field held to its shape; anything else is left out. */
export function cleanReads(value: unknown): ReadBody[] {
  if (!Array.isArray(value)) return [];
  const out: ReadBody[] = [];
  for (const r of value.slice(0, MAX_CAPTURED)) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    const receipt = strOr(o.receipt, RECEIPT, 13);
    if (!receipt || !Array.isArray(o.updates)) continue;
    const updates = o.updates.slice(0, 400).flatMap((u) => {
      const x = u as Record<string, unknown> | null;
      const on = x ? strOr(x.on, DAY, 10) : null;
      return on ? [{ on, code: strOr(x!.code, /^[A-Z][A-Z0-9]{1,5}$/, 6) }] : [];
    });
    out.push({
      receipt,
      form: strOr(o.form, /^I-\d{3}[A-Z]?$/, 6),
      status: strOr(o.status, null, 120),
      receivedOn: strOr(o.receivedOn, DAY, 10),
      updates,
    });
  }
  return out;
}

/**
 * A response the page itself received, when it's one worth reading: a GET on the account's own site that answered
 * JSON. The address is kept without its query's values' meaning changed, so a refresh can make the same request.
 */
export function capturable(url: string, pageOrigin: string, method: string, contentType: string | null): string | null {
  if (method.toUpperCase() !== "GET" || !contentType || !/json/i.test(contentType)) return null;
  let u: URL;
  try {
    u = new URL(url, pageOrigin);
  } catch {
    return null;
  }
  return u.origin === pageOrigin && u.protocol === "https:" ? `${u.pathname}${u.search}` : null;
}
