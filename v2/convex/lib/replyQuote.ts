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

const strip = (html: string): string =>
  html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

/** Where an older message the person quoted starts: an "On ... wrote:" line, or the first "> " line. */
function ownPart(text: string): string {
  const lines = text.split("\n");
  const end = lines.findIndex((l) => /^On .+ wrote:\s*$/.test(l.trim()) || /^>/.test(l.trim()));
  return (end === -1 ? lines : lines.slice(0, end)).join("\n");
}

/** The quote for a stored message, or null when it holds no words. `name` is the greeting's name for the sender. */
export function replyQuoteOf(msg: { bodyText?: string; bodyHtml?: string; _creationTime: number }, name: string): ReplyQuote | null {
  const raw = msg.bodyText?.trim() ? msg.bodyText : msg.bodyHtml ? strip(msg.bodyHtml) : "";
  let text = ownPart(raw.replace(/\r\n?/g, "\n"))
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
