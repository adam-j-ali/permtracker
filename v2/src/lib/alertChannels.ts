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
export const TELEGRAM_ON = true;

/**
 * Three alerts that went by email only, now also as a browser notification and a Telegram message, each on only while
 * the Privacy Policy describes it (section 10 and its Telegram part; policy-covers-switches.test.ts holds each to its
 * text). Off, nothing new is sent on those channels and the new forms show no choice; stop always works.
 *
 * - MATCH_CHANNELS_ON: a PERM case that may follow a wage request the browser or chat follows
 *   (convex/lib/pipelineMatch.ts). The follow of a PERM job's wage request then stays open after DOL issues the wage,
 *   telling no status, until the wage determination expires.
 * - QUEUE_CHANNELS_ON: DOL's queue reaching the month someone filed (convex/queueAlerts.ts).
 * - EMPLOYER_CHANNELS_ON: DOL moving cases for one employer (convex/employerAlerts.ts).
 */
export const MATCH_CHANNELS_ON = true;
export const QUEUE_CHANNELS_ON = true;
export const EMPLOYER_CHANNELS_ON = true;

/**
 * A browser notification for a followed filing month, a followed USCIS posted time and followed policy changes
 * (convex/followPushAlerts.ts): a new use of a browser's push subscription, on only once the Privacy Policy names it.
 */
export const FOLLOW_PUSH_ON: boolean = false;

/**
 * The next-step alert for the seasonal programs (src/lib/stepAfter.ts): the H-2B or CW-1 application that may follow a
 * wage request someone follows, and the H-2A application filed on a job order. By email, browser, Telegram and in the
 * app, on the PERM match's own channels and limits. A new use of what someone follows, so it's on only while the
 * Privacy Policy describes it, on the terms the switches above keep.
 */
export const SEASONAL_MATCHES_OPEN: boolean = true;

/**
 * The five rating buttons under a Telegram decision message, and the taps on them kept beside the email ratings
 * (convex/alertRatings.ts `saveTelegramRating`: the kind of alert, the score, the day and the tap's time, no chat ID,
 * no name, no case). A new use of a Telegram tap, so it's on only while the Privacy Policy's Telegram part describes
 * it (policy-covers-switches.test.ts holds the sentence), and only while the email's own rating row is on
 * (`ratingsOn`). Off, a decision still opens with its congratulations, its next steps and the review ask; a tap on an
 * old button gets no answer.
 */
export const TELEGRAM_RATINGS_ON = true;

/** Where Telegram alerts stop, said the same in Settings and on /prefs (convex/lib/mailPages.ts) while the switch is on. */
export const TELEGRAM_STOP_LINE =
  "Telegram alerts belong to the chat with our bot, not to an email address, so they aren't listed here. Send /stop in that chat to stop every one.";
