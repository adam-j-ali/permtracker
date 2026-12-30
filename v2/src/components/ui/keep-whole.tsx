import { Fragment, type ReactNode } from "react";

import { programNameRuns } from "@/lib/programNames";

/** The space between "§" and the number it belongs to. Only that one is held: a long citation may still break further on. */
const SECTION_MARK = /§ (?=\d)/g;

/**
 * Text with every program or form name (H-1B, CW-1, I-140, ETA-9089) in a no-wrap span, so a line never ends
 * on "CW-" with "1" on the next. The words are unchanged: find-in-page, copying and search see the plain
 * hyphen. The rule and its list are in src/lib/programNames.ts. Server-safe: no hooks, no client code.
 *
 * Text with a name in it comes back in one span of its own, so it's still one piece wherever it sits: in a
 * flex row (a figure's label beside its icon, an inline-flex link) loose runs would each become a flex item,
 * spaced by the row's gap and wrapping apart. Text with no name comes back as it was. `className` makes that one
 * span the caller's own (a row's small words), so a page of a thousand rows doesn't nest a span in a span.
 */
export function KeepWhole({ children, className }: { children: string; className?: string }) {
  const text = children.replace(SECTION_MARK, "§\u00a0");
  const runs = programNameRuns(text);
  if (!runs.some((r) => r.name)) return className ? <span className={className}>{text}</span> : <>{text}</>;
  // Text that's nothing but one name needs no wrapper round its own span.
  if (runs.length === 1 && !className) return <span className="whitespace-nowrap">{text}</span>;
  return (
    <span className={className}>
      {runs.map((r, i) =>
        r.name ? (
          <span key={i} className="whitespace-nowrap">
            {r.text}
          </span>
        ) : (
          <Fragment key={i}>{r.text}</Fragment>
        ),
      )}
    </span>
  );
}

/**
 * A shared part's text, kept whole when it's a string (a data file's label, a heading passed as a prop), and
 * drawn as it came when it's anything else: a node its caller built has its own text to keep.
 */
export function keepWhole(node: ReactNode): ReactNode {
  return typeof node === "string" ? <KeepWhole>{node}</KeepWhole> : node;
}
