/**
 * The Privacy Policy's lines for the extension, word for word as approved (Nov 29 2026; the reading line's middle Dec 9 2026, its shared timeline Dec 23 2026). The privacy page and the
 * /extension page print these constants, so the two can't drift. The reading line's refresh is the build's
 * (reading.ts): when the person opens their account, or within LIVE_WINDOW (two hours) of their own visit, never more
 * often than REFRESH_EVERY (four hours); extension/__tests__/uscisReading.test.ts holds the numbers to the words.
 */
export const USCIS_READING_PRIVACY_LINE =
  "If you turn on USCIS account reading in our Chrome extension, it reads the case information your browser receives while you're signed in to your own USCIS account, and reads it again when you open your account, or within two hours of your own visit, no more than once every four hours. If you also turn on Keep reading while the tab is closed, it asks your USCIS account for your cases every 10 minutes while Chrome is open, which keeps you signed in to USCIS. If USCIS signs you out anyway, it stops and tells you, and it starts again the next time you open your account. We keep whether it's on and whether you were signed in at its last check, so the site can show you. It never sees or stores your password, and it never signs in for you. With USCIS account reading on, the extension passes our server what your own USCIS account page receives, after removing your name, A-Number, date of birth, address and other identifying details in your browser. We keep only receipt numbers, forms, statuses, update codes and the dates and times USCIS updated each case, use them to show your cases, alert you to changes and, only if you tick the box for it, add their days, forms and codes to a timeline you share, including updates USCIS makes without a new notice, and discard the rest. For each case your USCIS account lists, the extension also reads that case's notices and its receipt details at the same times. It also reads USCIS's own estimate for each case: the days it gives and the step it says comes next. We also keep the type and date of each notice USCIS sent and the USCIS office holding the case, show the notices on that case's timeline, and fill in your I-485's field office when you haven't entered one. You can turn it off, or delete what it saved, in Settings at any time.";

/** What a signed-in extension leaves on our side (convex/lib/extensionLink.ts SESSION_DAYS). */
export const EXTENSION_TOKEN_PRIVACY_LINE =
  "If you sign in to our Chrome extension, we keep a fingerprint of that browser's sign-in token (its SHA-256 hash), the extension it went to and when it stops, until you sign out or 180 days pass.";

/** What a signed-in extension's case card shows beside the bulletin line, while PRIORITY_DATE_OUTSIDE_OPEN is on. */
export const EXTENSION_PRIORITY_PRIVACY_LINE =
  "When you sign in to the extension, a saved case also shows the priority date its visa bulletin line is counted from.";
