import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { formatMonth } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import type { HomeMonth } from "@/lib/homeMonths";
import { cn } from "@/lib/utils";
import { formatWholeShare } from "@convex/lib/format";
import { monthTick } from "@convex/lib/months";

/**
 * "When did you file?": every open filing month as a button that opens the month's own page, with how much of it DOL has
 * decided drawn on it. One list, one copy of each word: on a phone the months are tiles, three across, each bar lying
 * flat; from a laptop up the same tiles stand as columns, each as tall as its month was busy. A month with no case on
 * DOL's record is drawn and isn't a link.
 */
export const DECIDED_FILL = "bg-data-good-ink";
/** A soft yellow is near 1.3:1 on paper, so the waiting part carries an ink edge where it meets the page. */
export const WAITING_FILL = "bg-chart-yellow";

export function MonthBoard({ months, earlierHref, className }: { months: readonly HomeMonth[]; earlierHref?: string; className?: string }) {
  if (months.length === 0) return null;
  const busiest = Math.max(1, ...months.map((m) => m.total));
  const first = formatMonth(months[0]!.month);
  return (
    <div className={className}>
      <ol
        className="grid grid-cols-3 gap-x-2 gap-y-3 sm:grid-cols-5 lg:grid-cols-[repeat(var(--months),minmax(0,1fr))] lg:gap-x-1.5"
        style={{ "--months": months.length } as React.CSSProperties}
      >
        {months.map((m) => (
          <li key={m.month} className="relative min-w-0">
            <MonthTile month={m} tall={m.total / busiest} />{" "}
          </li>
        ))}
        {earlierHref && first ? (
          <li className="col-span-2 min-w-0 lg:hidden">
            <Link
              href={earlierHref}
              className="flex h-full min-h-14 items-center justify-between gap-2 border-2 border-input bg-background px-3 py-2 text-sm font-semibold leading-snug hover:bg-tint"
            >
              {`Before ${first}`}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
            </Link>
          </li>
        ) : null}
      </ol>
      <p className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-soft">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-3", DECIDED_FILL)} />
          Decided
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("size-3 border-2 border-data-warn-ink", WAITING_FILL)} />
          Still waiting
        </span>
      </p>
    </div>
  );
}

/** "3%", "<1%" for a share too small to round, never a clean 0% or 100% the counts don't have. */
function shareTick(m: HomeMonth): string {
  return m.total ? formatWholeShare(m.decided / m.total).replace("under ", "<").replace("over ", ">") : "None";
}

function MonthTile({ month: m, tall }: { month: HomeMonth; tall: number }) {
  const [name, year] = (monthTick(m.month) ?? m.month).split(" ");
  // One order in the page (the month, its share, its bar), laid out twice: a tile's two lines on a phone, a column with
  // the share on top and the month under it on a wide screen.
  const words = (
    <>
      {m.isFront ? (
        <span className="absolute -top-3 left-1.5 z-10 whitespace-nowrap bg-foreground px-1.5 text-sm font-semibold leading-5 text-background lg:static lg:order-1 lg:mb-1 lg:self-center">
          DOL is here
        </span>
      ) : null}{" "}
      <span className="whitespace-nowrap font-heading text-base font-bold leading-tight lg:order-4 lg:mt-1.5 lg:text-center lg:text-sm lg:leading-tight">
        {name} <span className="lg:block lg:font-normal">{year}</span>
      </span>{" "}
      <span className="whitespace-nowrap text-right font-mono text-sm font-semibold leading-tight tabular-nums lg:order-2 lg:self-center lg:mb-1 lg:text-center">{shareTick(m)}</span>{" "}
      <span
        aria-hidden="true"
        className="col-span-2 flex h-3 w-full border-2 border-foreground lg:order-3 lg:h-[calc(var(--tall)*9rem)] lg:min-h-1 lg:flex-col-reverse"
      >
        <span className={cn("basis-0", DECIDED_FILL)} style={{ flexGrow: m.decided }} />
        <span className={cn("basis-0", WAITING_FILL)} style={{ flexGrow: m.waiting }} />
      </span>{" "}
    </>
  );
  const box = "relative grid h-full min-h-14 grid-cols-[1fr_auto] content-between gap-x-1 gap-y-2 border-2 p-2 lg:flex lg:flex-col lg:justify-end lg:gap-0 lg:border-transparent lg:px-0 lg:py-1";
  const height = { "--tall": Math.round(tall * 1000) / 1000 } as React.CSSProperties;
  if (m.total === 0) {
    return (
      <span className={cn(box, "border-dashed border-input text-muted-foreground")} style={height}>
        {words}
      </span>
    );
  }
  return (
    <Link
      href={`/perm-queue/${m.month}`}
      style={height}
      className={cn(
        box,
        "border-foreground",
        // DOL's own month is the one lime tile; standing as a column it keeps the page's ground and its flag.
        m.isFront ? "bg-primary text-black hover:bg-primary-hover lg:bg-transparent lg:text-foreground lg:hover:bg-tint" : "bg-card hover:bg-tint lg:bg-transparent",
      )}
    >
      {words}
      <span className="sr-only">{`decided: ${formatInt(m.decided)} of ${formatInt(m.total)} cases filed in ${formatMonth(m.month) ?? m.month}`}</span>
    </Link>
  );
}
