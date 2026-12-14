/**
 * A Telegram chat linked to a PERM Tracker account (convex/telegramAccount.ts): the switch, and the one-time code that
 * makes the link. Pure, so the action that makes a code, the webhook that reads one and their tests share it.
 *
 * The code is made in Settings by the signed-in person and sent by them from their own chat (a Start from the link, or
 * /link and the code typed), so a chat is linked only to the account that made the code, and only by the person whose
 * chat it is. It's never a password: ten characters of Crockford's base32 (no I, L, O or U, so a code read off a
 * screen can't be typed as another), about 10^15 values, alive 15 minutes, used once, a few tries a chat an hour, and
 * kept only as a keyed hash.
 */

/**
 * Linking a chat to an account keeps a new thing (which account a chat belongs to) and shows the account's road and
 * alerts in Telegram, so it's on only once the Privacy Policy describes it: the Convex setting TELEGRAM_ACCOUNT_LINK is
 * "on". Off, Settings shows no Connect, no code is made, /link and /mine say it isn't available, and the menu leaves
 * them out; /unlink and /stop always undo a link.
 */
export function telegramAccountLinkOn(): boolean {
  return process.env.TELEGRAM_ACCOUNT_LINK === "on";
}

export const ACCOUNT_CODE_LENGTH = 10;
/** A code's life. */
export const ACCOUNT_CODE_TTL_MS = 15 * 60 * 1000;
/** The start parameter's prefix: `t.me/<bot>?start=link_<code>` (Telegram allows A-Z, a-z, 0-9, _ and -). */
export const ACCOUNT_START_PREFIX = "link_";
/** The scope a code is hashed under (convex/lib/ipHash.ts, keyed by IP_HASH_SECRET). */
export const ACCOUNT_CODE_SCOPE = "telegram-account-code";

/** Crockford's base32: 32 symbols, so a random byte's low five bits pick one evenly. */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/** A new code from `random` (crypto.getRandomValues in the action that makes it). */
export function newAccountCode(random: (n: number) => Uint8Array): string {
  return Array.from(random(ACCOUNT_CODE_LENGTH), (b) => ALPHABET[b & 31]).join("");
}

/** A code as Settings shows it: two groups of five. */
export function shownAccountCode(code: string): string {
  return `${code.slice(0, 5)}-${code.slice(5)}`;
}

/**
 * A code as typed or carried by the link, in its stored shape: upper-cased, spaces and dashes dropped, and the letters
 * Crockford reads as digits (O as 0, I and L as 1) read so. Null for anything that can't be one.
 */
export function readAccountCode(text: string): string | null {
  if (typeof text !== "string" || text.length > 40) return null;
  const plain = text.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (plain.length !== ACCOUNT_CODE_LENGTH) return null;
  for (const ch of plain) if (!ALPHABET.includes(ch)) return null;
  return plain;
}
