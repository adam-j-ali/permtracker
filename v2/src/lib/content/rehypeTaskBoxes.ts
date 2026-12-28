/**
 * A rehype plugin that makes a Markdown checklist ("- [ ] Signed and dated") one a reader can tick. remark-gfm writes a
 * disabled checkbox with no label and a 13px tap; this puts the box and the item's own words in one label, so the words
 * name the box, a tap anywhere on the line ticks it, and it works before any script runs. PrintableChecklist counts,
 * keeps and prints the ticks.
 */

/** The parts of a hast node this plugin reads and writes. */
interface HastNode {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
}

const LABEL = "flex min-h-11 cursor-pointer items-start gap-3 py-2";
const BOX = "mt-0.5 size-6 shrink-0 accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

const isBox = (node: HastNode) => node.tagName === "input" && node.properties?.type === "checkbox";
const isList = (node: HastNode) => node.tagName === "ul" || node.tagName === "ol";

function visit(node: HastNode): void {
  const kids = node.children ?? [];
  const box = kids.find(isBox);
  if (box) {
    // A list inside the item keeps its own boxes, so it stays outside this one's label.
    const words = kids.filter((kid) => kid !== box && !isList(kid));
    node.children = [
      {
        type: "element",
        tagName: "label",
        properties: { className: [LABEL] },
        children: [
          { type: "element", tagName: "input", properties: { type: "checkbox", defaultChecked: Boolean(box.properties?.checked), className: [BOX] }, children: [] },
          { type: "text", value: " " },
          { type: "element", tagName: "span", properties: { className: ["min-w-0"] }, children: words },
        ],
      },
      ...kids.filter(isList),
    ];
  }
  kids.forEach(visit);
}

export function rehypeTaskBoxes() {
  return (tree: HastNode) => visit(tree);
}
