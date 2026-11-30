/**
 * The body of POST /api/extension/receipt, read before anything else runs: a length cap first, then JSON, then the
 * receipt's shape by the receipt beta's own rule (`watchableReceipt`: spaces, dashes and lower case forgiven, then
 * three letters and ten digits). Pure, so it's tested without a server. The extension sends `{ "receipt": "..." }`
 * (extension/src/lookups.ts).
 */
import { watchableReceipt } from "@convex/lib/uscisWatch";

export const RECEIPT_BODY_MAX = 200;

export type ParsedReceipt = { ok: true; receipt: string } | { ok: false; message: string };

const SHAPE = "Send one receipt number as {\"receipt\": \"IOE0000000000\"}: three letters, then ten digits.";

export function parseReceiptRequest(text: string): ParsedReceipt {
  if (text.length === 0 || text.length > RECEIPT_BODY_MAX) return { ok: false, message: SHAPE };
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return { ok: false, message: SHAPE };
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return { ok: false, message: SHAPE };
  const raw = (body as Record<string, unknown>).receipt;
  const receipt = typeof raw === "string" ? watchableReceipt(raw) : null;
  return receipt ? { ok: true, receipt } : { ok: false, message: SHAPE };
}
