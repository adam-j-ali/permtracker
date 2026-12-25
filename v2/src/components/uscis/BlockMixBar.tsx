import { ChartTips } from "@/components/data/ChartTips";
import { blockGroupHref } from "@/lib/blockNumbers";
import { formatInt, formatShareOf } from "@/lib/format";
import type { BlockMix } from "@/lib/uscisSample";

/**
 * A block's cases as one bar, each group a length in the one status code, with a 2px gap between groups inside an ink
 * edge. The block card draws it large with each group's exact figures for its tooltip; the list of blocks draws it
 * small beside the figures it prints. Large, a group opens the block's list of those very numbers (`list`), where one
 * list holds it. Its name reads every group, so the bar never relies on colour alone.
 */
export function BlockMixBar({
  mix,
  label,
  size = "lg",
  list,
}: {
  mix: BlockMix;
  label: string;
  size?: "lg" | "sm";
  /** The block, and the one form drawn, whose numbers a group opens. Left out where the numbers aren't one block. */
  list?: { block: string; form?: string };
}) {
  const summary = mix.groups.map((g) => `${g.label} ${formatShareOf(g.n, mix.total)}`).join(", ");
  const large = size === "lg";
  return (
    <div
      role="img"
      aria-label={`${label}: ${summary}.`}
      className={`flex w-full gap-[2px] border-2 border-border bg-card p-[2px] ${large ? "h-14 sm:h-16" : "h-5"}`}
    >
      {mix.groups.map((g) => (
        <div
          key={g.key}
          data-tip={
            large
              ? [`${g.label}: ${formatInt(g.n)} cases, ${formatShareOf(g.n, mix.total)}`, ...(g.parts.length > 1 ? g.parts.map(([w, n]) => `${w} ${formatInt(n)}`) : [])].join("\n")
              : undefined
          }
          data-href={large && list ? blockGroupHref(list.block, g.key, list.form) : undefined}
          data-open={large && list ? `the ${g.label.toLowerCase()} numbers in ${list.block}` : undefined}
          // A small bar's groups hold no label, so they need only their length and fill: these lines repeat on every
          // row of the long block lists, in the HTML and again in the page's data.
          className={large ? `flex min-w-[3px] items-center overflow-hidden ${g.fill}` : `min-w-[3px] ${g.fill}`}
          style={{ flex: g.n }}
        >
          {large && g.share >= 0.1 && g.key !== "other" ? (
            <span className="whitespace-nowrap px-2 font-mono text-sm font-bold text-black">{formatShareOf(g.n, mix.total)}</span>
          ) : null}
        </div>
      ))}
    </div>
  );
}

/**
 * One filled bar, the share of a block's cases approved, for a line that already says the figure in words beside it:
 * a sliver of bar per status needs a key to read, and this needs none.
 */
export function ApprovedBar({ mix, label }: { mix: BlockMix; label: string }) {
  const n = mix.groups.find((g) => g.key === "approved")?.n ?? 0;
  const said = `${formatShareOf(n, mix.total)} approved`;
  return (
    <ChartTips label={label}>
      <div role="img" aria-label={`${label}: ${said}.`} data-tip={`${said}\n${formatInt(n)} of ${formatInt(mix.total)} cases`} className="flex h-5 w-full border-2 border-foreground bg-card">
        <span className="h-full bg-chart-green" style={{ width: `${mix.total > 0 ? (100 * n) / mix.total : 0}%` }} />
      </div>
    </ChartTips>
  );
}
