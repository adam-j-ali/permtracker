/** Each form's page here and its fee lines, from the site's own records, for the chooser's page and the API. */
import { FEE_GROUPS } from "./filingFees";
import { feeWords } from "./uscisFormFacts";

export type FormInfo = Record<string, { href: string; fee: readonly string[] }>;

export const FORM_INFO: FormInfo = Object.fromEntries(
  FEE_GROUPS.flatMap((g) => g.rows)
    .filter((r) => r.href)
    .map((r) => [
      r.form,
      { href: r.href!, fee: [...r.lines.map((l) => (l.what ? `${l.what}: ${feeWords(l)}.` : `${feeWords(l)}.`)), ...(r.plus ? [r.plus] : [])] },
    ]),
);
