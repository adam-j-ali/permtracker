/**
 * Where one case is, for setting its account updates beside other people's (`/api/updates?nearest=1`): the furthest
 * along USCIS filing still waiting, the day it was filed, its updates, and the office and category the groups are cut by.
 * An asylum case never asks. Pure.
 */
import { updateCategory, type UpdatesAt, type UpdateStage } from "@/lib/updateFigures";
import type { AccountUpdateLine, UpdatesByField } from "@/lib/uscis/accountUpdates";
import { daysBetween } from "@convex/lib/time";

/** The forms a filing can be waiting on, the furthest along first, with the receipts whose updates count with it. */
const FILINGS: readonly { form: string; prefix: string; fields: readonly (keyof UpdatesByField)[] }[] = [
  { form: "I-485", prefix: "i485", fields: ["i485ReceiptNumber", "i485jReceiptNumber", "eadReceiptNumber", "apReceiptNumber"] },
  { form: "I-140", prefix: "i140", fields: ["i140ReceiptNumber"] },
  { form: "I-130", prefix: "i130", fields: ["i130ReceiptNumber"] },
  { form: "N-400", prefix: "n400", fields: ["n400ReceiptNumber"] },
  { form: "I-751", prefix: "i751", fields: ["i751ReceiptNumber"] },
  { form: "I-821", prefix: "i821", fields: ["i821ReceiptNumber"] },
  { form: "I-821D", prefix: "i821d", fields: ["i821dReceiptNumber"] },
];

export interface UpdatesPoint {
  at: UpdatesAt;
  filedOn: string;
  /** Days from the filing to today. */
  days: number;
  /** The filing's updates, newest first. */
  lines: readonly AccountUpdateLine[];
  /** The steps the case already dates, so none is shown as still to come. */
  reached: ReadonlySet<UpdateStage>;
}

const text = (c: Record<string, unknown>, field: string): string | null => (typeof c[field] === "string" && c[field] ? (c[field] as string) : null);

/** The case's point, or null: asylum, a sample case, or no filing with USCIS that's still waiting. */
export function updatesPoint(c: Record<string, unknown>, byField: UpdatesByField, today: string): UpdatesPoint | null {
  if (c.caseBasis === "asylum" || c.isSample === true) return null;
  for (const { form, prefix, fields } of FILINGS) {
    const filedOn = text(c, `${prefix}FilingDate`) ?? text(c, `${prefix}ReceiptDate`);
    if (!filedOn || filedOn > today || text(c, `${prefix}ApprovalDate`) || text(c, `${prefix}DenialDate`)) continue;
    const happened = (field: string) => (text(c, field) ?? "9999") <= today;
    const reached = new Set<UpdateStage>(["filed"]);
    if (happened(`${prefix}BiometricsDate`)) reached.add("biometrics");
    if (happened(`${prefix}InterviewDate`)) reached.add("interview");
    if (form === "I-485") {
      if (happened("i485TransferDate")) reached.add("transfer");
      if (happened("eadApprovalDate")) reached.add("ead");
    }
    const at: UpdatesAt = { form };
    const office = form === "I-485" ? text(c, "i485FieldOffice") : null;
    const category = c.caseBasis === "family" ? undefined : updateCategory(text(c, "ebCategory") ?? text(c, "i140Category"));
    if (office) at.office = office;
    if (category) at.category = category;
    const lines = fields.flatMap((f) => byField[f] ?? []).sort((a, b) => b.on.localeCompare(a.on));
    return { at, filedOn, days: daysBetween(filedOn, today), lines, reached };
  }
  return null;
}
