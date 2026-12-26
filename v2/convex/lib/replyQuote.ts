/**
 * The person's own message, quoted under a support reply, so a reply never arrives out of the blue (the owner's
 * standing decision, Dec 10 2026). Pure, so the reply and its test read the same text.
 */
import { longDate } from "./months";
import { easternDay } from "./time";

/** The longest quote kept; a longer message is cut at a line, with a note that it goes on. */
export const QUOTE_MAX = 2000;

export interface ReplyQuote {
  /** "On December 10, 2026, Maria wrote:" */
  intro: string;
  /** The message's own words, trimmed, without any older mail it quoted. */
  text: string;
}

const ENTITIES: Record<string, string> = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" };

/** Tags that end a line of text. */
const LINE_ENDS = /^(?:br|\/(?:p|div|li|tr|h[1-6]))\b/i;

/**
 * The text of a message's HTML, read once from start to end: a stranger wrote it, so its time grows with its length and
 * never with how it's nested. Everything from a "<" to the next ">" goes, a script or a style with what's inside it, and
 * an unclosed one takes the rest: no "<" from the message is ever kept, so nothing left can read as a tag. Then each
 * entity is decoded once ("&amp;lt;" stays "&lt;").
 */
export const textOfHtml = (html: string): string => {
  const lower = html.toLowerCase();
  let text = "";
  let at = 0;
  for (;;) {
    const open = html.indexOf("<", at);
    text += html.slice(at, open === -1 ? undefined : open);
    if (open === -1) break;
    const close = html.indexOf(">", open + 1);
    if (close === -1) break;
    const tag = lower.slice(open + 1, Math.min(close, open + 12));
    if (LINE_ENDS.test(tag)) text += "\n";
    at = close + 1;
    const block = /^(script|style)\b/.exec(tag)?.[1];
    if (block) {
      const end = lower.indexOf(`</${block}`, at);
      if (end === -1) break;
      at = end;
    }
  }
  return text.replace(/&(nbsp|amp|lt|gt|quot|#39);/g, (_, name: string) => ENTITIES[name] ?? "");
};

/** Characters nobody sees: an email's preview padding (joiners, marks, soft hyphens), carried along when it's quoted. */
const UNSEEN = /[\u00AD\u034F\u200B-\u200F\u2060\uFEFF]+/g;

/** An older message's first line as Outlook writes it: a rule, or "From:" with "Sent:" or "Date:" in the next lines. */
function outlookStart(lines: readonly string[], i: number): boolean {
  const from = (n: number) => /^From:\s/.test(lines[n]?.trim() ?? "") && lines.slice(n + 1, n + 4).some((l) => /^(Sent|Date):\s/.test(l.trim()));
  const line = lines[i]!.trim();
  if (/^-{2,}\s*Original Message\s*-{2,}$/i.test(line)) return true;
  return from(i) || (/^_{10,}$/.test(line) && lines.slice(i + 1, i + 4).some((_, n) => from(i + 1 + n)));
}

/** Where an older message the person quoted starts: an "On ... wrote:" line, the first "> " line, or Outlook's header. */
function ownPart(text: string): string {
  const lines = text.split("\n");
  const end = lines.findIndex((l, i) => /^On .+ wrote:\s*$/.test(l.trim()) || /^>/.test(l.trim()) || outlookStart(lines, i));
  return (end === -1 ? lines : lines.slice(0, end)).join("\n");
}

/** A reply's subject: the thread's own, behind one "Re:" however many it already carries. */
export function replySubject(subject: string): string {
  let own = subject.trim();
  while (/^re\s*:/i.test(own)) own = own.replace(/^re\s*:\s*/i, "");
  return `Re: ${own}`;
}

/** The quote for a stored message, or null when it holds no words. `name` is the greeting's name for the sender. */
export function replyQuoteOf(msg: { bodyText?: string; bodyHtml?: string; _creationTime: number }, name: string): ReplyQuote | null {
  const raw = msg.bodyText?.trim() ? msg.bodyText : msg.bodyHtml ? textOfHtml(msg.bodyHtml) : "";
  let text = ownPart(raw.replace(/\r\n?/g, "\n").replace(UNSEEN, ""))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!text) return null;
  if (text.length > QUOTE_MAX) {
    const cut = text.slice(0, QUOTE_MAX);
    const at = cut.lastIndexOf("\n");
    text = `${(at > QUOTE_MAX / 2 ? cut.slice(0, at) : cut).trimEnd()}\n[The rest of the message is shortened here.]`;
  }
  const day = longDate(easternDay(msg._creationTime));
  return { intro: `On ${day}, ${name} wrote:`, text };
}

/** The quote as plain text under a reply: the intro, then each line marked with "> ". */
export function quoteAsText(q: ReplyQuote): string {
  return `${q.intro}\n${q.text.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n")}`;
}
