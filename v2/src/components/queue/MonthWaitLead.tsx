import { TrendChip, type FigureTrend } from "@/components/data/FigureRow";
import type { Column } from "@/components/numbers/ColumnChart";
import { ColumnChartClient } from "@/components/numbers/ColumnChartClient";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { MonthEnd } from "@/lib/caseEstimateInputs";
import { formatMonth, formatMonthShort } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { monthLineAhead } from "@/lib/monthLineAhead";
import { CARD_TITLE } from "@/lib/pageTitle";
import { shortDate } from "@convex/lib/months";

/**
 * The answer for a filing month DOL hasn't reached: the day its line should be through the month, then the line itself,
 * the months still ahead drawn as columns up to this one.
 */
export function MonthWaitLead({ month, label, dolMonth, end, months, dolMoved }: {
  month: string;
  label: string;
  dolMonth: string;
  end: Extract<MonthEnd, { kind: "estimate" }>;
  months: readonly { month: string; pending: number }[];
  dolMoved?: FigureTrend;
}) {
  const line = monthLineAhead(months, dolMonth, month);
  const day = (iso: string) => shortDate(iso) ?? iso;
  const columns: Column[] = [
    ...(line.earlier > 0
      ? [{ key: "earlier", value: line.earlier, label: `Before ${formatMonth(dolMonth) ?? dolMonth}`, tip: `Filed before ${formatMonth(dolMonth) ?? dolMonth}\n${formatInt(line.earlier)} still waiting` }]
      : []),
    ...line.months.map((m) => {
      const name = formatMonth(m.month) ?? m.month;
      return { key: m.month, value: m.pending, label: name, now: m.month === dolMonth, href: `/perm-queue/${m.month}`, tip: `${name}${m.month === dolMonth ? ", where DOL is" : ""}\n${formatInt(m.pending)} still waiting` };
    }),
  ];
  return (
    <>
      {/* Siblings of the page's title, never in a box of their own: a box starts below the page's picture and left a hole
          beside it. */}
      <p className="mt-5" data-answer="">
        <span className="block text-lg">DOL should be through them by about</span>{" "}
        <span className="block font-heading text-5xl font-bold tabular-nums tracking-tight sm:text-6xl">{day(end.date)}</span>
      </p>{" "}
      <p className="mt-2 text-lg text-soft">{`Likely between ${day(end.early)} and ${day(end.late)}, at its recent pace.`}</p>{" "}
      <section aria-labelledby="line-ahead" className="mt-8">
        <h2 id="line-ahead" className={CARD_TITLE}>
          {`${formatInt(line.ahead)} cases are ahead of ${label}`}
        </h2>{" "}
        <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2 text-base text-soft">
          <KeepWhole>{`DOL is working ${formatMonth(dolMonth) ?? dolMonth}.${line.earlier > 0 ? " The first column is everything older." : ""}`}</KeepWhole>{" "}
          {dolMoved ? <TrendChip trend={dolMoved} /> : null}
        </p>{" "}
        <ColumnChartClient
          className="mt-4"
          columns={columns}
          tone="yellow"
          label={`PERM cases still waiting, by filing month, up to ${label}`}
          unit="still waiting"
          names={[
            { at: columns.length - 1, label: formatMonthShort(month) ?? label },
            { at: line.earlier > 0 ? 1 : 0, label: "DOL is here" },
          ]}
          height="h-40 sm:h-52"
        />
      </section>
    </>
  );
}
