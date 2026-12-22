/**
 * DOL's request for information on a prevailing wage request (Form ETA-9141, status RFI ISSUED): the day it came, the
 * day the answer is due, and the day it was answered. One request at a time, on a PERM case still waiting for its wage.
 *
 * THE DUE DAY IS ALWAYS THE NOTICE'S OWN, NEVER WORKED OUT. 20 CFR 656.40 gives no time to answer one (its paragraph
 * (h) is the employer's own supplemental information after a determination), and it isn't the 30 days a PERM
 * application's RFI has (validators/rfi.ts). So the person types the day the notice prints.
 *
 * @module
 */

export const PWD_RFI_FIELDS = ["pwdRfiReceivedDate", "pwdRfiDueDate", "pwdRfiSubmittedDate"] as const;
export type PwdRfiField = (typeof PWD_RFI_FIELDS)[number];
export type PwdRfiFacts = Partial<Record<PwdRfiField, string | null | undefined>>;

export const PWD_RFI_LABELS: Record<PwdRfiField, string> = {
  pwdRfiReceivedDate: "Wage request RFI received",
  pwdRfiDueDate: "Wage request RFI due",
  pwdRfiSubmittedDate: "Wage request RFI answered",
};

/** Each of the days the case holds, and nothing else, so a case without them reads as it did. */
export function pwdRfiFieldsOf(c: PwdRfiFacts): Partial<Record<PwdRfiField, string>> {
  return Object.fromEntries(PWD_RFI_FIELDS.flatMap((f) => (c[f] ? [[f, c[f]]] : []))) as Partial<Record<PwdRfiField, string>>;
}

export interface PwdRfiProblem {
  ruleId: string;
  field: PwdRfiField;
  message: string;
}

/** What's wrong with the days as a save leaves them: an order that can't be, or an answer dated ahead. */
export function pwdRfiProblems(c: PwdRfiFacts, today: string): PwdRfiProblem[] {
  const out: PwdRfiProblem[] = [];
  const { pwdRfiReceivedDate: came, pwdRfiDueDate: due, pwdRfiSubmittedDate: answered } = c;
  if (came && came > today) out.push({ ruleId: "V-PWDRFI-01", field: "pwdRfiReceivedDate", message: "The day the request came can't be ahead of today." });
  if (came && due && due < came) out.push({ ruleId: "V-PWDRFI-02", field: "pwdRfiDueDate", message: "The due date can't be before the day the request came." });
  if (answered && answered > today) out.push({ ruleId: "V-PWDRFI-03", field: "pwdRfiSubmittedDate", message: "The day it was answered can't be ahead of today." });
  else if (came && answered && answered < came) out.push({ ruleId: "V-PWDRFI-03", field: "pwdRfiSubmittedDate", message: "It can't be answered before it came." });
  return out;
}
