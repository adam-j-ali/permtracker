/**
 * A rehype plugin that draws a Markdown checklist's boxes ("- [ ] Signed and dated") as plain boxes in place of the
 * disabled checkboxes remark-gfm writes. Those inputs carry no label and a 13px tap, which failed the deploy's axe and
 * phone checks on a guide's checklist (Dec 21 2026); a guide's checklist is something to print and tick by hand, so
 * the box is a picture (aria-hidden) and the item's own words are what a screen reader reads.
 */

/** The parts of a hast node this plugin reads and writes. */
interface HastNode {
  type: string;
  tagName?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

function visit(node: HastNode): void {
  const kids = node.children ?? [];
  for (let i = 0; i < kids.length; i++) {
    const child = kids[i]!;
    if (child.type === "element" && child.tagName === "input" && child.properties?.type === "checkbox") {
      kids[i] = {
        type: "element",
        tagName: "span",
        properties: {
          ariaHidden: "true",
          dataTaskBox: child.properties?.checked ? "checked" : "open",
          className: ["mr-2 inline-block size-4 translate-y-0.5 border-2 border-current align-baseline"],
        },
        children: [],
      };
      continue;
    }
    visit(child);
  }
}

export function rehypeTaskBoxes() {
  return (tree: HastNode) => visit(tree);
}
