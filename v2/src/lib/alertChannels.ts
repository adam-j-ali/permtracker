/**
 * Which ways an alert can reach someone besides email, and the switch for each.
 *
 * Browser notifications for a USCIS receipt and for a receipt block (convex/uscisPushAlerts.ts,
 * convex/blockPushAlerts.ts) start a new use of a browser's push subscription, so they're on only while the Privacy
 * Policy describes them (section 10 and the receipt alerts part, since Nov 29 2026): this line and the policy's
 * sentences change together (src/lib/__tests__/policy-covers-switches.test.ts fails a switch that's on without its
 * text). Off, the forms show no choice and the subscribe routes refuse; the stop routes always work, so nobody is
 * ever left without a way out.
 */
export const USCIS_PUSH_ON = true;

/**
 * Telegram messages for an alert (convex/telegramAlerts.ts): a DOL case's status, a USCIS receipt's, a receipt
 * block's news and a visa bulletin line's move, sent by the site's bot to a chat the person starts from a one-time
 * link on the alert's form. It keeps a Telegram chat ID, so it stays off until the Privacy Policy describes it, like
 * the switch above: this line and the policy's sentences go in one commit. Off, the forms show no choice, the link
 * routes answer 404, the bot isn't set up and nothing is sent; /stop in a chat always works.
 *
 * The bot itself is the owner's to make (Telegram's @BotFather, free); its token goes in Convex as
 * TELEGRAM_BOT_TOKEN, and convex/telegramSetup.ts does the rest.
 */
export const TELEGRAM_ON = false;

/** Where Telegram alerts stop, said the same in Settings and on /prefs (convex/lib/mailPages.ts) while the switch is on. */
export const TELEGRAM_STOP_LINE =
  "Telegram alerts belong to the chat with our bot, not to an email address, so they aren't listed here. Send /stop in that chat to stop every one.";
