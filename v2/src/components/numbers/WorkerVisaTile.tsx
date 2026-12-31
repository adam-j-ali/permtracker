import { BarRows } from "@/components/data/BarRows";
import { ColumnChart } from "@/components/numbers/ColumnChart";
import { Tile } from "@/components/numbers/Tile";
import { keepWhole } from "@/components/ui/keep-whole";
import { fiscalSpan, type WorkerVisas } from "@/lib/db/workerVisas";
import { formatInt, formatShareOf } from "@/lib/format";

/** The kinds named on the chart; the rest are one row. */
const NAMED = 6;

/**
 * Which visa PERM workers held when DOL decided their cases (/perm-by-the-numbers): the newest fiscal year by kind, and
 * the share for H-1B holders in every year the files name it. A blank counts as not stated, so each share is of every
 * decision.
 */
export function WorkerVisaTile({ visas, className }: { visas: WorkerVisas; className?: string }) {
  const { newest, years } = visas;
  const latest = years.at(-1)!;
  const named = newest.kinds.slice(0, NAMED);
  const rest = newest.kinds.slice(NAMED).reduce((sum, k) => sum + k.n, 0);
  const kinds = rest > 0 ? [...named, { label: "Every other visa", n: rest }] : named;
  const share = (n: number) => formatShareOf(n, newest.total);
  const span: [string, string] = [years[0]!.fiscalYear, latest.fiscalYear];
  return (
    <Tile
      id="visas"
      kicker="Which visa PERM workers held"
      figure={formatShareOf(latest.h1b, latest.total)}
      claim={`of PERM decisions in FY${latest.fiscalYear} were for workers on an H-1B`}
      sub={`${formatInt(latest.h1b)} of ${formatInt(latest.total)} decisions, by the visa each worker held when the case was filed.`}
      foot={`Counted from DOL's PERM disclosure files by the date DOL decided each case. A case with no visa named counts as not stated.`}
      more={{ href: "/perm-countries", label: "PERM by country of citizenship" }}
      foldOnPhone="Show each visa and each year"
      className={className}
    >
      <div className="grid grid-cols-1 gap-8 [&>*]:min-w-0 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 text-base font-bold">{`Every visa, FY${newest.fiscalYear}`}</h3>{" "}
          <BarRows
            label={`PERM decisions in FY${newest.fiscalYear} by the worker's visa`}
            rows={kinds.map((k) => ({
              key: k.label,
              label: keepWhole(k.label),
              sub: share(k.n),
              value: k.n,
              text: formatInt(k.n),
            }))}
          />
        </div>{" "}
        <div className="flex flex-col">
          <h3 className="mb-3 text-base font-bold">{keepWhole(`Share for H-1B holders, ${fiscalSpan(span)}`)}</h3>{" "}
          <ColumnChart
            line
            height="min-h-40"
            grow
            label="Share of PERM decisions for workers on an H-1B, by fiscal year"
            unit="Share for H-1B holders"
            first={`FY${span[0]}`}
            last={`FY${span[1]}`}
            format={(v) => `${Math.round(v * 10) / 10}%`}
            columns={years.map((y, i) => ({
              key: y.fiscalYear,
              value: y.total > 0 ? (y.h1b / y.total) * 100 : 0,
              label: `FY${y.fiscalYear}`,
              tip: `FY${y.fiscalYear}\n${formatShareOf(y.h1b, y.total)} of ${formatInt(y.total)} decisions were for H-1B holders`,
              now: i === years.length - 1,
            }))}
          />
        </div>
      </div>
    </Tile>
  );
}
