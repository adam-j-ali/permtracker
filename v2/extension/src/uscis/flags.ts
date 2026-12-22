/**
 * Reading a person's own USCIS account: the switches.
 *
 * `USCIS_READING_ENABLED` turns the whole feature on in this extension: the popup's card, the manifest's optional
 * access to the account's site, and the scripts that read it. On while the Privacy Policy carries its line (since
 * Nov 29 2026, uscis/policy.ts); Convex's USCIS_ACCOUNT_READING must be "on" too, or every save is refused, and the
 * person still turns it on themselves in the popup. The site's /extension page reads this same switch for its privacy
 * text.
 *
 * `USCIS_BACKGROUND_READING` builds in reading while the account's tab is closed (keepReading.ts): a check every ten
 * minutes that also keeps the person's USCIS session signed in, its own consent line and switch in the popup, a
 * notification when USCIS signs them out, and `notifications` as an optional permission. Off, none of it is in the
 * manifest or the popup and the service worker never starts the check. It goes on only with its Privacy Policy line
 * (extension/PRIVACY-CHANGE-DRAFT.md), in the same release; extension/__tests__/keepReading.test.ts fails a build
 * that has it on while the policy line doesn't describe it.
 */
export const USCIS_READING_ENABLED = true;
export const USCIS_BACKGROUND_READING = true;
/**
 * `USCIS_NOTICE_READING` builds in reading, for each case the account's own case service lists, two more addresses on
 * the account: the case's documents (each notice's type and date) and its receipt details (the office holding it),
 * src/lib/uscis/accountAddresses.ts. Off, neither is ever asked, and a documents answer the page itself receives is
 * dropped in the browser as before. It goes on only with its Privacy Policy line, in the same release:
 * extension/__tests__/caseAddresses.test.ts fails a build that has it on while the policy line doesn't describe it.
 */
export const USCIS_NOTICE_READING = true;
/**
 * `USCIS_ESTIMATE_READING` builds in reading, for each case the case service lists with its form, USCIS's own estimate:
 * the days it gives and the step it says comes next. Off, that address is never asked, and an estimate the page itself
 * receives is dropped in the browser. On only with its Privacy Policy line, in the same release (the same test), and
 * Convex keeps it only while its USCIS_ACCOUNT_ESTIMATE is "on".
 */
export const USCIS_ESTIMATE_READING = true;

/** The person's USCIS online account. The extension asks for access here only when they turn reading on. */
export const USCIS_ACCOUNT_ORIGIN = "https://my.uscis.gov";
export const USCIS_MATCH = "https://my.uscis.gov/*";
/** Where the nudge's one click goes: the account's own front door, which signs the person in itself when it must. */
export const USCIS_ACCOUNT_HOME = "https://my.uscis.gov/";
