/**
 * What our receipt sample says about the people who filed the same form in the same month, handed whole to a page so the
 * browser picks the reader's own month: how many are decided now, and how many will be in the months ahead where that
 * sum holds (monthAhead.ts). The page asks for nothing with a reader's date in it.
 */
import { outlookSet, type OutlookSet } from "@/lib/monthAhead";
import { decidedShares } from "@/lib/monthFollow";
import type { OpenOddsDoc } from "@/lib/openOdds";
import { formPage } from "@/lib/uscisForms";
import { formMonthPath } from "@/lib/uscisMonthShare";
import { N400_OFFICES_PATH } from "@/lib/uscisOffices";
import type { SampleMonthsDoc } from "@/lib/uscisSample";

/** How many of the people who filed in each month are decided now, by form ("64%"), and the day it was counted. */
export interface FiledWithYou {
  asOf: string;
  forms: Readonly<Record<string, FiledForm>>;
}

export interface FiledForm {
  shares: Readonly<Record<string, string>>;
  /** A month's own page, with "{month}" in it. */
  monthHref: string;
  /** Where a field office's own line is estimated, for a form that has one. */
  officesHref?: string;
}

/** How far back a receipt date finds its month's decided share: older cases are nearly all decided or long past asking. */
const SHARE_MONTHS = 48;

/** Only forms with a page of their own: that page is where a month's answer opens. */
export function filedWithYouOf(sample: SampleMonthsDoc | null, forms: readonly string[]): FiledWithYou | null {
  if (!sample) return null;
  return {
    asOf: sample.as_of,
    forms: Object.fromEntries(
      forms.flatMap((form) => {
        const page = formPage(form.toLowerCase());
        const shares = page ? decidedShares(sample, form, SHARE_MONTHS) : null;
        if (!page || !shares?.size) return [];
        const officesHref = form === "N-400" ? N400_OFFICES_PATH : undefined;
        return [[form, { shares: Object.fromEntries(shares), monthHref: formMonthPath(page.slug, "{month}"), officesHref }]];
      }),
    ),
  };
}

/** The months ahead by form, for the forms whose sum holds. */
export const outlooksOf = (odds: OpenOddsDoc | null, sample: SampleMonthsDoc | null, forms: readonly string[]): Record<string, OutlookSet> =>
  Object.fromEntries(forms.flatMap((form) => {
    const outlooks = outlookSet(odds, sample, form);
    return outlooks.all || outlooks.byKind ? [[form, outlooks]] : [];
  }));
