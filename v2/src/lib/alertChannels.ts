/**
 * Which ways an alert can reach someone besides email, and the switch for each.
 *
 * Browser notifications for a USCIS receipt and for a receipt block (convex/uscisPushAlerts.ts,
 * convex/blockPushAlerts.ts) start a new use of a browser's push subscription, so they stay off until the Privacy
 * Policy describes them. Turning this on is one commit: this line and the policy's sentences together
 * (src/lib/__tests__/policy-covers-switches.test.ts fails a switch that's on without its text). Off, the forms show
 * no choice and the subscribe routes refuse; the stop routes always work, so nobody is ever left without a way out.
 */
export const USCIS_PUSH_ON = false;
