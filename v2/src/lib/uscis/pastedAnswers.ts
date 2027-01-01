/**
 * What a person hands the account reader, taken apart: one paste or several files, each holding one of USCIS's answers,
 * several, part of one, or none. Everything runs in the browser and nothing here reads what an answer says about the
 * person: it only finds where each answer starts and ends, the receipt and form its address or file name gives, and,
 * when there's nothing to read, why.
 *
 * People copy these answers off a phone's screen, out of a chat, out of a saved page or a downloaded file, so an answer
 * may come with words around it, curly quotes, HTML escapes, a missing first character or a missing end. Each of those
 * is read for what it holds, and a missing end is said (`cut`).
 */

/** One paste, or one file. */
export interface PasteSource {
  /** The file's name; null for the paste box. */
  name: string | null;
  text: string;
  /** The Eastern day a file was saved: what an estimate in it counts from. */
  on?: string;
  /** Why the file couldn't be read as text at all (src/lib/uscis/pastedFiles.ts). */
  problem?: PasteProblem;
}

/** One answer found in a source. */
export interface FoundAnswer {
  value: unknown;
  /** The receipt and form its address, or its file's name, gives: some answers name neither themselves. */
  receipt: string | null;
  form: string | null;
  /** Whether its end was missing, so the newest of what it holds may be missing too. */
  cut: boolean;
}

export interface SplitSource {
  answers: FoundAnswer[];
  /** What wasn't an answer, for the reader of copied lines. */
  rest: string;
}

/** Why nothing could be read from a source, or what to know about what was. */
export type PasteProblem =
  | "empty"
  | "signed-out"
  | "address"
  | "receipt"
  | "no-answer"
  | "no-estimate"
  | "cut"
  | "too-big"
  | "not-text"
  | "unopened"
  | "page"
  | "unreadable";

/** What each problem says, on every door that reads a paste: what happened, then what to do. */
export const PASTE_PROBLEM_LINE: Record<PasteProblem, string> = {
  empty: "There's nothing here. Open the USCIS page again, select all of the text there, and copy that.",
  "signed-out":
    "USCIS answered that you're signed out, so there's no case here. Sign in to your USCIS account, open the same address again in that browser, and copy what you see.",
  address:
    "That's the address, and the case is on the page behind that address. Open the page while you're signed in to USCIS, select all of the text there, and paste that here.",
  receipt: "That's only a receipt number. Paste what your USCIS account shows for that number, or look the number up in the USCIS case search.",
  "no-answer":
    "USCIS answered with nothing for that case. Check the receipt number in the address, and that the case is in the account you're signed in to.",
  "no-estimate": "USCIS gives no estimate for this case right now. Paste what the case page shows instead, and each update reads from there.",
  cut: "The end of this one is missing, so the newest updates may be too. Copy the whole page again to be sure.",
  "too-big": "That's far more than USCIS sends for a case, so nothing was read. Paste one case's answer, or choose that case's file.",
  "not-text": "That's a picture or a document, and this reads text. Paste the text itself, or choose the file USCIS's page downloaded.",
  unopened: "Your browser couldn't open the file. Choose the file again, or open the file and paste the text.",
  page: "That's the regular case page, and this needs the data behind that page. Under “get it from your USCIS account”, put in your receipt number, open Case updates, and copy all of what that page shows.",
  unreadable:
    "We couldn't find a case in that. Paste all of what the USCIS page shows, from the first { to the last }, or lines that each hold a date and a code.",
};

/** The most of one source that's read: a case's data runs to tens of thousands of characters, never millions. */
export const MAX_SOURCE = 1_000_000;
/** The most openings that turn out to be no answer, so a page of code can't hold the browser. */
const MAX_TRIES = 200;

