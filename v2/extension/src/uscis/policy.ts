/**
 * The Privacy Policy's lines for the extension, word for word as approved (Nov 29 2026). The privacy page and the
 * /extension page print these constants, so the two can't drift. The reading line's refresh is the build's
 * (reading.ts): when the person opens their account, or within LIVE_WINDOW (two hours) of their own visit, never more
 * often than REFRESH_EVERY (four hours); extension/__tests__/uscisReading.test.ts holds the numbers to the words.
 */
export const USCIS_READING_PRIVACY_LINE =
  "If you turn on USCIS account reading in our Chrome extension, it reads the case information your browser receives while you're signed in to your own USCIS account, and reads it again when you open your account, or within two hours of your own visit, no more than once every four hours. It never sees or stores your password, and it never signs in for you. Before anything leaves your browser, it removes your name, A-Number, date of birth and address. What's left (your receipt numbers, forms, statuses and their dates) is saved to your account, so we can show your timeline and email you when something changes. You can turn it off, or delete what it saved, in Settings at any time.";

/** What a signed-in extension leaves on our side (convex/lib/extensionLink.ts SESSION_DAYS). */
export const EXTENSION_TOKEN_PRIVACY_LINE =
  "If you sign in to our Chrome extension, we keep a fingerprint of that browser's sign-in token (its SHA-256 hash), the extension it went to and when it stops, until you sign out or 180 days pass.";
