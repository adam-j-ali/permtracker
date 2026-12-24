/**
 * What USCIS or DOL's appeals board says after a filing is in: a notice of intent to deny or to revoke (kept as one of the
 * case's rfeEntries, perm/rfeForms.ts), the day a petition was revoked, the day a work permit or a travel document was
 * denied, the day the board decided a PERM's appeal, and the day USCIS denied an H-2 petition. One switch for all of
 * them, off until the Privacy Policy's paragraph for them is live.
 *
 * On a case whose kind is the person's own business (perm/greenCard.ts PERSONAL_ONLY_BASES) they're for the person
 * alone: no second person, connected calendar, assistant, firm's client view or public figure. On an employer's or a
 * family petition they go where a request for evidence on that form goes. The five days are never a public figure on any
 * case, and none of them is a deadline: the timeline and the app's own calendar draw them as days that happened, and no
 * calendar outside the app gets them.
 */
import { isValidISODate } from "./dateValidation";
import { caseBasisOf, hasNoGreenCard, isAsylum, needsLaborCertification, type CaseBasis, type EbCategory } from "./perm/greenCard";
import { requestNoticeOf } from "./perm/rfeForms";
import { caseTypeOf, type CaseType } from "./perm/workVisa";

export const LATER_DECISIONS_OPEN: boolean = false;

export const LATER_DECISIONS_CLOSED = "A notice of intent to deny or revoke can't be kept on a case yet.";

export const LATER_DECISION_FIELDS = ["petitionRevokedDate", "eadDenialDate", "apDenialDate", "eta9089BalcaDecisionDate", "h2PetitionDenialDate"] as const;
export type LaterDecisionField = (typeof LATER_DECISION_FIELDS)[number];

export const LATER_DECISION_LABELS: Record<LaterDecisionField, string> = {
  petitionRevokedDate: "Approval revoked",
  eadDenialDate: "Work permit denied",
  apDenialDate: "Travel document denied",
  eta9089BalcaDecisionDate: "BALCA decided",
  h2PetitionDenialDate: "Petition denied by USCIS",
};

export const LATER_DECISION_DAYS_CLOSED = "The day an approval was revoked, a permit or an H-2 petition was denied, or BALCA decided can't be kept on a case yet.";
const NOT_ON_THIS_KIND = "This kind of case doesn't hold that day.";

export type LaterDecisionFacts = Partial<Record<LaterDecisionField, string | null | undefined>>;
export type LaterDecisionKind = { caseType?: CaseType | null; caseBasis?: CaseBasis | null; ebCategory?: EbCategory | null };

/** The fields that hold the approval of a case's own petition: the one a revocation takes back. */
export function petitionApprovalField(c: LaterDecisionKind): "h1bApprovalDate" | "h2PetitionApprovalDate" | "i130ApprovalDate" | "i140ApprovalDate" | "o1ApprovalDate" | null {
  const type = caseTypeOf(c);
  if (type === "h1b") return "h1bApprovalDate";
  if (type !== "green-card") return "h2PetitionApprovalDate";
  const basis = caseBasisOf(c);
  if (basis === "o1") return "o1ApprovalDate";
  if (basis === "family") return "i130ApprovalDate";
  return isAsylum(c) || hasNoGreenCard(c) ? null : "i140ApprovalDate";
}

/** Whether a case of this kind can have the day at all. */
function fits(field: LaterDecisionField, c: LaterDecisionKind): boolean {
  const type = caseTypeOf(c);
  if (field === "petitionRevokedDate") return petitionApprovalField(c) !== null;
  if (field === "h2PetitionDenialDate") return type !== "green-card" && type !== "h1b";
  if (type !== "green-card") return false;
  if (field === "eta9089BalcaDecisionDate") return needsLaborCertification({ caseBasis: c.caseBasis ?? undefined, ebCategory: c.ebCategory ?? undefined });
  const basis = caseBasisOf(c);
  // A TPS or DACA case has a work permit of its own and no travel document here; a K-1's I-485 can have both.
  return !hasNoGreenCard(c) || basis === "k1" || (field === "eadDenialDate" && (basis === "tps" || basis === "daca"));
}

