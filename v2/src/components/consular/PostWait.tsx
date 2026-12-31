import { BriefcaseIcon, HeartIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { TrendChip } from "@/components/data/FigureRow";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { IV_CATEGORIES, IV_CATEGORY_LABEL, monthsBehind, movedSinceUpdate, waitedLabel, type IvCategory, type IvCell } from "@/lib/consular/scheduling";
import { CARD_TITLE } from "@/lib/pageTitle";
import { longDate, monthYear } from "@convex/lib/months";

const ICON: Record<IvCategory, typeof BriefcaseIcon> = { employment: BriefcaseIcon, family: UsersThreeIcon, immediate: HeartIcon };

/** The shortest bar drawn for a kind with any backlog, in percent, so a month still shows. */
const LEAST_BAR = 3;

/**
 * How long the cases NVC is scheduling at one consulate have waited since their papers were complete: a bar a kind, on
 * one scale, with State's own month and what it did since the update before under each.
 */
export function PostWait({ now, history, asOf }: {
  now: Record<IvCategory, IvCell>;
  history: readonly { asOf: string; cells: Record<IvCategory, IvCell> }[];
  asOf: string;
}) {
  const kinds = IV_CATEGORIES.map((c) => ({ c, cell: now[c], months: monthsBehind(now[c], asOf), trend: movedSinceUpdate(history, c) }));
  const longest = Math.max(1, ...kinds.map((k) => k.months ?? 0));
  return (
    <section aria-labelledby="post-wait-h" className="object mt-6 max-w-3xl p-4 sm:p-6">
      <h2 id="post-wait-h" className={CARD_TITLE}>
        How long cases being scheduled now have waited
      </h2>{" "}
      <ul className="mt-4 space-y-5">
        {kinds.map(({ c, cell, months, trend }) => {
          const Icon = ICON[c];
          return (
            <li key={c}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                <h3 className="flex items-center gap-2 text-base font-semibold">
                  <Icon aria-hidden="true" weight="bold" className="size-5 shrink-0" /> {IV_CATEGORY_LABEL[c]}
                </h3>{" "}
                <p className={months === null ? "text-base text-soft" : "font-heading text-3xl font-bold leading-tight sm:text-4xl"}>{waitedLabel(cell, asOf)}</p>
              </div>{" "}
              {months === null ? null : (
                <div aria-hidden="true" className="mt-1 h-5 border-2 border-foreground bg-background">
                  {months > 0 ? <div className="h-full bg-chart-yellow" style={{ width: `${Math.max(LEAST_BAR, (months / longest) * 100)}%` }} /> : null}
                </div>
              )}{" "}
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-base text-soft">
                <KeepWhole>{cell?.month ? `Papers complete in ${monthYear(cell.month) ?? cell.month}` : "State shows no month for this kind"}</KeepWhole>{" "}
                {trend ? <TrendChip trend={trend} /> : null}
              </p>
            </li>
          );
        })}
      </ul>{" "}
      <p className="mt-4 text-sm text-soft">{keepWhole(`From the State Department's update of ${longDate(asOf)}. A wait counts from the month the National Visa Center (NVC) had every paper.`)}</p>
    </section>
  );
}
