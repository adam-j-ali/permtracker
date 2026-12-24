/**
 * The corrections log, drawn: a bar for each month's count at the top, and each correction as a card whose three parts
 * ("It said", "What was true", "What changed") are marked down their side. The words are the file's, untouched; the
 * newest run of cards is one list a phone reads six at a time (CorrectionPages). Runs on /changelog/corrections alone.
 */

interface HastNode {
  type: string;
  tagName?: string;
  name?: string;
  value?: string;
  properties?: Record<string, unknown>;
  attributes?: Array<{ type: string; name: string; value: string }>;
  children?: HastNode[];
}

const MARKS: ReadonlyArray<[string, string]> = [
  ["It said:", "border-l-4 border-chart-red pl-3"],
  ["What was true:", "border-l-4 border-chart-green pl-3"],
  ["What changed:", "border-l-4 border-border pl-3"],
];

const textOf = (node: HastNode): string => node.value ?? (node.children ?? []).map(textOf).join("");
const el = (tagName: string, properties: Record<string, unknown>, children: HastNode[] = []): HastNode => ({ type: "element", tagName, properties, children });
const words = (value: string): HastNode => ({ type: "text", value });
const isEntry = (n: HastNode) => n.type === "element" && n.tagName === "h2";

function mark(node: HastNode): HastNode {
  if (node.tagName !== "p") return node;
  const first = node.children?.[0];
  const found = first?.tagName === "strong" ? MARKS.find(([label]) => textOf(first) === label) : undefined;
  if (found) node.properties = { ...node.properties, className: [found[1]] };
  return node;
}

/** Each heading and what follows it becomes one card; anything before the first heading is left where it was. */
function cards(nodes: HastNode[], ids: Map<string, { id: string; n: number }>): { before: HastNode[]; list: HastNode[] } {
  const before: HastNode[] = [];
  const list: HastNode[] = [];
  for (const node of nodes) {
    if (isEntry(node)) {
      const day = /^([A-Z][a-z]{2}) \d{1,2}, (\d{4})/.exec(textOf(node));
      if (day) {
        const month = `${day[1]} ${day[2]}`;
        const seen = ids.get(month);
        ids.set(month, { id: seen?.id ?? String(node.properties?.id ?? ""), n: (seen?.n ?? 0) + 1 });
      }
      list.push(el("div", { className: ["mt-4 border-2 border-border bg-card p-4 [&>h2]:!mt-0"] }, [node]));
    } else if (list.length === 0) before.push(node);
    else list.at(-1)!.children!.push(mark(node));
  }
  return { before, list };
}

function months(counts: Map<string, { id: string; n: number }>): HastNode {
  const most = Math.max(...[...counts.values()].map((m) => m.n));
  return el("div", { className: ["not-prose prose-reset mt-6"] }, [
    el("p", { className: ["font-bold"] }, [words("Corrections by month")]),
    el(
      "ul",
      { className: ["mt-2 list-none space-y-1 pl-0"] },
      [...counts].map(([month, m]) =>
        el("li", { className: ["pl-0"] }, [
          el("a", { href: `#${m.id}`, className: ["flex min-h-11 items-center gap-3"] }, [
            el("span", { className: ["w-24 shrink-0"] }, [words(`${month} `)]),
            el("span", { className: ["block h-4 flex-1 bg-tint"], ariaHidden: "true" }, [
              el("span", { className: ["block h-full bg-chart-blue"], style: `width: ${Math.round((m.n / most) * 100)}%` }),
            ]),
            el("span", { className: ["w-8 shrink-0 text-right font-bold tabular-nums"] }, [words(String(m.n))]),
          ]),
        ]),
      ),
    ),
  ]);
}

/** Under the bars, the log's first sentence; what else it says about itself is one press away. */
function intro(before: HastNode[]): HastNode[] {
  const [first, ...rest] = before.filter((n) => n.type !== "text" || n.value?.trim());
  const lead = first?.children?.[0];
  const cut = lead?.type === "text" ? (lead.value ?? "").indexOf(". ") : -1;
  if (!first || cut < 0) return before;
  const after = el("p", {}, [words((lead!.value ?? "").slice(cut + 2)), ...first.children!.slice(1)]);
  return [
    el("p", {}, [words((lead!.value ?? "").slice(0, cut + 1))]),
    el("details", { className: ["group/fold"] }, [
      el("summary", { className: ["flex min-h-11 cursor-pointer items-center font-bold"] }, [words("What goes in this log")]),
      after,
      ...rest,
    ]),
  ];
}

export function rehypeCorrections() {
  return (tree: HastNode) => {
    const all = tree.children ?? [];
    const cut = all.findIndex((n) => n.name === "MonthFold");
    const newestPart = cut < 0 ? all : all.slice(0, cut);
    const earlier = cut < 0 ? [] : all.slice(cut);
    const counts = new Map<string, { id: string; n: number }>();
    const newest = cards(newestPart, counts);
    for (const fold of earlier.filter((n) => n.name === "MonthFold")) {
      const inner = cards(fold.children ?? [], counts);
      fold.children = [...inner.before, ...inner.list];
    }
    if (newest.list.length === 0) return;
    tree.children = [
      months(counts),
      ...intro(newest.before),
      el("div", { id: "corrections-newest", className: ["scroll-mt-24"] }, newest.list),
      {
        type: "mdxJsxFlowElement",
        name: "CorrectionPages",
        attributes: [{ type: "mdxJsxAttribute", name: "total", value: String(newest.list.length) }],
        children: [],
      },
      ...earlier,
    ];
  };
}
