/**
 * Which filing months USCIS is approving now, form by form, packed for the picker under the receipt box
 * (ApprovedNow.tsx). Every figure is `whoseTurn`'s, so the card and the form's own page can't disagree.
 */
import { FORM_PAGES } from "@/lib/uscisForms";
import { FILED_BARS, WHOSE_TURN_ID, whoseTurn, type MonthSoFarDoc } from "@/lib/uscisMonthPace";
import type { MonthForm } from "@convex/lib/monthAlerts";
import { shiftMonth } from "@convex/lib/months";

/** The forms most receipts belong to, in the order the picker offers them; each has its own page of these figures. */
export const APPROVED_NOW_FORMS = ["I-485", "I-130", "I-140", "I-765", "I-131"] as const satisfies readonly MonthForm[];

export interface ApprovedNowForm {
  form: string;
  /** The same months in full, on the form's own page. */
  href: string;
  /** Half the approved cases were filed in this month or later. */
  half: string;
  counted: number;
  /** [filing month, approved, share] for each of the newest months, oldest first; a month with none is a zero. */
  months: [string, number, string][];
  older: { before: string; share: string } | null;
}

export function approvedNow(doc: MonthSoFarDoc | null): ApprovedNowForm[] {
  return APPROVED_NOW_FORMS.flatMap((form) => {
    const turn = whoseTurn(doc, form);
    const page = FORM_PAGES.find((p) => p.form === form);
    if (!doc || !turn || !page) return [];
    const got = new Map(turn.months.map((m) => [m.month, m]));
    return [
      {
        form,
        href: `/uscis-decisions/${page.slug}#${WHOSE_TURN_ID}`,
        half: turn.half,
        counted: turn.counted,
        months: Array.from({ length: FILED_BARS }, (_, i): [string, number, string] => {
          const month = shiftMonth(doc.month, i + 1 - FILED_BARS);
          return [month, got.get(month)?.approved ?? 0, got.get(month)?.share ?? "none"];
        }),
        older: turn.older ? { before: turn.older.before, share: turn.older.share } : null,
      },
    ];
  });
}
