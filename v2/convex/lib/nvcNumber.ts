/** The National Visa Center's case number: the post's three letters, then ten digits. On its own so a page script can read it alone. */
export function isNvcCaseNumber(value: string): boolean {
  return /^[A-Z]{3}\d{10}$/.test(value);
}
