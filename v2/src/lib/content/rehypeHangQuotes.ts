/**
 * A rehype plugin that hangs an article quotation's opening quote mark in the margin: a paragraph inside a blockquote
 * whose text opens with a double quote mark gets `data-hang-quote`, which globals.css steps back by the mark's width.
 * A data attribute, not a class: the article's `p` component spreads its props after its own className, so a class
 * from here would replace its spacing and colour. The rule is in src/lib/hangQuote.ts.
 */
import { opensWithQuote } from "@/lib/hangQuote";

/** The parts of a hast node this plugin reads. */
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

/** The first text in a node, depth first: a paragraph may open with an emphasis or a link. */
function firstText(node: HastNode): string | null {
  if (node.type === "text") return typeof node.value === "string" && node.value.trim() ? node.value : null;
  for (const child of node.children ?? []) {
    const t = firstText(child);
    if (t !== null) return t;
  }
  return null;
}

function visit(node: HastNode, inQuote: boolean): void {
  const quote = inQuote || (node.type === "element" && node.tagName === "blockquote");
  for (const child of node.children ?? []) {
    if (quote && child.type === "element" && child.tagName === "p" && opensWithQuote(firstText(child))) {
      child.properties = { ...(child.properties ?? {}), dataHangQuote: "" };
    }
    visit(child, quote);
  }
}

export function rehypeHangQuotes() {
  return (tree: HastNode) => {
    visit(tree, false);
  };
}
