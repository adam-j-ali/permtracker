/**
 * Whether an account that manages cases hears DOL's and USCIS's changes to them in one email a day
 * (convex/caseDayEmail.ts): the default for a new one, the "Once a day" choice in Settings, and the day's email itself.
 * The Privacy Policy's account information prints its sentence from this same switch, and the site carries it before
 * Convex does. Off, every account's case updates go as they did.
 */
export const FIRM_DAY_EMAIL_ON: boolean = true;
