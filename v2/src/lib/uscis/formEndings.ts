/**
 * How the cases our USCIS sample holds have ended, form by form: each case at its newest status, added up over every
 * receipt month of the stored month figures (`uscis_sample_months`). Counts, never a rate: some months are checked far
 * more fully than others, so a share of the pooled counts would lean toward them.
 */
import { deniedShareOfDecisions } from "@convex/lib/approval";
import { formFigure, type SampleGroup, type SampleMonthsDoc } from "@convex/lib/sampleMonths";

export interface FormEndings {
  form: string;
  counted: number;
  approved: number;
  /** Null where the status words don't show a denial (`denialsUnseen`): a handful would read as "almost never denied". */
  denied: number | null;
  /** Withdrawn or closed. */
  other: number;
  /** Revoked, or ended for everyone at once: a TPS case whose country's designation was terminated. */
  revoked: number;
  /** The first and last receipt month those came from, "YYYY-MM". USCIS prints no day on a designation's end. */
  revokedFiled?: { from: string; to: string };
  /** Still waiting, or waiting on an evidence request. */
  open: number;
}

/** A form with fewer cases than this is left to the "Other forms" row. */
export const FORM_ENDINGS_FLOOR = 100;

/** Forms people follow here, listed whatever their count, with what to say when the sample holds none. */
export const FORM_ENDINGS_ALWAYS = ["I-821", "I-589"] as const;

export const OTHER_FORMS = "Other forms";

/** Decided cases a form needs before an all but empty denied count says something about the status words. */
const DECIDED_TO_JUDGE = 1000;
/** Below one denial in a thousand decided cases, the words aren't naming them: USCIS's lowest yearly share is near one in a hundred. */
const DENIED_SEEN_SHARE = 0.001;

/** Whether USCIS's Case Status leaves a form's denials unnamed, as it does the N-600's: thousands approved and next to none denied. */
const denialsUnseen = (approved: number, denied: number) =>
  approved + denied >= DECIDED_TO_JUDGE && (deniedShareOfDecisions(approved, denied) ?? 0) < DENIED_SEEN_SHARE;

function tally(doc: SampleMonthsDoc, form: string): FormEndings & { denied: number } {
  const row = { form, counted: 0, approved: 0, denied: 0, other: 0, revoked: 0, open: 0 };
  const revokedMonths: string[] = [];
  for (const [received, month] of Object.entries(doc.by_month).sort(([a], [b]) => a.localeCompare(b))) {
    const f = formFigure(month, form);
    if (!f) continue;
    const n = (g: SampleGroup) => Number(f.groups[g]?.count ?? 0);
    row.approved += n("approved");
    row.denied += n("denied");
    row.other += n("withdrawn") + n("closed");
    row.revoked += n("revoked");
    if (n("revoked") > 0) revokedMonths.push(received);
    row.open += n("waiting") + n("rfe");
  }
  row.counted = row.approved + row.denied + row.other + row.revoked + row.open;
  return revokedMonths.length ? { ...row, revokedFiled: { from: revokedMonths[0]!, to: revokedMonths.at(-1)! } } : row;
}

const shown = (row: FormEndings & { denied: number }): FormEndings => ({ ...row, denied: denialsUnseen(row.approved, row.denied) ? null : row.denied });

/** Enough cases to show a form's own row. */
const listed = (r: FormEndings) => r.counted >= FORM_ENDINGS_FLOOR || (r.counted > 0 && (FORM_ENDINGS_ALWAYS as readonly string[]).includes(r.form));

/**
 * One form's own row for its tracker, or null when the sample holds too few of its cases for one. Also null when not
 * one is approved: some forms' approvals never reach the month figures (I-290B, I-360, N-336), and "0 are approved"
 * would sit under a road that shows approvals.
 */
export function formEndingsOf(doc: SampleMonthsDoc, form: string): FormEndings | null {
  const row = tally(doc, form);
  return listed(row) && row.approved > 0 ? shown(row) : null;
}

export function formEndings(doc: SampleMonthsDoc): { rows: FormEndings[]; without: string[] } {
  const forms = new Set(Object.values(doc.by_month).flatMap((m) => Object.keys(m).filter((k) => !k.startsWith("_"))));
  const all = [...forms].map((form) => tally(doc, form));
  const rows = all.filter(listed).sort((a, b) => b.counted - a.counted || a.form.localeCompare(b.form)).map(shown);
  const rest = all.filter((r) => !listed(r) && r.counted > 0);
  if (rest.length) {
    rows.push(
      rest.reduce(
        (t, r) => ({ ...t, counted: t.counted + r.counted, approved: t.approved + r.approved, denied: t.denied + r.denied, other: t.other + r.other, revoked: t.revoked + r.revoked, open: t.open + r.open }),
        { form: OTHER_FORMS, counted: 0, approved: 0, denied: 0, other: 0, revoked: 0, open: 0 },
      ),
    );
  }
  return { rows, without: FORM_ENDINGS_ALWAYS.filter((f) => !rows.some((r) => r.form === f)) };
}
