/**
 * Every way connecting Google Calendar can stop, and what the settings page says about it. The two routes that send
 * people back (/api/google/connect and /callback) name one of these codes and nothing else: the page never shows words
 * from the address, or a link could put its own under our name.
 */
export const CONNECT_ERRORS = {
  access_denied: "You closed Google's page before allowing it, so nothing was connected.",
  missing_params: "Google sent you back without its answer. Try connecting again.",
  no_state_cookie: "Connecting took too long, so it was stopped to be safe. Try again.",
  state_mismatch: "Another try to connect was started after this one. Try again.",
  invalid_state: "That try to connect didn't match this browser. Try again.",
  user_mismatch: "You're signed in to a different account than the one that started this. Try again from this one.",
  no_user: "Sign in first, then connect your calendar.",
  no_refresh_token:
    "Google didn't give lasting access. Remove PERM Tracker at myaccount.google.com/connections, then connect again.",
  no_access_token: "Google didn't finish connecting. Try again.",
  token_exchange_failed: "Google didn't finish connecting. Try again in a minute.",
  oauth_init_failed: "Google's sign-in couldn't be opened. Try again in a minute.",
  not_set_up: "Google Calendar can't be connected right now. Email support@permtracker.app and we'll fix it.",
} as const;

export type ConnectError = keyof typeof CONNECT_ERRORS;

/** The settings page to send someone back to, with why. */
export const connectErrorPath = (code: ConnectError): string => `/settings?tab=calendar-sync&error=${code}`;

/** What the page says for a code in its address; a code it doesn't know gets the general words. */
export const connectErrorWords = (code: string): string =>
  Object.hasOwn(CONNECT_ERRORS, code) ? CONNECT_ERRORS[code as ConnectError] : CONNECT_ERRORS.token_exchange_failed;
