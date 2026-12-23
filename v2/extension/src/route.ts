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
 * - a USCIS form alone ("I-130"), a field office or service center ("Hartford field office"), a consulate ("Mumbai
 *   consulate"), a job's wage ("software developer wage in Austin") or a premium clock ("premium I-140"): the figures
 *   the Telegram bot gives for the same words. Each needs its own word, so an employer's name is never taken for one;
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
  | { kind: "figures"; about: "office" | "consulate" | "wages" | "premium"; words: string }
  | { kind: "employer"; name: string }
  | { kind: "invalid"; message: string };

/** What premium processing is sold for, with the day a clock began after it when one is typed. */
const PREMIUM_FOR = String.raw`(?:i-?(?:129|140|539|765)|niw|eb-?[123][abc]?|h-?[123][ab]?1?|[loreq]-?\d[ab]?|p-?\d|opt|stem(?: opt)?)(?: \d{4}-\d{2}-\d{2})?`;
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the fixed pattern above, never from what was typed
const PREMIUM_AFTER = new RegExp(`^premium(?: processing)?(?: for)?(?: an?)? (${PREMIUM_FOR})$`, "i");
// eslint-disable-next-line security/detect-non-literal-regexp -- built from the fixed pattern above, never from what was typed
const PREMIUM_BEFORE = new RegExp(`^(${PREMIUM_FOR}) premium(?: processing)?$`, "i");

/** The words of a figure asked for by name, or null: each kind needs its own word beside the name. */
function figuresAsked(text: string): Extract<Routed, { kind: "figures" }> | null {
  const as = (about: Extract<Routed, { kind: "figures" }>["about"], words: string | undefined) =>
    words ? ({ kind: "figures", about, words: words.trim() } as const) : null;
  const premium = PREMIUM_AFTER.exec(text) ?? PREMIUM_BEFORE.exec(text);
  if (premium) return as("premium", premium[1]);
  // A form number alone, or with "time": the time USCIS posts for it.
  // eslint-disable-next-line security/detect-unsafe-regex -- the box holds at most 120 characters (popup.html)
  const form = /^((?:I-\d{3}[A-Z]?)|(?:N-\d{3}))(?: (?:processing )?times?)?$/i.exec(text);
  if (form) return as("office", form[1]!.toUpperCase());
  if (/^(?:nebraska|texas|california|vermont|potomac) service center$|^national benefits center$/i.test(text)) return as("office", text);
  const office = /^(.+?) (?:uscis )?field office$/i.exec(text) ?? /^(?:uscis )?field office in (.+)$/i.exec(text);
  if (office) return as("office", office[1]);
  const post = /^(?:the )?(?:us )?(?:consulate|embassy) (?:in|at) (.+)$/i.exec(text) ?? /^(.+?) (?:us )?(?:consulate|embassy)$/i.exec(text);
  if (post) return as("consulate", post[1]);
  // eslint-disable-next-line security/detect-unsafe-regex -- the box holds at most 120 characters (popup.html)
  const wage = /^(?:prevailing )?wages? (?:levels? )?(?:for )?(?:an? )?(.+) in (.+)$/i.exec(text) ?? /^(.+?) (?:prevailing )?wages?(?: levels?)? in (.+)$/i.exec(text);
  if (wage) return as("wages", `${wage[1]} in ${wage[2]}`);
  return null;
}

export function routeQuery(input: string): Routed {
  const text = input.replace(/\s+/g, " ").trim();
  if (text === "") return { kind: "empty" };
  if (text.length > 120) return { kind: "invalid", message: "That's longer than any case number or employer name." };

  const figures = figuresAsked(text);
  if (figures) return figures;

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
