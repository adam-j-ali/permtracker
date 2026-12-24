/**
 * The assistant's replies with the site's punctuation: a long dash used between words becomes a comma, and one that
 * spans a range becomes "to". Code, links and URLs are left as written, except that a tool's code name is put in words
 * wherever it stands but in an address (`plainToolNames`). `plainDashesTransform` does it on the stream
 * (streamText's `experimental_transform`), so what's shown and what's saved are the same words.
 */
import type { TextStreamPart, ToolSet } from "ai";

import { plainToolNames } from "./toolNames";

/** Spans no punctuation rule reaches: fenced and inline code (closed or still open), a link's address, a bare URL. */
const PROTECTED = /(```[\s\S]*?(?:```|$)|`[^`\n]*(?:`|$)|\]\([^)\n]*(?:\)|$)|https?:\/\/\S+)/g;

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\b\\.?)";
/** A dash between two ends of a range: a number or a month before it, and a number, an amount or a month after. */
const RANGE = new RegExp(`(\\d[%]?|${MONTH})[ \\t]*[—–][ \\t]*(?=[$]?\\d|${MONTH})`, "g");
/** A dash between words: spaced either way, or an unspaced long one (an unspaced short one joins a compound name). */
const BETWEEN = /(?<=[^\s—–|])(?:[ \t]+[—–][ \t]+|—)(?=[^\s—–|])/g;

export function plainDashes(text: string): string {
  // Each protected span stands as one mark while the rules run, so a dash right beside one is still seen.
  const spans: string[] = [];
  const marked = text.replace(PROTECTED, (span) => `\uE000${spans.push(span.startsWith("`") ? plainToolNames(span) : span) - 1}\uE001`);
  return plainToolNames(marked)
    .replace(RANGE, "$1 to ")
    .replace(BETWEEN, ", ")
    .replace(/\uE000(\d+)\uE001/g, (_, i: string) => spans[Number(i)]!);
}

const SEPARATOR = /[\s—–]/;

/**
 * Where the settled part of a text still arriving ends: a later chunk can change its last word and the spaces and
 * dashes before it. Scanned from the end, so the cost is the tail's, never the whole text's.
 */
function settledEnd(text: string): number {
  let i = text.length;
  while (i > 0 && !SEPARATOR.test(text[i - 1]!)) i--;
  while (i > 0 && SEPARATOR.test(text[i - 1]!)) i--;
  return i;
}

/**
 * What the text after `cut` needs to know of the text before it, in place of all of it: the opener of a code span,
 * link address or URL the cut falls inside, or else the last word (for a range's first end and a dash's left side).
 */
function contextAt(text: string, cut: number): string {
  let after = 0;
  for (const m of text.matchAll(PROTECTED)) {
    if (m.index >= cut) break;
    after = m.index + m[0].length;
    if (after > cut) return m[0].startsWith("```") ? "```" : m[0].startsWith("`") ? "`" : m[0].startsWith("](") ? "](" : "https://x";
  }
  let start = cut;
  while (start > after && cut - start < 20 && !SEPARATOR.test(text[start - 1]!)) start--;
  // A closed span right before the cut leaves no word of its own; a stray backtick must not open a new one.
  // A tool's name in it stands as the words already sent, or it would be put in words again and shift the rest.
  return plainToolNames(text.slice(start, cut)).replace(/`/g, "x") || "x";
}

export const plainDashesTransform =
  <TOOLS extends ToolSet>() =>
  () => {
    // By text block: the context of what's been sent, then what hasn't been.
    const blocks = new Map<string, { context: string; pending: string }>();
    type Part = TextStreamPart<TOOLS>;
    const send = (controller: TransformStreamDefaultController<Part>, id: string, all: boolean, part?: Part) => {
      const block = blocks.get(id);
      if (!block) return;
      const text = block.context + block.pending;
      const cut = all ? text.length : settledEnd(text);
      if (cut <= block.context.length) return;
      // The context is never rewritten, so what follows it in the result is the new text.
      const out = plainDashes(text.slice(0, cut)).slice(block.context.length);
      controller.enqueue({ ...part, type: "text-delta", id, text: out } as Part);
      block.context = contextAt(text, cut);
      block.pending = text.slice(cut);
    };
    const flushAll = (controller: TransformStreamDefaultController<Part>) => {
      for (const id of blocks.keys()) send(controller, id, true);
      blocks.clear();
    };
    return new TransformStream<Part, Part>({
      transform(part, controller) {
        if (part.type === "text-delta") {
          const block = blocks.get(part.id) ?? { context: "", pending: "" };
          block.pending += part.text;
          blocks.set(part.id, block);
          send(controller, part.id, false, part);
          return;
        }
        if (part.type === "text-end") {
          send(controller, part.id, true);
          blocks.delete(part.id);
        } else if (part.type === "finish-step" || part.type === "finish" || part.type === "error" || part.type === "abort") {
          // A reply cut off before its text ended still gets its last word.
          flushAll(controller);
        }
        controller.enqueue(part);
      },
      flush: flushAll,
    });
  };
