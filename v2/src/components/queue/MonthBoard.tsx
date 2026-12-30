import { IntentLink } from "@/components/ui/intent-link";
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

export function MonthBoard({
  months,
  earlierHref,
  className,
  base = "/perm-queue",
}: {
  months: readonly HomeMonth[];
  earlierHref?: string;
  className?: string;
  /** Where each month's own page lives: PERM's by default, the wage requests' on /pwd-cases. */
  base?: string;
}) {
  if (months.length === 0) return null;
  const busiest = Math.max(1, ...months.map((m) => m.total));
  const first = formatMonth(months[0]!.month);
  return (
    <div className={className}>
      <ol
        className="grid grid-cols-3 gap-x-2 gap-y-3 max-[359px]:grid-cols-2 sm:grid-cols-5 lg:grid-cols-3 xl:grid-cols-[repeat(var(--months),minmax(0,1fr))] xl:gap-x-1.5"
        style={{ "--months": months.length } as React.CSSProperties}
      >
        {months.map((m) => (
          <li key={m.month} className="relative min-w-0">
            <MonthTile month={m} tall={m.total / busiest} base={base} />{" "}
          </li>
        ))}
        {earlierHref && first ? (
          <li className="col-span-2 min-w-0 xl:hidden">
            <IntentLink
              href={earlierHref}
              className="flex h-full min-h-14 items-center justify-between gap-2 border-2 border-input bg-background px-3 py-2 text-sm font-semibold leading-snug hover:bg-tint"
            >
              {`Before ${first}`}
              <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
            </IntentLink>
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

function MonthTile({ month: m, tall, base }: { month: HomeMonth; tall: number; base: string }) {
  const [name, year] = (monthTick(m.month) ?? m.month).split(" ");
  // One order in the page (the month, its share, its bar), laid out twice: a tile's two lines on a phone, a column with
  // the share on top and the month under it on a wide screen.
  const words = (
    <>
      {m.isFront ? (
        <span className="absolute -top-3 left-1.5 z-10 whitespace-nowrap bg-foreground px-1.5 text-sm font-semibold leading-5 text-background xl:static xl:order-1 xl:mb-1 xl:self-stretch xl:-mx-[3px] xl:whitespace-normal xl:px-0 xl:text-center xl:leading-tight">
          DOL is here
        </span>
      ) : null}{" "}
      <span className="board-month">
        {name} <span className="xl:block xl:font-normal">{year}</span>
      </span>{" "}
      <span className="month-share">{shareTick(m)}</span>{" "}
      <span
        aria-hidden="true"
        className="month-bar"
      >
        <span className={cn("basis-0", DECIDED_FILL)} style={{ flexGrow: m.decided }} />
        <span className={cn("basis-0", WAITING_FILL)} style={{ flexGrow: m.waiting }} />
      </span>{" "}
    </>
  );
  const box = "month-box xl:border-transparent";
  const height = { "--tall": Math.round(tall * 1000) / 1000 } as React.CSSProperties;
  if (m.total === 0) {
    return (
      <span className={cn(box, "border-dashed border-input text-muted-foreground")} style={height}>
        {words}
      </span>
    );
  }
  return (
    <IntentLink
      href={`${base}/${m.month}`}
      style={height}
      className={cn(
        box,
        "border-foreground",
        // DOL's own month is the one lime tile; standing as a column it keeps the page's ground and its flag.
        m.isFront ? "bg-primary text-black max-xl:pt-3.5 hover:bg-primary-hover xl:bg-transparent xl:text-foreground xl:hover:bg-tint" : "bg-card hover:bg-tint xl:bg-transparent",
      )}
    >
      {words}
      <span className="sr-only">{`decided: ${formatInt(m.decided)} of ${formatInt(m.total)} cases filed in ${formatMonth(m.month) ?? m.month}`}</span>
    </IntentLink>
  );
}
