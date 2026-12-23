/**
 * The assistant's replies with the site's punctuation: a long dash used between words becomes a comma, and one that
 * spans a range becomes "to". Code, links and URLs are left as written. `plainDashesTransform` does it on the stream
 * (streamText's `experimental_transform`), so what's shown and what's saved are the same words.
 */
import type { TextStreamPart, ToolSet } from "ai";

/** Spans no punctuation rule reaches: fenced and inline code (closed or still open), a link's address, a bare URL. */
const PROTECTED = /(```[\s\S]*?(?:```|$)|`[^`\n]*(?:`|$)|\]\([^)\n]*(?:\)|$)|https?:\/\/\S+)/g;

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December|(?:Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept?|Oct|Nov|Dec)\\b\\.?)";
/** A dash between two ends of a range: a number or a month before it, and a number, an amount or a month after. */
const RANGE = new RegExp(`(\\d[%]?|${MONTH})[ \\t]*[—–][ \\t]*(?=[$]?\\d|${MONTH})`, "g");
/** A dash between words: spaced either way, or an unspaced long one (an unspaced short one joins a compound name). */
const BETWEEN = /(?<=[^\s—–|])(?:[ \t]+[—–][ \t]+|—)(?=[^\s—–|])/g;

export function plainDashes(text: string): string {
  return text
    .split(PROTECTED)
    .map((part, i) => (i % 2 ? part : part.replace(RANGE, "$1 to ").replace(BETWEEN, ", ")))
    .join("");
}

/** The end of a text still arriving that a later chunk could change: its last word, and the space or dash before it. */
const UNSETTLED = /[\s—–]*[^\s—–]*$/;

export const plainDashesTransform =
  <TOOLS extends ToolSet>() =>
  () => {
    // By text block: what has arrived, and how much of its rewriting has been sent.
    const blocks = new Map<string, { raw: string; sent: number }>();
    type Part = TextStreamPart<TOOLS>;
    const send = (controller: TransformStreamDefaultController<Part>, id: string, all: boolean, part?: Part) => {
      const block = blocks.get(id);
      if (!block) return;
      const out = plainDashes(all ? block.raw : block.raw.replace(UNSETTLED, ""));
      if (out.length <= block.sent) return;
      controller.enqueue({ ...part, type: "text-delta", id, text: out.slice(block.sent) } as Part);
      block.sent = out.length;
    };
    const flushAll = (controller: TransformStreamDefaultController<Part>) => {
      for (const id of blocks.keys()) send(controller, id, true);
      blocks.clear();
    };
    return new TransformStream<Part, Part>({
      transform(part, controller) {
        if (part.type === "text-delta") {
          const block = blocks.get(part.id) ?? { raw: "", sent: 0 };
          block.raw += part.text;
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
