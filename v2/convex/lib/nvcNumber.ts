/** The State Department's case number, on its own so a page script can read it alone. */
export const NVC_NUMBER_ASK = "An NVC case number is three letters and ten digits, like MBA2026123456.";

/** A number as typed or pasted ("mba 2026-123456"), in capitals with nothing between. */
export const tidyNvcCaseNumber = (value: string): string => value.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** The National Visa Center's case number: the post's three letters, then ten digits. */
export function isNvcCaseNumber(value: string): boolean {
  return /^[A-Z]{3}\d{10}$/.test(value);
}
