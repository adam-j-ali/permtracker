import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";

/**
 * The interpretation layer: say what the number MEANS, above the number.
 *
 * A table that leaves the reader to do the arithmetic is half an answer. A
 * page should open with the conclusion its figures support, such as "DOL is
 * deciding PERM cases filed in September 2025".
 *
 * Everything here is a shape for a claim that is TRUE BY CONSTRUCTION:
 * arithmetic on figures already on the page. No projections, no scores, no
 * modelled probabilities. A verdict we cannot derive is a verdict we do not
 * ship.
 */

type Direction = "good" | "warn" | "bad" | "withdrawn" | "flat";

/** Each direction's fill; black words read on all three colours in both themes. */
export const DIRECTION_FILL: Record<Direction, string> = {
  good: "bg-data-good text-black",
  warn: "bg-data-warn text-black",
  bad: "bg-data-bad text-black",
  withdrawn: "bg-chart-purple text-black",
  flat: "bg-white text-black",
};

/**
 * A verdict chip, read before the figure it describes ("Pending", then the
 * sentence): filled with its direction's colour, with an ink edge (round 2,
 * Oct 15 2026: the grey chip with a dot read as nothing). The word carries
 * the meaning; the colour repeats it, so nothing rests on colour alone.
 */
export function Verdict({
  direction = "flat",
  children,
}: {
  direction?: Direction;
  children: ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center border-2 border-black px-2.5 py-1 text-sm font-bold",
        DIRECTION_FILL[direction],
      )}
    >
      {children}
    </span>
  );
}

/**
 * The answer block: the one object on a page, holding the fact the page
 * exists to give and the one thing to do next. Its verdict and label sit in
 * an ink band across the top (round 2: the black back, as a band, since the
 * owner kept the answer itself on paper, Oct 15 morning).
 *
 * Everything above `actions` is a claim TRUE BY CONSTRUCTION, arithmetic on
 * figures already on the page. A verdict we cannot derive is a verdict we do
 * not ship. The source line says where the figures came from, under them.
 */
export function AnswerPanel({
  verdict,
  direction,
  label,
  lead,
  children,
  source,
  picture,
  pictureFirst = false,
  actions,
  actionsFirst = false,
  className,
}: {
  verdict?: string;
  direction?: Direction;
  /** Beside the chip: what the answer is about (a case number, a month). */
  label?: ReactNode;
  /** The answer people came for, above the claim (a pending case's likely date). On a computer the claim sits beside it. */
  lead?: ReactNode;
  children: ReactNode;
  source?: ReactNode;
  /** A picture of the answer, under the claim (the queue with the case on it). */
  picture?: ReactNode;
  /** Put the picture above the claim: a finished case's bar says its days, so the sentences under it can be short. */
  pictureFirst?: boolean;
  /** What to do next, under the claim and above the source line. */
  actions?: ReactNode;
  /**
   * Put what to do next straight under the claim, above the picture. For an answer whose next step is the point
   * (a pending case's "email me when it moves"): under the picture it sat on a phone's second screen.
   */
  actionsFirst?: boolean;
  className?: string;
}) {
  return (
    // `data-answer` marks a page's answer for the article picture captures.
    // An object: the one thing on the page meant to be read first.
    <section data-answer className={cn("object text-foreground", className)}>
      {verdict || label ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b-2 border-black bg-[#141414] px-5 py-3 text-white sm:px-8">
          {verdict ? <Verdict direction={direction}>{verdict}</Verdict> : null}{" "}
          {label ? <span className="font-mono text-sm text-white/85">{label}</span> : null}
        </div>
      ) : null}
      <div className="p-5 sm:p-8">
        {picture && pictureFirst ? <div className="mb-6">{picture}</div> : null}{" "}
        {lead ? (
          <div className="grid grid-cols-1 gap-x-10 gap-y-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start [&>*]:min-w-0">
            <div>{lead}</div>{" "}
            <p className="text-lg leading-relaxed text-foreground">{children}</p>
          </div>
        ) : (
          <p className="max-w-3xl text-lg leading-relaxed text-foreground sm:text-xl">{children}</p>
        )}{" "}
        {actionsFirst ? (actions ?? null) : null}{" "}
        {picture && !pictureFirst ? <div className="mt-6">{picture}</div> : null}{" "}
        {actionsFirst ? null : (actions ?? null)}{" "}
        {source ? <p className="mt-5 text-sm text-muted-foreground">{source}</p> : null}
      </div>
    </section>
  );
}

/**
 * A rate expressed against the average, which is the form people can actually
 * read. "37.6%" is a number; "12.5 times the average" is a finding. The multiple is
 * computed here from the two rates so it can never drift from them.
 */
export function BaselineMultiple({
  rate,
  baseline,
  className,
  withTitle = true,
}: {
  rate: number;
  baseline: number;
  className?: string;
  /** Off inside a chart whose hover tooltip already carries both rates. */
  withTitle?: boolean;
}) {
  if (baseline <= 0) return null;
  const x = rate / baseline;
  // Below 10x, one decimal carries real information; above it, it is noise.
  const label = x >= 10 ? `${Math.round(x)}` : x.toFixed(1);
  const direction: Direction = x >= 2 ? "bad" : x >= 1.2 ? "warn" : "good";
  return (
    <span
      className={cn(
        "inline-flex items-center border px-1.5 py-0.5 text-sm font-bold tabular-nums",
        direction === "bad"
          ? "border-[var(--data-bad)] text-[var(--data-bad-ink)]"
          : direction === "warn"
            ? "border-[var(--data-warn)] text-[var(--data-warn-ink)]"
            : "border-primary text-foreground",
        className,
      )}
      title={withTitle ? `${rate.toFixed(2)}% against an average of ${baseline.toFixed(2)}%` : undefined}
    >
      {label} times the average
    </span>
  );
}

export interface Freshness {
  label: string;
  /** Human date or relative phrase. Never invent one; omit the dot instead. */
  asOf: string;
  /** live = refreshed on a schedule; window = a published quarter. */
  kind: "live" | "window";
}

/**
 * Provenance dots. Two sources with different cadences run this product, and
 * a reader who cannot tell them apart cannot judge any figure on the page.
 * Showing both, always, is cheap and it is the whole trust argument.
 */
export function FreshnessDots({ items }: { items: Freshness[] }) {
  if (items.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
      {items.map((f) => (
        <span key={f.label} className="inline-flex items-center gap-2">
          <span
            aria-hidden="true"
            className={cn(
              "inline-block h-2 w-2 rounded-full",
              f.kind === "live" ? "bg-primary" : "bg-[var(--data-none)]",
            )}
          />
          <span className="text-sm text-muted-foreground">
            {keepWhole(f.label)}: {f.asOf}
          </span>
        </span>
      ))}
    </div>
  );
}