const RECEIPT = /\b[A-Z]{3}\d{10}\b/;
/** The addresses USCIS's account answers at, with the receipt and, for the processing time, the form. */
const ADDRESS = /my\.uscis\.gov\/(?:account\/case-service\/api\/|secure-messaging\/api\/case-service\/)[^\s"'<>]*/gi;
const FORM_IN_ADDRESS = /\/cases\/((?:I|N|G)-?\d{2,3}[A-Z]?)\//i;

/** The receipt and form the last address in some text gives. */
function addressIn(text: string): { receipt: string | null; form: string | null } {
  const last = [...text.matchAll(ADDRESS)].at(-1)?.[0];
  if (!last) return { receipt: null, form: null };
  const form = FORM_IN_ADDRESS.exec(last)?.[1]?.toUpperCase().replace(/^([ING])(\d)/, "$1-$2") ?? null;
  return { receipt: RECEIPT.exec(last.toUpperCase())?.[0] ?? null, form };
}

const ENTITIES: Record<string, string> = { quot: '"', "#34": '"', "#x22": '"', amp: "&", lt: "<", gt: ">", "#39": "'", "#x27": "'", apos: "'", nbsp: " " };

/** The text as USCIS wrote it, as far as copying it can be undone: HTML escapes, curly quotes, odd spaces, a lost start. */
function restored(text: string): string {
  let t = text.replace(/^\uFEFF/, "").replace(/[\u00A0\u202F]/g, " ").replace(/[\u200B\u200E\u200F\u2060]/g, "");
  if (/&quot;|&#34;|&#x22;/i.test(t)) t = t.replace(/&(quot|#34|#x22|amp|lt|gt|#39|#x27|apos|nbsp);/gi, (_, e: string) => ENTITIES[e.toLowerCase()] ?? "");
  // A phone's notes and chats turn the quotes round every label into curly ones.
  if (/[{[,]\s*[“”„‟]/.test(t) || /^[“”„‟][A-Za-z_]+[“”„‟]\s*:/.test(t.trim())) t = t.replace(/[“”„‟]/g, '"');
  const start = t.trimStart();
  // Copied from its second or third character: `"data":{...}` or `data":{...}`.
  if (/^"[A-Za-z_]+"\s*:/.test(start)) return `{${start}`;
  if (/^[A-Za-z_]+"\s*:/.test(start)) return `{"${start}`;
  return t;
}

const CLOSER: Record<string, string> = { "{": "}", "[": "]" };

/**
 * Where the answer opening at `from` ends. Without an end, the text up to its last whole entry with what's still open
 * closed, so everything before the break is read.
 */
function endOf(text: string, from: number): { end: number } | { repaired: string } | null {
  const open: string[] = [];
  let quoted = false;
  let whole: { at: number; open: string[] } | null = null;
  for (let i = from; i < text.length; i++) {
    const c = text[i]!;
    if (quoted) {
      if (c === "\\") i++;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') quoted = true;
    else if (c === "{" || c === "[") open.push(c);
    else if (c === "}" || c === "]") {
      if (CLOSER[open.pop() ?? ""] !== c) return null;
      if (open.length === 0) return { end: i + 1 };
      whole = { at: i + 1, open: [...open] };
    } else if (c === ",") whole = { at: i, open: [...open] };
  }
  if (!whole) return null;
  return { repaired: text.slice(from, whole.at) + whole.open.map((o) => CLOSER[o]).reverse().join("") };
}

function parsed(text: string): unknown {
  try {
    const v: unknown = JSON.parse(text);
    return typeof v === "object" && v !== null && Object.keys(v).length > 0 ? v : undefined;
  } catch {
    return undefined;
  }
}

/** Every answer in one source, in order, and the text round them. */
export function splitAnswers(source: Pick<PasteSource, "name" | "text">): SplitSource {
  const text = restored(source.text);
  const named = RECEIPT.exec((source.name ?? "").toUpperCase().replace(/_/g, " "))?.[0] ?? null;
  const answers: FoundAnswer[] = [];
  let rest = "";
  let from = 0;
  let tries = 0;
  let near = { receipt: named, form: null as string | null };
  while (from < text.length && tries < MAX_TRIES) {
    const at = text.slice(from).search(/[{[]/);
    if (at < 0) break;
    const start = from + at;
    const before = text.slice(from, start);
    rest += before;
    const address = addressIn(before);
    if (address.receipt) near = address;
    const found = endOf(text, start);
    const value = found === null ? undefined : parsed("end" in found ? text.slice(start, found.end) : found.repaired);
    if (found === null || value === undefined) {
      tries++;
      rest += text[start];
      from = start + 1;
      continue;
    }
    answers.push({ value, ...near, cut: !("end" in found) });
    near = { receipt: named, form: null };
    from = "end" in found ? found.end : text.length;
  }
  return { answers, rest: rest + text.slice(from) };
}

const SIGNED_OUT = /unauthori[sz]ed|unauthenticated|not authenticated|forbidden|session (?:has )?(?:expired|timed out)|sign ?in to (?:your|access)|log ?in to (?:your|access)|please (?:sign|log) ?in|myaccount\.uscis\.gov\/sign|<title>[^<]{0,80}\b(?:sign|log) ?in\b|forgot (?:your )?password|(?:status|code|http|error)\W{0,6}40[13]\b/i;
const NOTHING_THERE = /not found|no (?:case|record|data)|does ?n.t exist|invalid receipt|(?:status|code|http|error)\W{0,6}404\b/i;
/** An answer's `data`, when it's there and empty: USCIS had nothing for that case. */
function emptyData(value: unknown): boolean {
  if (typeof value !== "object" || value === null || !("data" in value)) return false;
  const d = (value as { data: unknown }).data;
  return d === null || d === "" || (typeof d === "object" && Object.keys(d as object).length === 0);
}

/** A processing-time answer that came back with none of its counts. */
function emptyEstimate(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const d = (value as { data?: unknown }).data ?? value;
  return typeof d === "object" && d !== null && "overall_days_remaining" in d && "milestone_days_remaining" in d;
}

/** Why a source gave nothing to read, from what it does hold. */
export function problemOf(source: PasteSource, split: SplitSource): PasteProblem {
  if (source.problem) return source.problem;
  const whole = source.text.trim();
  if (whole === "") return "empty";
  if (whole.length > MAX_SOURCE) return "too-big";
  if (SIGNED_OUT.test(whole.slice(0, 20_000))) return "signed-out";
  if (split.answers.some((a) => emptyData(a.value)) || (split.answers.length > 0 && NOTHING_THERE.test(whole.slice(0, 2_000)))) return "no-answer";
  if (split.answers.some((a) => emptyEstimate(a.value))) return "no-estimate";
  const words = split.answers.length === 0 && whole.length < 2_000 ? whole.split(/[\s,;]+/).filter(Boolean) : [];
  if (words.length > 0 && words.every((w) => /uscis\.gov\//i.test(w))) return "address";
  if (words.length > 0 && words.every((w) => /^[A-Z]{3}-?\d{10}$/i.test(w))) return "receipt";
  if (split.answers.length === 0 && RECEIPT.test(whole.toUpperCase())) return "page";
  return "unreadable";
}