/** Why a save can't keep what it sends, or null. A clear, an absent field and what the case already holds are taken. */
export function laterDecisionsRefused(sent: LaterDecisionFacts, open: boolean, kind: LaterDecisionKind, kept: LaterDecisionFacts = {}): string | null {
  const changed = LATER_DECISION_FIELDS.filter((f) => !!sent[f] && sent[f] !== kept[f]);
  if (changed.length === 0) return null;
  return !open ? LATER_DECISION_DAYS_CLOSED : changed.every((f) => fits(f, kind)) ? null : NOT_ON_THIS_KIND;
}

const dayOf = (c: object, field: string): string | null => {
  const v = (c as Record<string, unknown>)[field];
  return typeof v === "string" && isValidISODate(v) ? v : null;
};

/** The day each comes after, and how that day is said. */
const AFTER: Record<Exclude<LaterDecisionField, "petitionRevokedDate">, [field: string, said: string]> = {
  eadDenialDate: ["eadFilingDate", "the work permit was filed"],
  apDenialDate: ["apFilingDate", "the travel document was filed"],
  eta9089BalcaDecisionDate: ["eta9089BalcaRequestDate", "BALCA review was requested"],
  h2PetitionDenialDate: ["h2PetitionFilingDate", "the petition was filed"],
};

/** The other days of a case the five are judged against, for a save that merges what it sends with what the case holds. */
export const LATER_DECISION_CHECKED_WITH = [
  "eadFilingDate", "apFilingDate", "eta9089BalcaRequestDate", "h2PetitionFilingDate",
  "h1bApprovalDate", "h2PetitionApprovalDate", "i130ApprovalDate", "i140ApprovalDate", "o1ApprovalDate",
] as const;

/** The first day a case could hold each: the approval's for a revocation, else the filing's or the request's. */
export function laterDecisionFrom(field: LaterDecisionField, c: LaterDecisionFacts & LaterDecisionKind): string | null {
  const before = field === "petitionRevokedDate" ? petitionApprovalField(c) : AFTER[field][0];
  return before ? dayOf(c, before) : null;
}

/** What's wrong with them as a save leaves them: the field to say it at, and the sentence. */
export function laterDecisionProblems(c: LaterDecisionFacts & LaterDecisionKind, today: string): { field: LaterDecisionField; message: string }[] {
  return LATER_DECISION_FIELDS.flatMap((field) => {
    const on = c[field];
    if (!on) return [];
    if (!isValidISODate(on)) return [{ field, message: "This needs a real day (YYYY-MM-DD)" }];
    if (on > today) return [{ field, message: "This day hasn't come yet" }];
    const said = field === "petitionRevokedDate" ? "the petition was approved" : AFTER[field][1];
    const start = laterDecisionFrom(field, c);
    return start && on < start ? [{ field, message: `This can't be before the day ${said}` }] : [];
  });
}

