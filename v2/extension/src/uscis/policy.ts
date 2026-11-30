/**
 * The Privacy Policy's line for USCIS account reading, word for word as drafted for the owner's approval
 * (.planning M-extension-reading-policy-draft.md). The extension page shows it only once USCIS_READING_ENABLED is on,
 * which waits for that approval; until then the page says the account is never read, which is true of what ships.
 */
export const USCIS_READING_PRIVACY_LINE =
  "If you turn on USCIS account reading in our Chrome extension, it reads the case information your browser receives while you're signed in to your own USCIS account, and checks it again about once a day while you're still signed in. It never sees or stores your password, and it never signs in for you. Before anything leaves your browser, it removes your name, A-Number, date of birth and address. What's left (your receipt numbers, forms, statuses and their dates) is saved to your account, so we can show your timeline and email you when something changes. You can turn it off, or delete what it saved, in Settings at any time.";
