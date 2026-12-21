/**
 * The office holding a case, read from what a person pastes into the account reader: the receipt details their own
 * USCIS account received (the request named receipt_info, src/lib/uscis/accountAddresses.ts `officePath`), the same
 * answer the Chrome extension reads for each case. In the browser only, like the rest of the reader.
 *
 * The paste is scrubbed first by the extension's own allowlist (src/lib/uscis/scrub.ts `caseBody`), so nothing reaches
 * this reading that the extension wouldn't hand on: from a receipt detail that's its receipt number, its form, its
 * office code and its receipt day. The office is then read by the extension's one rule (src/lib/extension/uscisRequest.ts
 * `officesIn`, a receipt detail's `location`), and only an office the office list holds counts.
 */
import { officesIn } from "@/lib/extension/uscisRequest";

import { MAX_PASTE, pastedReads, readAccountValue, type PastedRead } from "./accountReader";
import { caseBody } from "./scrub";

/**
 * Whether Save to my case carries the office from a pasted receipt detail. Off until the Privacy Policy's line on
 * saving a paste names the office; Convex keeps a pasted office only while its own `PASTE_OFFICE_OPEN` is "on" too
 * (convex/uscisAccountReads.ts). src/lib/uscis/__tests__/pastedOffice.test.ts fails a build that has this on while
 * that line doesn't name the office.
 */
export const PASTE_OFFICE_SAVE = false;

export interface PastedOffice {
  /** The whole receipt number: only for the save to the person's own case, never shown. */
  receipt: string;
  /** The receipt as the reader shows it: the three letters and the last four digits. */
  masked: string;
  /** The form the receipt details name ("I-485"), when they name one. */
  form: string | null;
  /** The office's code, one the office list holds (src/lib/uscisOffices.ts). */
  office: string;
}

const mask = (receipt: string): string => `${receipt.slice(0, 3)}••••••${receipt.slice(-4)}`;

/** The office each pasted receipt detail names, one per receipt. Empty for any other paste. Never throws. */
export function pastedOffices(text: string): PastedOffice[] {
  const trimmed = text.slice(0, MAX_PASTE).trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return [];
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return [];
  }
  const body = caseBody(value);
  if (body === null) return [];
  const forms = new Map<string, string | null>();
  for (const c of readAccountValue(body, { fullReceipts: true }).cases) {
    if (c.receiptNumber && !forms.get(c.receiptNumber)) forms.set(c.receiptNumber, c.formLabel);
  }
  const found = new Map<string, PastedOffice>();
  for (const { receipt, office, from } of officesIn(body)) {
    // A receipt detail's own office only: a case status's jurisdiction is the updates' business.
    if (from !== "receipt" || found.has(receipt)) continue;
    found.set(receipt, { receipt, masked: mask(receipt), form: forms.get(receipt) ?? null, office });
  }
  return [...found.values()];
}

/**
 * What Save to my case carries from a paste: its reads (`pastedReads`), each with the office its receipt details name
 * while saving the office is on, and a read of its own for a receipt only its details name. Off, no read carries one.
 */
export function pastedSaves(text: string, officeOn: boolean = PASTE_OFFICE_SAVE): PastedRead[] {
  const reads = pastedReads(text);
  if (!officeOn) return reads;
  const offices = pastedOffices(text);
  const out = reads.map((r) => {
    const o = offices.find((x) => x.receipt === r.receipt);
    return o ? { ...r, office: o.office } : r;
  });
  for (const o of offices) {
    if (!reads.some((r) => r.receipt === o.receipt)) {
      out.push({ receipt: o.receipt, form: o.form, status: null, receivedOn: null, updates: [], office: o.office });
    }
  }
  return out;
}
