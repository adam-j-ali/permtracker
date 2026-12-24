/**
 * The last day to file the I-140 on a saved case's certified PERM, in one line, for the linked Telegram chat's /mine: the
 * day DOL printed when the case holds it, else certification + 179 (resolveEta9089ExpirationDate, over the one rule,
 * calculateI140FilingDeadline), as the reminders and the calendar count it. Once the day has passed it says so, and once
 * the I-140 is filed it says that instead.
 *
 * Closed until the Privacy Policy names it: the switch is the Convex env var FILING_DAY_OUTSIDE_OPEN, and an account from
 * before that text is asked first (savedFactUses.ts, `filingDayOutside`).
 */
import { resolveEta9089ExpirationDate } from "./derivedCalculations";
import { longDate } from "./months";
import { needsLaborCertification } from "./perm/greenCard";
import { i140Filed, withoutPlannedFilings, type FiledInput } from "./perm/filed";
import { isValidISODate } from "./dateValidation";

type FilingFacts = FiledInput & Parameters<typeof needsLaborCertification>[0] & { eta9089ExpirationDate?: string | null };

const day = (v: string | null | undefined): string | null => (v && isValidISODate(v) ? v : null);

/** The line, or null while the account's `allowed` is no, with no certification, or once the I-140 is decided. */
export function i140FilingDayLine(c: FilingFacts, today: string, allowed: boolean): string | null {
  const certified = day(c.eta9089CertificationDate);
  if (!allowed || !certified || certified > today || !needsLaborCertification(c)) return null;
  if (c.i140ApprovalDate || c.i140DenialDate) return null;
  if (i140Filed(withoutPlannedFilings(c, today))) {
    const filed = day(c.i140FilingDate);
    return filed && filed <= today ? `I-140 filed ${longDate(filed)}` : "I-140 filed";
  }
  const last = day(resolveEta9089ExpirationDate(certified, day(c.eta9089ExpirationDate)));
  if (!last) return null;
  if (last < today) return `The last day to file the I-140 was ${longDate(last)}, and it has passed. If the I-140 was filed, add the day on your case page.`;
  return last === today ? `Today, ${longDate(last)}, is the last day to file the I-140` : `Last day to file the I-140: ${longDate(last)}`;
}
