/**
 * Case numbers given as a list (Dec 2 2026): pasted into a search box, or the master search's `numbers` filter.
 *
 * OWNS: finding every DOL case number and USCIS receipt in pasted text, in the order pasted and each once, a case
 * number in the dashed form DOL prints and a receipt as USCIS prints it (Dec 9 2026: the search lists the receipts our
 * sample checked, too); how many one list holds; and when a typed line is a list at all. A list splits where the alert form's pasted lists split (caseList.ts
 * LIST_SEPARATORS), and each piece is read by the rules every case-number box reads (tidyCaseNumber through
 * normaliseRecordCaseNumber, and watchableReceipt), so a number the lookup box opens is one a list finds. The search
 * reads the older shapes the case page opens (A-23043-00641, I-07135-3458699) where the alerts, which watch only cases
 * that can still change, don't. Pure, so the boxes, the /find route, the search's address and the tests read one rule.
 */
import { LIST_SEPARATORS } from "@/lib/caseList";
import { normaliseRecordCaseNumber } from "@/lib/flagCaseNumber";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";
import { watchableReceipt } from "@convex/lib/uscisWatch";

/** The most case numbers one list searches; the rest are named and left out (query.ts parseSearch). */
export const NUMBERS_MAX = 200;
/**
 * The longest list read: room for NUMBERS_MAX numbers with their separators and a little more, cut before anything
 * walks the text. The homepage box takes a line this long (FindBox), so a pasted list reaches the route whole.
 */
export const NUMBERS_TEXT_MAX = NUMBERS_MAX * 30;
/** The fewest case numbers that make a typed line a list. */
export const BATCH_MIN = 2;

/** A digit followed by a letter: where two numbers met when a paste lost the line break between them. */
const RUN_TOGETHER = /(\d)([A-Za-z])/g;
/**
 * A piece someone meant as a number: a short prefix of letters, then six or more digits and dashes ("G-100-2612-86895",
 * a digit short). Words, row numbers and dates don't look like this, so a list sent on from a box names only these.
 */
const MEANT = /^[A-Z][A-Z-]{0,4}\d[\d-]{5,}$/;
/** The longest piece of a list shown back in words. */
const SHOWN_MAX = 40;

export interface ReadNumbers {
  /** The case numbers, normalised, in the order given, each once. */
  numbers: string[];
  /** USCIS receipts, normalised, each once. */
  receipts: string[];
  /** The case numbers and the receipts together, in the order given, each once: the list a search reads. */
  listed: string[];
  /** Every other piece, as given (cut to 40 characters), each once. */
  unread: string[];
  /** The text ran past NUMBERS_TEXT_MAX, and the rest wasn't read. */
  cut: boolean;
}

/** Every piece of a list, the case numbers among them: what's read, what's set aside, and whether the end was cut. */
export function readNumbers(text: string): ReadNumbers {
  const cut = text.length > NUMBERS_TEXT_MAX;
  // Spaces, tabs, line breaks, commas, semicolons, quotes and brackets, any mix of them, separate the pieces.
  const pieces = text.slice(0, NUMBERS_TEXT_MAX).replace(RUN_TOGETHER, "$1 $2").split(LIST_SEPARATORS).filter(Boolean);
  const out: ReadNumbers = { numbers: [], receipts: [], listed: [], unread: [], cut };
  const once = (list: string[], v: string) => {
    if (!list.includes(v)) list.push(v);
  };
  for (const piece of pieces) {
    const ref = normaliseRecordCaseNumber(piece);
    if (ref) {
      once(out.numbers, ref.caseNumber);
      once(out.listed, ref.caseNumber);
      continue;
    }
    const receipt = watchableReceipt(piece);
    if (receipt) {
      once(out.receipts, receipt);
      once(out.listed, receipt);
    } else once(out.unread, piece.slice(0, SHOWN_MAX));
  }
  return out;
}

/** Every case number in pasted text, in the order pasted, each once, in DOL's dashed form. USCIS receipts aren't. */
export function caseNumbersIn(line: string): string[] {
  return readNumbers(line).numbers;
}

/**
 * The case numbers and receipts when a typed line is a list of them (BATCH_MIN or more, of either kind), else null:
 * the search box sends a list as the `numbers` filter. Every one found is kept, past NUMBERS_MAX, so the search names
 * the ones it leaves out.
 */
export function batchOf(line: string): string[] | null {
  const { listed } = readNumbers(line);
  return listed.length >= BATCH_MIN ? listed : null;
}

/**
 * The `numbers` value a typed list is sent with, or null when the line isn't a list: its case numbers and receipts in
 * the order given, then the pieces meant as numbers that aren't any, so the search names each one it leaves out.
 * Words around the numbers ("Case number:"), row numbers and dates stay behind.
 */
export function batchParam(line: string): string | null {
  const read = readNumbers(line);
  if (read.listed.length < BATCH_MIN) return null;
  const mistyped = read.unread.filter((piece) => MEANT.test(tidyCaseNumber(piece)));
  return [...read.listed, ...mistyped].join(",");
}
