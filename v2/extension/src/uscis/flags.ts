/**
 * Reading a person's own USCIS account: the switches. Both off.
 *
 * `USCIS_READING_ENABLED` turns the whole feature on in this extension: the popup's card, the manifest's optional
 * access to the account's site, and the scripts that read it. It stays false until the owner approves the Privacy
 * Policy's line (.planning M-extension-reading-policy-draft.md); Convex's USCIS_ACCOUNT_READING must be "on" too, or
 * every save is refused. The site's /extension page reads this same switch for its privacy text.
 *
 * `USCIS_KEEP_ALIVE` is where a keep-alive would be switched, if the owner ever decides on one. Nothing reads it:
 * there is no keep-alive code anywhere in the extension, and a refresh never runs more than once every few hours, far
 * longer than a USCIS session lasts idle, so it can't hold one open.
 */
export const USCIS_READING_ENABLED = false;
export const USCIS_KEEP_ALIVE = false;

/** The person's USCIS online account. The extension asks for access here only when they turn reading on. */
export const USCIS_ACCOUNT_ORIGIN = "https://my.uscis.gov";
export const USCIS_MATCH = "https://my.uscis.gov/*";
/** Where the nudge's one click goes: the account's own front door, which signs the person in itself when it must. */
export const USCIS_ACCOUNT_HOME = "https://my.uscis.gov/";
