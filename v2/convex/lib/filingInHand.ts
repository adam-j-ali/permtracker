/**
 * The filing a saved case is waiting on an agency for, and the day it was filed: what the cases list counts its days
 * from. The furthest one with no decision yet, and none once a decision, a withdrawal or the case's closing ends it.
 * DOL's own final status ends a PERM too, before anyone types its date. A filing held only by its number has no day to
 * count from, so nothing is counted, never the filing before it.
 */
import { eta9089Filed, i130Filed, i140Filed, i485Filed, withoutPlannedFilings, type FiledInput } from "./perm/filed";
import { petitionFormOf, type GreenCardFields } from "./perm/greenCard";
import { caseTypeOf } from "./perm/workVisa";
import { denialStands } from "./road/caseRoadView";

export type WaitingAgency = "DOL" | "USCIS";

/** A filing with no decision yet, whose it is to decide, and its day when the case holds one. */
export interface PendingFiling {
  /** What was filed, as a sentence names it: "the ETA 9089", "the I-140". */
  what: string;
  agency: WaitingAgency;
  filed: string | null;
}

export interface FilingInHand {
  what: string;
  filed: string;
}

type Row = Record<string, unknown>;

const dayIn = (c: Row, key: string, today: string): string | null => {
  const v = c[key];
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && v <= today ? v : null;
};

/** The furthest filing the case waits on, one held only by its number included. */
export function pendingFiling(caseData: object, today: string): PendingFiling | null {
  const c = caseData as Row;
  if (c.caseStatus === "closed") return null;
  const kind = caseTypeOf({ caseType: (c.caseType as never) ?? undefined });
  /** `made`: the case knows it was filed, by its number alone if there's no day. */
  const open = (what: string, agency: WaitingAgency, filed: string, ends: readonly string[], { receipt, made = false }: { receipt?: string; made?: boolean } = {}): PendingFiling | null => {
    if (ends.some((e) => dayIn(c, e, today))) return null;
    const on = dayIn(c, filed, today) ?? (receipt ? dayIn(c, receipt, today) : null);
    return on || made ? { what, agency, filed: on } : null;
  };
  if (kind === "h1b") return open("the H-1B petition", "USCIS", "h1bFilingDate", ["h1bApprovalDate", "h1bDenialDate"]);
  if (kind !== "green-card") return open("the petition", "USCIS", "h2PetitionFilingDate", ["h2PetitionApprovalDate", "h2PetitionDenialDate", "h2DenialDate"]);
  const filed = withoutPlannedFilings(c, today) as FiledInput;
  const i485 = i485Filed(filed);
  const adjustment = open("the I-485", "USCIS", "i485FilingDate", ["i485ApprovalDate", "i485DenialDate"], { receipt: "i485ReceiptDate", made: i485 });
  if (adjustment || (i485 && !dayIn(c, "i485DenialDate", today))) return adjustment;
  const petition = (made: boolean) =>
    open(`the ${petitionFormOf(c as Pick<GreenCardFields, "ebCategory">)}`, "USCIS", "i140FilingDate", ["i140ApprovalDate", "i140DenialDate"], { receipt: "i140ReceiptDate", made });
  const waiting =
    petition(false) ??
    open("the I-130", "USCIS", "i130FilingDate", ["i130ApprovalDate", "i130DenialDate"], { receipt: "i130ReceiptDate" }) ??
    open("the I-129F", "USCIS", "k1FilingDate", ["k1ApprovalDate", "k1DenialDate"]);
  if (waiting) return waiting;
  if (i140Filed(filed)) return petition(true);
  if (i130Filed(filed)) return open("the I-130", "USCIS", "i130FilingDate", ["i130ApprovalDate", "i130DenialDate"], { made: true });
  if (eta9089Filed(filed)) {
    const over = c.liveStatusIsFinal === true || denialStands(c as never, "perm");
    return over ? null : open("the ETA 9089", "DOL", "eta9089FilingDate", ["eta9089CertificationDate"], { made: true });
  }
  return open("the wage request", "DOL", "pwdFilingDate", ["pwdDeterminationDate"]);
}

export function filingInHand(caseData: object, today: string): FilingInHand | null {
  const p = pendingFiling(caseData, today);
  return p?.filed ? { what: p.what, filed: p.filed } : null;
}
