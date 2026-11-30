/**
 * A typed receipt's last status in the popup, for a signed-in browser: the switch, and the privacy words that ship
 * with it.
 *
 * `TYPED_RECEIPT_STATUS_ENABLED` turns it on in three places at once: the popup (lookups.ts asks
 * POST /api/extension/receipt), the site's route (which answers 404 while it's off) and the /extension page's privacy
 * list (which reads it to pick its line). It stays false until the owner approves `TYPED_RECEIPT_PRIVACY_LINE`,
 * because the line it replaces says a receipt typed in the popup isn't added to our sample's checks, and with the
 * switch on it is.
 *
 * The limit in the line is the one Convex holds each account to (EXTENSION_RECEIPTS_PER_ACCOUNT in
 * convex/lib/alertBudgets.ts); a test holds the two equal.
 */
export const TYPED_RECEIPT_STATUS_ENABLED = false;

/** /extension#privacy, "A typed receipt", while the switch is off: what ships today. */
export const TYPED_RECEIPT_PRIVACY_LINE_OFF =
  "Answered from the number itself and its block's figures. Unlike one typed on the receipt lookup page, it isn't added to our sample's checks.";

/** /extension#privacy, "A typed receipt", once the switch is on. Waits for the owner's yes. */
export const TYPED_RECEIPT_PRIVACY_LINE =
  "Signed out, it's answered from the number itself and its block's figures. Signed in, the popup also shows the last status our sample saw for it. The number then joins our sample's checks the way one typed on the receipt lookup page does, with nothing tying it to your account. To hold each account to 50 receipt lookups a day, we keep a count of them for 24 hours.";
