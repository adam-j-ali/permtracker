import { Fragment, type ReactNode } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { plainText } from "@/components/data/MoreText";
import { keepWhole } from "@/components/ui/keep-whole";
import { formatInt } from "@/lib/format";
import { FoldCaret } from "@/components/data/Fold";

/** The boxed, ranked lists a group page draws, shared by the whole record and one fiscal year of it. */

/** A ranked list in the house's box: a 2px ink edge and a hard offset, on the card. */
export function Box({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-2 border-border bg-card p-5 shadow-hard-sm sm:p-6">
      <h3 className="font-heading text-lg font-bold">{title}</h3>{" "}
      {children}
    </section>
  );
}

/**
 * A name in a ranked list is a link alone on its line, so on a phone it's a 44px tap target: its 20px line plus 12px
 * above and below. The same 12px comes back off as margin, so the box reaches over the gap above the name and the
 * bar under it, and forty rows stay the height they were.
 */
export const RANKED_LINK = "link max-sm:-my-3 max-sm:py-3";

/** How many names a ranked list shows before the rest wait behind "The other N". */
const SHOWN = 10;

interface RankedItem {
  key: string;
  label: ReactNode;
  n: number;
}

function RankedRows({
  items,
  from,
  of,
  top,
  label,
}: {
  items: RankedItem[];
  /** The rank of the first row, less one. */
  from: number;
  /** The whole list's length, for the readout. */
  of: number;
  /** The whole list's largest count, so both parts draw to one scale. */
  top: number;
  label: string;
}) {
  return (
    <ChartTips label={label} className="mt-4">
    <ul className="space-y-2.5 max-sm:space-y-3">
      {items.map((it, i) => (
        <Fragment key={it.key}>
          {" "}
          <li data-tip={`${plainText(it.label)}\n${formatInt(it.n)} ${it.n === 1 ? "case" : "cases"}\n#${from + i + 1} of ${of} shown`}>
            <span className="flex items-baseline justify-between gap-3">
              {/* The name is one clipped line, link or plain text: the clip is on the child, so a link's tap box isn't cut. */}
              <span className="min-w-0 text-sm font-bold [&>*]:block [&>*]:truncate max-sm:[&>*]:break-words max-sm:[&>*]:whitespace-normal">
                {typeof it.label === "string" ? <span>{keepWhole(it.label)}</span> : it.label}
              </span>{" "}
              <span className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground">{formatInt(it.n)}</span>
            </span>{" "}
            <span className="mt-1 block h-2 w-full bg-sage" aria-hidden="true">
              <span
                className="block h-full bg-primary"
                style={{ width: `${top > 0 ? Math.max(2, (it.n / top) * 100) : 0}%` }}
              />
            </span>
          </li>
        </Fragment>
      ))}
    </ul>
    </ChartTips>
  );
}

/**
 * The busiest names, then the rest behind one line. Every name stays in the page (a native details), so search and
 * find-in-page read them all; a list only two longer than the cut shows whole, since a fold for two names costs
 * more than it saves.
 */
export function Ranked({
  items,
  label,
}: {
  items: RankedItem[];
  /** What the list ranks, for the keyboard focus announcement. */
  label: string;
}) {
  const top = items[0]?.n ?? 0;
  const cut = items.length > SHOWN + 2 ? SHOWN : items.length;
  const rest = items.slice(cut);
  return (
    <>
      <RankedRows items={items.slice(0, cut)} from={0} of={items.length} top={top} label={label} />{" "}
      {rest.length > 0 ? (
        <details className="group/fold group mt-4">
          <summary className="inline-flex min-h-11 cursor-pointer list-none items-center text-sm font-semibold underline underline-offset-4 decoration-1 hover:decoration-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden gap-1.5">
            {`The other ${formatInt(rest.length)}`}
            {" "}
            <FoldCaret />
          </summary>{" "}
          <RankedRows items={rest} from={cut} of={items.length} top={top} label={`${label}, after the first ${cut}`} />
        </details>
      ) : null}
    </>
  );
}

/**
 * A title that repeats in one list carries its code. Agencies reuse a title
 * across code vintages (SOC 2010's 15-1121 and SOC 2018's 15-1211 are both
 * "Computer Systems Analysts"; NAICS 2017's 454110 and 2022's 45411 are both
 * "Electronic Shopping and Mail-Order Houses"), so two rows would otherwise
 * read as one name with two counts.
 */
export function codedWhereRepeated<T>(
  rows: readonly T[],
  title: (r: T) => string,
  code: (r: T) => string,
  kind: string,
): (r: T) => string {
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(title(r), (seen.get(title(r)) ?? 0) + 1);
  return (r) => ((seen.get(title(r)) ?? 0) > 1 ? `${title(r)} (${kind} ${code(r)})` : title(r));
}

