/**
 * A firm's dates on a client's case beside what the client's own USCIS account shows for the same receipts, labelled,
 * each side seeing the same thing (convex/clientCaseLinks.ts `accountForClient` and `accountForFirm`).
 *
 * THE CLIENT DECIDES. Nothing of the client's account reaches the firm until the client turns it on for that case, after
 * seeing exactly what would be shared: the same rows, built by the same function. The link holds the receipts they agreed
 * to (`accountReceipts`), so a receipt the firm adds later is offered to the client and never shared on its own. Turning
 * it off, leaving or ending the link takes it back at once, because the firm's read is live and nothing is copied.
 *
 * ONLY RECEIPTS THE FIRM ALREADY HOLDS. A receipt in the client's account that isn't on the shared case is never named,
 * to either side here. What's shared of one: its status and the day it changed, the day USCIS received it, and its
 * updates with their days, silent ones included. Never the notices, the office, USCIS's estimate or another case.
 *
 * Off until the Privacy Policy describes it: the Convex env var FIRM_SEES_ACCOUNT_OPEN (firmSeesAccountOpen, ./clientCaseLinks.ts); anything but "on" is off, and a
 * choice made while it was on shares nothing while it's off.
 *
 * @module
 */
import type { Doc } from "../_generated/dataModel";
import { receiptsOfCase, type CaseReceiptField } from "./caseReceipts";
import { clientCaseView } from "./clientCaseLinks";
import { easternDay } from "./time";
import { updateLines } from "./uscisAccountUpdates";
import { watchableReceipt } from "./uscisWatch";

/** The newest updates one receipt lists. */
export const SHARED_UPDATES_MAX = 20;

type Labelled = readonly [label: string, field: keyof Doc<"cases">];

/** The firm's dates for each step whose receipt can be compared, as the client already reads them. */
const FIRM_DATES: Partial<Record<CaseReceiptField, readonly Labelled[]>> = {
  i130ReceiptNumber: [["Filed", "i130FilingDate"], ["Received", "i130ReceiptDate"], ["Approved", "i130ApprovalDate"], ["Denied", "i130DenialDate"]],
  i140ReceiptNumber: [["Filed", "i140FilingDate"], ["Received", "i140ReceiptDate"], ["Approved", "i140ApprovalDate"], ["Denied", "i140DenialDate"]],
  i485ReceiptNumber: [
    ["Filed", "i485FilingDate"],
    ["Received", "i485ReceiptDate"],
    ["Biometrics", "i485BiometricsDate"],
    ["Interview", "i485InterviewDate"],
    ["Approved", "i485ApprovalDate"],
    ["Denied", "i485DenialDate"],
  ],
  eadReceiptNumber: [["Filed", "eadFilingDate"], ["Approved", "eadApprovalDate"], ["Denied", "eadDenialDate"]],
  apReceiptNumber: [["Filed", "apFilingDate"], ["Approved", "apApprovalDate"], ["Denied", "apDenialDate"]],
};

export interface AccountBeside {
  receipt: string;
  form: string;
  /** The firm's own dates for the step. */
  firm: { label: string; date: string }[];
  /** What the client's USCIS account showed when it was last read. */
  account: {
    status: string | null;
    /** The Eastern day the status change was seen, or null when none was. */
    changedOn: string | null;
    receivedOn: string | null;
    updates: { on: string; code: string | null; meaning: string; silent: boolean }[];
  };
}

/** One entry for each receipt the shared case and the client's account both hold, in the case's order. */
export function accountBesideFirm(caseDoc: Doc<"cases">, reads: readonly Doc<"uscisAccountReads">[]): AccountBeside[] {
  const seen = clientCaseView(caseDoc) as unknown as Record<string, unknown>;
  const byReceipt = new Map(reads.map((r) => [watchableReceipt(r.receipt) ?? r.receipt, r]));
  return receiptsOfCase(seen).flatMap(({ field, form, receipt }) => {
    const read = byReceipt.get(receipt);
    // Only what the account itself showed: an update the client typed in is theirs, and no reading.
    if (!read?.readAt) return [];
    return [
      {
        receipt,
        form,
        firm: (FIRM_DATES[field] ?? []).flatMap(([label, f]) => {
          const date = seen[f];
          return typeof date === "string" && date ? [{ label, date }] : [];
        }),
        account: {
          status: read.status ?? null,
          changedOn: read.changedAt !== undefined ? easternDay(read.changedAt) : null,
          receivedOn: read.receivedOn ?? null,
          updates: updateLines({ updates: read.updates, silentAt: read.silentAt }).slice(0, SHARED_UPDATES_MAX).map(({ on, code, meaning, silent }) => ({ on, code, meaning, silent })),
        },
      },
    ];
  });
}
