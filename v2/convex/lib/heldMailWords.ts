/**
 * What the emails and the Telegram bot still say about IOE numbers. The site's own words changed on December 27 2026
 * (receiptWords.ts says why); an email's or the bot's change only once they're approved. Each export here stands in for
 * the site's word of the same meaning, named beside it. Once approved, its callers take the site's and this file goes.
 */
import { monthYear } from "./months";

/** The site's: RECEIPT_PREFIXES.IOE.name (src/lib/uscis/receipt.ts). */
export const HELD_IOE_OFFICE = "USCIS online filing (ELIS)";

/** The site's: COUNTED_CASES (src/lib/uscisMonthPace.ts). */
export const HELD_COUNTED_CASES = "the cases in our large sample of USCIS receipts, online and paper numbers alike";

/** The site's: withIoeNumbers (receiptWords.ts). */
export const heldIoeForms = (form: string): string => `online ${form}s`;

/** The site's: formMonthTitle (src/lib/uscisMonthShare.ts). */
export const heldMonthTitle = (form: string, month: string): string => `${form} cases filed online in ${monthYear(month) ?? month}`;
