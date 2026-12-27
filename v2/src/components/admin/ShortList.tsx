import type { ReactNode } from "react";

import { FoldCaret } from "@/components/data/Fold";

/** The first lines of a list, the rest one tap away under "N more". `className` styles both parts. */
export function ShortList({ lines, shown, more = "more", className }: { lines: string[]; shown: number; more?: string; className: string }) {
  const list = (part: string[]): ReactNode => (
    <ul className={className}>
      {part.map((line) => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
  const rest = lines.slice(shown);
  return (
    <>
      {list(lines.slice(0, shown))}{" "}
      {rest.length > 0 ? (
        <details className="group/fold mt-1">
          <summary className="flex min-h-11 cursor-pointer items-center gap-1.5 font-semibold">
            {`${rest.length} ${more} `}
            <FoldCaret />
          </summary>{" "}
          {list(rest)}
        </details>
      ) : null}
    </>
  );
}
