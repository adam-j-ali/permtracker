import { formatMonth } from "@/lib/dolFormat";
import { readPartialReceipt, receiptProblemLine } from "@/lib/uscis/receipt";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";

/**
 * What the words in a lookup box are so far, read as they're typed: which agency's number, the month in it, and how many
 * digits are left. The case box lights the matching word under its field and says the reading above it, so a visitor
 * sees the number was understood before pressing anything. Nothing here decides where a search goes (`idOf` and the
 * /find route do), and nothing here leaves the browser.
 */
export type TypedKind = "perm" | "receipt" | "wage";

export interface TypedReading {
  /** Which of the box's own kinds it is; null for a number of another program, said in words alone. */
  kind: TypedKind | null;
  says: string;
}

/** DOL's numbers by their first letter and three digits (flagCaseNumber.ts maps a whole number to its program). */
const DOL_KINDS: readonly { at: RegExp; kind: TypedKind | null; name: string }[] = [
  { at: /^G-?100/, kind: "perm", name: "PERM case" },
  { at: /^P-?(?:100|20[0-3])/, kind: "wage", name: "Wage request" },
  { at: /^P-?400/, kind: "wage", name: "H-2B wage request" },
  { at: /^P-?500/, kind: "wage", name: "CW-1 wage request" },
  { at: /^I-?20[0-3]/, kind: null, name: "LCA, for an H-1B, H-1B1 or E-3 job" },
  { at: /^JO-?A-?300/, kind: null, name: "H-2A job order" },
  { at: /^H-?300/, kind: null, name: "H-2A application" },
  { at: /^H-?400/, kind: null, name: "H-2B application" },
  { at: /^C-?500/, kind: null, name: "CW-1 application" },
];
/** A PERM number from before June 2023: A, the year and day, then five digits. */
const OLDER_PERM = /^A-\d{5}-\d{0,5}$/;
/** The digits of a DOL number in today's form: three, five and six. */
const DOL_DIGITS = 14;

/** The month in a DOL number's year and day digits ("26125" is a day in May 2026), or null for an impossible one. */
function monthIn(digits: string): string | null {
  if (digits.length < 8) return null;
  const year = 2000 + Number(digits.slice(3, 5));
  const day = Number(digits.slice(5, 8));
  if (year < 2005 || day < 1 || day > 366) return null;
  const date = new Date(Date.UTC(year, 0, day));
  if (date.getUTCFullYear() !== year || date.getTime() > Date.now() + 86_400_000) return null;
  return formatMonth(date.toISOString().slice(0, 7));
}

/** Shorter than the receipt form's own line: here it sits over the field, on a phone too. */
const A_NUMBER_LINE = "That's an A-number, for a person. A receipt starts with three letters.";

const left = (n: number) => (n > 0 ? ` ${n} more ${n === 1 ? "digit" : "digits"}.` : "");

export function readTyped(text: string): TypedReading | null {
  const typed = text.trim().toUpperCase().replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s*-\s*/g, "-").replace(/\s+/g, "");
  if (typed.length < 4) return null;
  for (const k of DOL_KINDS) {
    if (!k.at.test(typed)) continue;
    // Anything after the number but digits and dashes is words ("H-300 employers"), or a pasted list.
    if (!/^(?:[A-Z]|JO-?A)-?[\d-]*$/.test(typed)) return null;
    const digits = typed.replace(/\D/g, "");
    if (digits.length > DOL_DIGITS) return null;
    const month = monthIn(digits);
    return { kind: k.kind, says: `${k.name}${month ? ` from ${month}` : ""}.${left(DOL_DIGITS - digits.length)}` };
  }
  if (OLDER_PERM.test(typed)) return { kind: "perm", says: `PERM case, in the older form.${left(10 - typed.replace(/\D/g, "").length)}` };
  const receipt = readPartialReceipt(typed);
  if (receipt.otherKind === "a-number") return { kind: null, says: A_NUMBER_LINE };
  // Three letters USCIS uses, then a digit: "DEC 5" and "MAY 2026" aren't one.
  if (!receipt.office || !/^[A-Z]{3}\*?\d/.test(typed)) return null;
  const problem = receiptProblemLine(receipt);
  if (problem) return { kind: "receipt", says: `USCIS receipt. ${problem}` };
  const from = receipt.prefix === "IOE" ? `, in ${IOE_SYSTEM}` : ` from the ${receipt.office.name}`;
  return { kind: "receipt", says: `USCIS receipt${from}.${left(receipt.remaining)}` };
}
