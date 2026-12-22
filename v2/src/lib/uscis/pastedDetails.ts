/**
 * What else Save to my case carries about each receipt a paste names, beside its updates and its office: USCIS's own
 * estimate (the days it gives and the step it says comes next), each notice's title and date, and whether a request for
 * evidence is open with the date the account gives. Never a notice itself, nor anything its answer holds about a person:
 * notices and requests are read through the extension's allowlist (scrub.ts), and an estimate by its own labels.
 *
 * On only while the Privacy Policy's line on saving a paste names them, and Convex keeps them only while its own
 * `PASTE_ESTIMATE_OPEN` is "on" (convex/uscisAccountReads.ts). src/lib/uscis/__tests__/pastedDetails.test.ts fails a
 * build that has this on while that line doesn't name them.
 */
import { MAX_NOTICES } from "@convex/lib/uscisAccountReads";
import { evidenceIn, noticesIn } from "@/lib/extension/uscisRequest";

import type { PastedRead } from "./accountReader";

export const PASTE_DETAILS_SAVE = true;

/** An estimate whose receipt is known, whole. */
export interface EstimateFound {
  receipt: string;
  /** The day it was copied: its counts are from there. */
  on: string;
  days: number | null;
  stepDays: number | null;
  step: string | null;
}

/** Whether a scrubbed case answer lists requests for evidence for a receipt at all, an empty list included. */
function saysRequests(body: unknown, receipt: string): boolean {
  let said = false;
  const go = (v: unknown, here: string | null, depth: number): void => {
    if (said || depth > 12 || typeof v !== "object" || v === null) return;
    if (Array.isArray(v)) {
      for (const x of v) go(x, here, depth + 1);
      return;
    }
    const o = v as Record<string, unknown>;
    const named = o.receiptNumber ?? o.receipt_number;
    const own = typeof named === "string" ? named.trim().toUpperCase() : here;
    if (own === receipt && Array.isArray(o.evidenceRequests)) said = true;
    for (const x of Object.values(o)) go(x, own, depth + 1);
  };
  go(body, null, 0);
  return said;
}

/** Each read with what else the same paste says about its receipt. `raw` are the answers before the allowlist: an empty list says there's no request, and the allowlist drops empty lists. */
export function withDetails(
  reads: readonly PastedRead[],
  found: { bodies: readonly unknown[]; raw: readonly unknown[]; estimates: readonly EstimateFound[]; today: string },
  on: boolean = PASTE_DETAILS_SAVE,
): PastedRead[] {
  if (!on) return [...reads];
  const notices = found.bodies.flatMap((b) => noticesIn(b));
  const requests = found.bodies.flatMap((b) => evidenceIn(b));
  const details = (receipt: string): Pick<PastedRead, "estimate" | "notices" | "evidence"> => {
    // The answer pasted last is the newest.
    const e = found.estimates.filter((x) => x.receipt === receipt).at(-1);
    const its = notices.filter((n) => n.receipt === receipt).map((n) => ({ on: n.notice.on, title: n.notice.title })).slice(-MAX_NOTICES);
    const asked = requests.filter((r) => r.receipt === receipt);
    // One past the date the account gave is no longer open, answered or not.
    const open = asked.filter((r) => !r.answered && (r.dueOn === null || r.dueOn >= found.today));
    const said = asked.length > 0 || found.raw.some((v) => saysRequests(v, receipt));
    return {
      ...(e ? { estimate: { on: e.on, days: e.days, stepDays: e.stepDays, step: e.step } } : {}),
      ...(its.length > 0 ? { notices: its } : {}),
      ...(said ? { evidence: { open: open.length > 0, dueOn: open.map((r) => r.dueOn).filter((d): d is string => d !== null).sort().at(0) ?? null } } : {}),
    };
  };
  const out = reads.map((r) => ({ ...r, ...details(r.receipt) }));
  // A receipt only its estimate or its notices name still saves what they say.
  for (const receipt of new Set([...found.estimates.map((e) => e.receipt), ...notices.map((n) => n.receipt)])) {
    if (!reads.some((r) => r.receipt === receipt)) out.push({ receipt, form: null, status: null, receivedOn: null, updates: [], ...details(receipt) });
  }
  return out;
}

/** What saving these reads keeps beside the updates and the office, in words: the reader and the app say it before the press. */
export function detailWords(reads: readonly PastedRead[]): string[] {
  return [
    reads.some((r) => r.estimate) ? "USCIS's own estimate" : null,
    reads.some((r) => r.notices?.length) ? "each notice's title and date" : null,
    reads.some((r) => r.evidence?.open) ? "the open request for evidence and its date" : null,
  ].filter((x): x is string => x !== null);
}
