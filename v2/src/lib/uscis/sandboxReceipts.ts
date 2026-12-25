/**
 * Which numbers may be sent to USCIS's sandbox (its test system, where every case is made up).
 *
 * The sandbox holds only USCIS's own staging numbers, and nobody's real receipt number is ever sent there. Both shapes
 * below name a day that doesn't exist, so neither can be a number USCIS issued: "9999..." reads as fiscal year 1999,
 * day 99x, and "00000..." as fiscal year 2000, day 000. Online numbers (IOE) count up with no date in them, so any of
 * them could be somebody's, and none is allowed.
 */
export const SANDBOX_KNOWN_RECEIPT = "EAC9999103403";

/**
 * A number the sandbox has no case for, for the error answer: 404 in the daily check since Nov 9 2026, when another one
 * used for this began answering as a made-up case.
 */
export const SANDBOX_UNKNOWN_RECEIPT = "EAC0000000001";

const STAGING = /^(?!IOE)[A-Z]{3}(?:9999\d{6}|00000\d{5})$/;

/** True only for a number that can't be a real receipt. */
export function isStagingReceipt(receipt: string): boolean {
  return receipt.length === 13 && STAGING.test(receipt);
}

/** A receipt as a log may hold it: its three letters and its last two characters. */
export function maskReceipt(receipt: string): string {
  const r = receipt.trim();
  return r.length === 13 ? `${r.slice(0, 3)}********${r.slice(-2)}` : "(hidden)";
}