/** The ones a case holds, and nothing else, so a case without them reads as it did. */
export function laterDecisionsOf(c: LaterDecisionFacts): Partial<Record<LaterDecisionField, string>> {
  return Object.fromEntries(LATER_DECISION_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<LaterDecisionField, string>>;
}

/** The ones a case holds that its kind can have, for its timeline row and the app's own calendar: never a day kept from an earlier kind. */
export function laterDecisionsShown(c: object): Partial<Record<LaterDecisionField, string>> {
  return Object.fromEntries(Object.entries(laterDecisionsOf(c as LaterDecisionFacts)).filter(([f]) => fits(f as LaterDecisionField, c as LaterDecisionKind)));
}

/**
 * The day the case's petition was revoked, while that's the last word on it; null when an approval has come since. A
 * petition with no approval day on the case can still have been approved, so the revocation stands.
 */
export function petitionRevokedOn(c: object): string | null {
  const on = dayOf(c, "petitionRevokedDate");
  const approval = on ? petitionApprovalField(c as LaterDecisionKind) : null;
  if (!on || !approval) return null;
  const approved = dayOf(c, approval);
  return approved && approved > on ? null : on;
}

/** What says each filing is in with no decision yet: any of the first, none of the second. */
const WAITING: Record<Exclude<LaterDecisionField, "petitionRevokedDate">, { filed: readonly string[]; decided: readonly string[] }> = {
  eadDenialDate: { filed: ["eadFilingDate", "eadReceiptNumber"], decided: ["eadApprovalDate", "eadReceivedDate"] },
  apDenialDate: { filed: ["apFilingDate", "apReceiptNumber"], decided: ["apApprovalDate", "apReceivedDate"] },
  eta9089BalcaDecisionDate: { filed: ["eta9089BalcaRequestDate"], decided: ["eta9089CertificationDate"] },
  h2PetitionDenialDate: { filed: ["h2PetitionFilingDate", "h2ReceiptNumber"], decided: ["h2PetitionApprovalDate"] },
};

/**
 * Whether a step asks for the day: always while the case holds it, else only while it can be kept and this step can have
 * it. A revocation is asked for once the petition is approved in the case form (`by` "form"), and on the person's own
 * road only once USCIS has sent a notice that it means to revoke, so an approval is never met with that question.
 */
export function laterDecisionOffered(field: LaterDecisionField, c: object, by: "form" | "road", open: boolean = LATER_DECISIONS_OPEN): boolean {
  const held = c as Record<string, unknown>;
  if (held[field]) return true;
  if (!open || !fits(field, c as LaterDecisionKind)) return false;
  if (field === "petitionRevokedDate") {
    const approval = petitionApprovalField(c as LaterDecisionKind);
    const warned = Array.isArray(held.rfeEntries) && held.rfeEntries.some((e) => requestNoticeOf(e) === "revoke");
    return !!approval && !!held[approval] && (by === "form" || warned);
  }
  const { filed, decided } = WAITING[field];
  return filed.some((f) => !!held[f]) && !decided.some((f) => !!held[f]);
}

/** The filing each denial is of: the day it was approved, and the form USCIS's requests on it name. */
const DENIAL_OF = {
  eadDenialDate: { approved: "eadApprovalDate", form: "I-765" },
  apDenialDate: { approved: "apApprovalDate", form: "I-131" },
  h2PetitionDenialDate: { approved: "h2PetitionApprovalDate", form: "I-129" },
} as const;
export type LaterDenialField = keyof typeof DENIAL_OF;

/** The day of a denial that's the last word on its filing; null when an approval came on or after it. */
export function laterDenialOn(field: LaterDenialField, c: object): string | null {
  const on = dayOf(c, field);
  const approved = dayOf(c, DENIAL_OF[field].approved);
  return on && !(approved && approved >= on) ? on : null;
}

/**
 * A case's requests and notices without the ones a later decision ended unanswered: one that came before USCIS denied the
 * filing it was on, and a notice of intent to revoke once the approval is revoked. The same list when the case holds none
 * of those days.
 */
export function requestsLeft<T extends { form?: string | null; notice?: string | null; receivedDate?: string | null; responseSubmittedDate?: string | null }>(c: object, entries: T[]): T[] {
  const revoked = petitionRevokedOn(c);
  const denials = (Object.keys(DENIAL_OF) as LaterDenialField[]).flatMap((f) => {
    const on = laterDenialOn(f, c);
    return on ? [{ on, form: DENIAL_OF[f].form as string }] : [];
  });
  if (!revoked && denials.length === 0) return entries;
  const before = (e: T, on: string) => !e.responseSubmittedDate && (!e.receivedDate || e.receivedDate <= on);
  return entries.filter((e) => !(revoked && requestNoticeOf(e) === "revoke" && before(e, revoked)) && !denials.some((d) => d.form === e.form && before(e, d.on)));
}
