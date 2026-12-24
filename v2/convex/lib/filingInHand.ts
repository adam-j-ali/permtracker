/**
 * The filing a saved case is waiting on an agency for, and the day it was filed: what the cases list counts its days
 * from. The furthest one with no decision yet, and none once a decision, a withdrawal or the case's closing ends it.
 * DOL's own final status ends a PERM too, before anyone types its date. A filing held only by its number has no day to
 * count from, so nothing is counted, never the filing before it.
 */
import { eta9089Filed, i140Filed, i485Filed, withoutPlannedFilings, type FiledInput } from "./perm/filed";
import { petitionFormOf, type GreenCardFields } from "./perm/greenCard";
import { caseTypeOf } from "./perm/workVisa";
import { denialStands } from "./road/caseRoadView";

export interface FilingInHand {
  /** What was filed, as a sentence names it: "the ETA 9089", "the I-140". */
  what: string;
  filed: string;
}

type Row = Record<string, unknown>;

const dayIn = (c: Row, key: string, today: string): string | null => {
  const v = c[key];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= today ? v : null;
};

export function filingInHand(caseData: object, today: string): FilingInHand | null {
  const c = caseData as Row;
  if (c.caseStatus === "closed") return null;
  const kind = caseTypeOf({ caseType: (c.caseType as never) ?? undefined });
  const pending = (what: string, filed: string, ends: readonly string[], receipt?: string): FilingInHand | null => {
    const on = dayIn(c, filed, today) ?? (receipt ? dayIn(c, receipt, today) : null);
    return on && !ends.some((e) => dayIn(c, e, today)) ? { what, filed: on } : null;
  };
  if (kind === "h1b") return pending("the H-1B petition", "h1bFilingDate", ["h1bApprovalDate", "h1bDenialDate"]);
  if (kind !== "green-card") return pending("the petition", "h2PetitionFilingDate", ["h2PetitionApprovalDate", "h2PetitionDenialDate", "h2DenialDate"]);
  const made = withoutPlannedFilings(c, today) as FiledInput;
  const i485 = pending("the I-485", "i485FilingDate", ["i485ApprovalDate", "i485DenialDate"], "i485ReceiptDate");
  if (i485 || (i485Filed(made) && !dayIn(c, "i485DenialDate", today))) return i485;
  const petition =
    pending(`the ${petitionFormOf(c as Pick<GreenCardFields, "ebCategory">)}`, "i140FilingDate", ["i140ApprovalDate", "i140DenialDate"], "i140ReceiptDate") ??
    pending("the I-130", "i130FilingDate", ["i130ApprovalDate", "i130DenialDate"], "i130ReceiptDate") ??
    pending("the I-129F", "k1FilingDate", ["k1ApprovalDate", "k1DenialDate"]);
  if (petition || i140Filed(made)) return petition;
  const permOver = c.liveStatusIsFinal === true || denialStands(c as never, "perm");
  if (eta9089Filed(made)) return permOver ? null : pending("the ETA 9089", "eta9089FilingDate", ["eta9089CertificationDate"]);
  return pending("the wage request", "pwdFilingDate", ["pwdDeterminationDate"]);
}
