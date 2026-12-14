import { compileMDX } from "next-mdx-remote/rsc";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { opensWithQuote } from "@/lib/hangQuote";
import { MDX_OPTIONS } from "../mdxOptions";
import { rehypeHangQuotes } from "../rehypeHangQuotes";

type Node = { type: string; tagName?: string; value?: string; properties?: Record<string, unknown>; children?: Node[] };
const text = (value: string): Node => ({ type: "text", value });
const el = (tagName: string, ...children: Node[]): Node => ({ type: "element", tagName, properties: {}, children });
const run = (tree: Node) => {
  rehypeHangQuotes()(tree);
  return tree;
};

describe("opensWithQuote", () => {
  it.each([
    ["“The Certifying Officer shall”", true],
    ['"The employer may"', true],
    ["  “after a space", true],
    ["‘a single mark", false],
    ["'90s filings", false],
    ["No mark at all", false],
    ["", false],
  ])("%j: %s", (input, expected) => {
    expect(opensWithQuote(input)).toBe(expected);
  });
});

describe("the articles' hanging-quote plugin", () => {
  it("marks a quotation's paragraph that opens with a double quote mark", () => {
    // Arrange
    const tree: Node = { type: "root", children: [el("blockquote", el("p", text('"The Certifying Officer shall"')))] };
    // Act
    run(tree);
    // Assert
    expect(tree.children![0]!.children![0]!.properties).toEqual({ dataHangQuote: "" });
  });

  it("reads past an emphasis or a link to the paragraph's first words", () => {
    const tree: Node = { type: "root", children: [el("blockquote", el("p", el("em", text("“Within 7 working days”"))))] };
    run(tree);
    expect(tree.children![0]!.children![0]!.properties).toEqual({ dataHangQuote: "" });
  });

  it("leaves a quotation that opens with a word, and a paragraph outside any quotation, as they were", () => {
    const tree: Node = {
      type: "root",
      children: [el("blockquote", el("p", text("The employer may"))), el("p", text('"Quoted" in running text.'))],
    };
    run(tree);
    expect(tree.children![0]!.children![0]!.properties).toEqual({});
    expect(tree.children![1]!.properties).toEqual({});
  });

  it("runs in the articles' own MDX options, on the quotation's paragraph only", async () => {
    // Arrange, Act
    const { content } = await compileMDX({
      source: '> "The Certifying Officer shall make a determination."\n\nA plain paragraph.\n',
      options: MDX_OPTIONS,
    });
    const html = renderToStaticMarkup(content);
    // Assert
    expect(html).toMatch(/<blockquote>\s*<p data-hang-quote="">(?:&quot;|")The Certifying Officer/);
    expect(html).toContain("<p>A plain paragraph.</p>");
  });

  it("keeps the article paragraph's own spacing and colour beside the mark", async () => {
    // Arrange, Act: the articles' components, whose p spreads its props after its own className
    const { mdxComponents } = await import("../mdx-components");
    const { content } = await compileMDX({
      source: '> "The employer may immediately submit a corrected application."\n',
      options: MDX_OPTIONS,
      components: mdxComponents,
    });
    const html = renderToStaticMarkup(content);
    // Assert
    expect(html).toMatch(/<p class="mb-4 leading-relaxed text-soft" data-hang-quote="">/);
  }, 30_000);
});
