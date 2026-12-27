/**
 * The button in an email that carries a one-time code: it opens the page that takes the code, with the code typed in.
 *
 * The code goes after the `#`, which no browser sends to a server, and the page takes it out of the address before
 * anything else runs (src/lib/auth/emailedCode.ts). The page never sends it by itself, so a mail scanner that opens the
 * link uses nothing up, and the link never says whose code it is.
 */
import { SITE_URL } from "./links";

/** What a code is for, as the link's `#` names it: a sign-in, a new password, or a new email for the account. */
export type CodeUse = "code" | "reset-code" | "email-code";

const PAGE: Record<CodeUse, string> = { code: "/login", "reset-code": "/reset-password", "email-code": "/settings" };

export const codeLink = (use: CodeUse, code: string): string => `${SITE_URL}${PAGE[use]}#${use}=${code}`;

/** A code opened from its email with a password that isn't the sign-up's, said alike for an address with no account. */
export const CODE_PASSWORD_WRONG = "That email and password don't match. Try again, or reset your password. After a lot of wrong tries, even the right one is refused for about 6 minutes.";
