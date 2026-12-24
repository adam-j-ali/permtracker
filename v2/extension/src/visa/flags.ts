/**
 * Reading the visa status page a person is looking at: the switch.
 *
 * `VISA_STATUS_READING` builds it in: the popup's card, the manifest's optional access to State's status site, and the
 * script that reads the result page. Off, none of it is in the manifest or the popup. It goes on only with its Privacy
 * Policy line (src/lib/__tests__/policy-covers-switches.test.ts); Convex's VISA_STATUS_OPEN must be "on" too, or every
 * save is refused, and the person still turns it on themselves in the popup.
 */
export const VISA_STATUS_READING = false;

export const VISA_ORIGIN = "https://ceac.state.gov";
/** What Chrome asks the person for. A host permission always covers the whole site; the script runs on VISA_PAGES alone. */
export const VISA_HOST = "https://ceac.state.gov/*";
/** The status page, in both spellings its links use; never the visa forms on the same site. */
export const VISA_PAGES = ["https://ceac.state.gov/CEACStatTracker/*", "https://ceac.state.gov/ceacstattracker/*"];
/** Where the popup's button goes: State's own form, for the person to fill in. */
export const VISA_STATUS_PAGE = "https://ceac.state.gov/CEACStatTracker/Status.aspx";
export const VISA_READ_MESSAGE = "pt-visa-read";
