/**
 * The body of POST /api/extension/uscis, read before anything else runs: a length cap, then JSON, then each field's
 * shape. Convex checks every field again (convex/lib/uscisAccountReads.ts); this only keeps a malformed or oversized
 * body from reaching it. The extension builds the same three shapes (extension/src/uscis/reading.ts).
 */

/** A USCIS account's cases, stripped and parsed, run to a few kilobytes; this is room and to spare. */
export const USCIS_BODY_MAX = 64_000;
const MAX_READS = 20;
const MAX_UPDATES = 400;

export interface ReadBody {
  receipt: string;
  form: string | null;
  status: string | null;
  receivedOn: string | null;
  updates: { on: string; code: string | null }[];
}

export type UscisRequest =
  | { do: "consent"; version: string }
  | { do: "save"; reads: ReadBody[] }
  | { do: "off"; deleteSaved: boolean };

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
  if (b.do === "off") {
    return typeof b.deleteSaved === "boolean" ? { ok: true, value: { do: "off", deleteSaved: b.deleteSaved } } : bad;
  }
  if (b.do === "save") {
    if (!Array.isArray(b.reads) || b.reads.length > MAX_READS) return { ok: false, message: `Send up to ${MAX_READS} receipts.` };
    const reads = b.reads.map(readOf);
    if (reads.some((r) => r === null)) return { ok: false, message: "A receipt in that isn't in the shape the extension sends." };
    return { ok: true, value: { do: "save", reads: reads as ReadBody[] } };
  }
  return { ok: false, message: 'Say what to do: "consent", "save" or "off".' };
}
