import { LATER_DECISION_LABELS } from "@convex/lib/laterDecisions";
import { AUDIT_ANSWER_FIELDS, AUDIT_ANSWER_LABELS } from "@convex/lib/perm/deadlines/auditAnswer";

/** The PERM's own days, from the filing on, by the names a person's own case calls them. */
export const OWN_PERM_DAYS = {
  eta9089FilingDate: "Filed",
  eta9089CertificationDate: "Certified",
  eta9089AuditDate: "Audit letter",
  ...AUDIT_ANSWER_LABELS,
  eta9089DenialDate: "Denied",
  eta9089ReconsiderationDate: "Asked DOL to look again",
  eta9089ReconsiderationDeniedDate: "DOL kept the denial",
  eta9089BalcaRequestDate: "Asked BALCA to review it",
  eta9089BalcaDecisionDate: LATER_DECISION_LABELS.eta9089BalcaDecisionDate,
} as const;
export type PermDayField = keyof typeof OWN_PERM_DAYS;

/** The days most PERMs never have, in the order they come. */
export const PERM_AUDIT_DAYS = ["eta9089AuditDate", ...AUDIT_ANSWER_FIELDS] as const satisfies readonly PermDayField[];
export const PERM_DENIAL_DAYS = [
  "eta9089DenialDate",
  "eta9089ReconsiderationDate",
  "eta9089ReconsiderationDeniedDate",
  "eta9089BalcaRequestDate",
  "eta9089BalcaDecisionDate",
] as const satisfies readonly PermDayField[];
