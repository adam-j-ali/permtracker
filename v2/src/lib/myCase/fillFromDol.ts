"use client";

import { useConvex, useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { longDate } from "@convex/lib/months";
import { carriesToMyCases, dolCarriedFields, type DolCarried } from "@/lib/dolCarried";
import { RECEIPT_DATE_FIELDS } from "@convex/lib/receiptReconcile";
import { RECEIPT_FIELD, type RoadForm } from "@convex/lib/roadNumbers";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";

/**
 * A PERM case or wage request number put on someone's own road fills its step from DOL's public record
 * (/api/my-road/record): the filing day, the decision and its day, the employer and the job title. Only fields still
 * empty are written, through the case's own update, so its date rules, step and receipt checks run as for any save.
 * Returns the sentence to show, or null when there was nothing to fill or the record couldn't be read.
 */
export function useFillFromDol(): (caseId: Id<"cases">, typed: string) => Promise<string | null> {
  const convex = useConvex();
  const update = useMutation(api.cases.update);
  const noteStatus = useMutation(api.myRoad.noteDolStatus);
  return async (caseId, typed) => {
    const number = tidyCaseNumber(typed).toUpperCase();
    const isLca = /^I-20[0-3]-\d{5}-\d+$/.test(number);
    if (!carriesToMyCases(number) && !isLca) return null;
    let got: { record: DolCarried; fromDol: boolean };
    try {
      const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(number)}`);
      if (!r.ok) return null;
      got = (await r.json()) as { record: DolCarried; fromDol: boolean };
    } catch {
      return null;
    }
    const c = (await convex.query(api.cases.get, { id: caseId })) as Record<string, unknown> | null;
    if (!c) return null;
    const fill: Record<string, unknown> = {};
    // An LCA's own fields on the person's H-1B; a PERM case's or wage request's on the road.
    const mapped: Record<string, unknown> = isLca
      ? {
          ...(got.record.employer ? { employerName: got.record.employer } : {}),
          ...(got.record.title ? { positionTitle: got.record.title } : {}),
          ...(got.record.filed ? { lcaFilingDate: got.record.filed } : {}),
          ...(got.record.decided && /CERTIFIED/.test(got.record.outcome ?? "") ? { lcaCertificationDate: got.record.decided } : {}),
        }
      : ({ ...dolCarriedFields(got.record) } as Record<string, unknown>);
    for (const [k, v] of Object.entries(mapped)) {
      if (k === "caseNumber" || k === "pwdCaseNumber" || k === "eta9089CaseNumber") continue;
      const held = c[k];
      if (held === undefined || held === null || held === "") fill[k] = v;
    }
    // DOL's status as its record prints it, on the road at once; the sweep's reading replaces it.
    if (got.fromDol && got.record.outcome && (number.startsWith("G-") || isLca)) {
      await noteStatus({ caseNumber: number, status: got.record.outcome }).catch(() => false);
    }
    if (Object.keys(fill).length === 0) return null;
    try {
      await update({ id: caseId, ...fill } as Parameters<typeof update>[0]);
    } catch {
      return null;
    }
    const filed = got.record.filed ? longDate(got.record.filed) : null;
    if (!got.fromDol) return filed ? `DOL hasn't listed it yet, so its filing day comes from the number: ${filed}.` : null;
    const decided = got.record.decided ? longDate(got.record.decided) : null;
    const seen = !decided && got.record.seenDecided ? longDate(got.record.seenDecided) : null;
    const status = got.record.outcome ? got.record.outcome.toLowerCase() : null;
    return [
      "Filled in from DOL's record:",
      filed ? `filed ${filed}` : null,
      decided && status ? `${status} ${decided}` : seen && status ? `${status} on or just before ${seen}` : status ? `now ${status}` : null,
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/(\d{4}) (now|certified|denied|withdrawn|determination)/i, "$1, $2")
      .concat(".");
  };
}

/** What our records already say about a receipt (/api/my-road/receipt), or null when they've never seen it. */
export interface KnownReceipt {
  form: string | null;
  status: string | null;
  statusOn: string | null;
  receivedOn: string | null;
}

export async function knownReceipt(typed: string): Promise<KnownReceipt | null> {
  const r = typed.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z]{3}\d{10}$/.test(r)) return null;
  try {
    const res = await fetch(`/api/my-road/receipt?r=${r}`);
    if (!res.ok) return null;
    const got = (await res.json()) as { known: boolean } & Partial<KnownReceipt>;
    return got.known ? { form: got.form ?? null, status: got.status ?? null, statusOn: got.statusOn ?? null, receivedOn: got.receivedOn ?? null } : null;
  } catch {
    return null;
  }
}

/**
 * A receipt our records know fills its step's filing and receipt dates with the day USCIS received it, when those are
 * empty, and says USCIS's newest status the way the public lookup does. Returns the sentence, or null.
 */
export function useFillReceiptDates(): (caseId: Id<"cases">, form: RoadForm, known: KnownReceipt) => Promise<string | null> {
  const convex = useConvex();
  const update = useMutation(api.cases.update);
  return async (caseId, form, known) => {
    const said = known.status
      ? `USCIS's record: ${known.status}${known.statusOn ? `, as of ${longDate(known.statusOn)}` : ""}.`
      : null;
    if (!known.receivedOn) return said;
    const c = (await convex.query(api.cases.get, { id: caseId })) as Record<string, unknown> | null;
    if (!c) return said;
    const keys = RECEIPT_DATE_FIELDS[RECEIPT_FIELD[form]];
    const fill: Record<string, string> = {};
    for (const key of [keys.receipt, keys.filed]) {
      if (key && (c[key] === undefined || c[key] === null || c[key] === "")) fill[key] = known.receivedOn;
    }
    if (Object.keys(fill).length > 0) {
      try {
        await update({ id: caseId, ...fill } as Parameters<typeof update>[0]);
      } catch {
        return said;
      }
    }
    return [said, `USCIS received it ${longDate(known.receivedOn)}.`].filter(Boolean).join(" ");
  };
}

/**
 * The add's own sentence, without its "we'll email you when DOL decides it" once DOL's record (the fill's sentence)
 * already shows a decision: adding a certified case said both "when DOL decides it" and "now certified" (Dec 20 2026).
 */
export function withDecisionNoted(message: string, filled: string | null): string {
  if (!filled || !/\b(certified|denied|withdrawn|determination issued)\b/i.test(filled)) return message;
  return message
    .replace(" Confirm the email we just sent, and we'll email you when DOL decides it.", " Confirm the email we just sent to keep its alerts on.")
    .replace(" We'll email you when DOL decides it.", "");
}
