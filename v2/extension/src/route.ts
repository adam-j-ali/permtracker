/**
 * What a person typed into the popup's box, and which lookup answers it. Every rule is the site's own, imported from
 * where the site keeps it, so the popup and the site's search box can never read the same text two ways:
 *
 * - a DOL case number (PERM, wage request, LCA, H-2A, H-2B, CW-1): `normaliseRecordCaseNumber`, the rule the case
 *   page and the API use;
 * - a USCIS receipt: `normaliseReceipt` and `decodeReceipt`, the receipt lookup's own; a half-typed or mistyped one
 *   gets the lookup box's own sentence (`describeTypedReceipt`), an A-number its own;
 * - a receipt block, online or paper: `blockFromInput`, the block pages' rule;
 * - words with "immigration court" in them ("Miami immigration court"): that court's figures;
 * - anything else of 2 to 120 characters: an employer's name, for the employer lookup.
 */
import { normaliseRecordCaseNumber, type FlagProgram } from "../../src/lib/flagCaseNumber";
import { decodeReceipt, describeTypedReceipt, looksLikeReceipt, readPartialReceipt, type DecodedReceipt } from "../../src/lib/uscis/receipt";
import { blockFromInput } from "../../src/lib/uscisSample";

export type Routed =
  | { kind: "empty" }
  | { kind: "case"; number: string; program: FlagProgram }
  | { kind: "receipt"; receipt: string; decoded: DecodedReceipt; block: string | null }
  | { kind: "block"; block: string }
  | { kind: "court"; name: string }
  | { kind: "employer"; name: string }
  | { kind: "invalid"; message: string };

export function routeQuery(input: string): Routed {
  const text = input.replace(/\s+/g, " ").trim();
  if (text === "") return { kind: "empty" };
  if (text.length > 120) return { kind: "invalid", message: "That's longer than any case number or employer name." };

  const ref = text.length <= 40 ? normaliseRecordCaseNumber(text) : null;
  if (ref) return { kind: "case", number: ref.caseNumber, program: ref.program };

  const decoded = decodeReceipt(text);
  if (decoded) return { kind: "receipt", receipt: decoded.receipt, decoded, block: blockFromInput(decoded.receipt) };
  // A block typed on its own ("IOE09366"); a whole online receipt was answered just above.
  const block = blockFromInput(text);
  if (block) return { kind: "block", block };

  // Receipt-shaped but wrong, or an A-number: the lookup box's own sentence, never an employer search for it.
  if (readPartialReceipt(text).otherKind === "a-number" || looksLikeReceipt(text)) {
    const said = describeTypedReceipt(text);
    return { kind: "invalid", message: said?.text ?? "That isn't a receipt number: three letters, then ten digits." };
  }
  if (/^[A-Z]{1,4}-\d/i.test(text)) {
    return { kind: "invalid", message: "That isn't the shape of a DOL case number. PERM numbers look like G-100-26045-123456." };
  }
  // The place alone goes on, so "immigration court" by itself is told to name one.
  if (/\bimmigration courts?\b/i.test(text)) {
    const name = text.replace(/\b(?:the )?immigration courts?\b/gi, " ").replace(/^\s*(?:in|at|of)\s|\s(?:in|at|of)\s*$/gi, " ").replace(/\s+/g, " ").trim();
    if (!/\p{L}{2}/u.test(name) || name.length > 80) return { kind: "invalid", message: "Name the court's city, such as Miami immigration court." };
    return { kind: "court", name };
  }
  if (text.length < 2) return { kind: "invalid", message: "Type at least two letters of the employer's name." };
  return { kind: "employer", name: text };
}
