import { Fragment } from "react";

import { ChartTips } from "@/components/data/ChartTips";
import { KeepWhole } from "@/components/ui/keep-whole";
import { approvalRate, leadYear, sum, type UscisH1bRecord as Record_ } from "@/lib/uscisH1b";
import { USCIS_H2A_HUB } from "@/lib/uscisH2a";
import { cn } from "@/lib/utils";
import { formatInt } from "@/lib/format";
import { longDate } from "@convex/lib/months";

/**
 * The H-2A workers USCIS approved and denied for one employer, year by year, from its H-2A Employer Data Hub. Every
 * figure is a count of workers on USCIS's first decision, beside the H-2A filings DOL shows.
 */

function pct(r: number): string {
  return `${(r * 100).toFixed(r >= 0.995 || r < 0.005 ? 1 : 0)}%`;
}

export function UscisH2aRecord({
  record,
  through,
  className,
}: {
  record: Record_ | null;
  /** The hub's last date (its freshness `as_of`), so a part-year is labelled as one. */
  through: string | null;
  className?: string;
}) {
  if (!record || record.years.length === 0) return null;
  const lead = leadYear(record.years, through);
  if (!lead) return null;
  const y = lead.year;
  const approved = sum(y.approved);
  const denied = sum(y.denied);
  const rate = approvalRate(approved, denied);
  const first = record.years[0]!.fy;
  const newest = record.years[record.years.length - 1]!.fy;
  const throughLabel = longDate(through);
  const peak = Math.max(...record.years.map((v) => sum(v.approved) + sum(v.denied)), 1);
  const others = record.nameCount - record.names.length;

  return (
    <section className={cn("mt-10 border-2 shadow-hard p-6 sm:p-8 bg-card border-border", className)}>
      <h2 className="font-heading text-xl font-bold"><KeepWhole>{"H-2A workers USCIS approved and denied"}</KeepWhole></h2>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
        Workers, counted on USCIS&apos;s first decision, FY{first} to FY{newest}
        {throughLabel && through && through < `${newest}-09-30` ? ` (through ${throughLabel})` : ""}, from{" "}
        <a target="_blank" href={USCIS_H2A_HUB} rel="noopener noreferrer" className="link">
          <KeepWhole>{"USCIS's H-2A Employer Data Hub"}</KeepWhole>
        </a>
        .
      </p>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-3 [&>*]:min-w-0">
        <div className="bg-sage p-4 border-2 border-border">
          <p className="text-sm font-bold text-muted-foreground">Workers approved, FY{y.fy}{lead.partial ? " so far" : ""}</p>{" "}
          <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{formatInt(approved)}</p>
        </div>{" "}
        <div className="bg-sage p-4 border-2 border-border">
          <p className="text-sm font-bold text-muted-foreground">Workers denied</p>{" "}
          <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{formatInt(denied)}</p>
        </div>{" "}
        <div className="bg-sage p-4 border-2 border-border">
          <p className="text-sm font-bold text-muted-foreground">Approved on first decision</p>{" "}
          <p className="mt-1 font-heading text-3xl font-bold tabular-nums">{rate === null ? "Too few" : pct(rate)}</p>{" "}
          {rate === null ? <p className="text-sm text-muted-foreground">Under 20 workers decided that year.</p> : null}
        </div>
      </div>{" "}
      <h3 className="mt-8 font-heading text-lg font-bold">Every year</h3>{" "}
      <ChartTips label="Workers approved and denied each fiscal year" className="mt-3">
        <ul className="space-y-1.5" aria-label="Workers approved and denied each fiscal year">
          {[...record.years].reverse().map((v) => {
            const a = sum(v.approved);
            const d = sum(v.denied);
            return (
              <Fragment key={v.fy}>
                {" "}
                <li
                  data-tip={`FY${v.fy}\n${formatInt(a)} workers approved, ${formatInt(d)} denied`}
                  className="grid grid-cols-[4rem_1fr_auto] items-center gap-3 [&>*]:min-w-0"
                >
                  <span className="font-mono text-sm font-bold">FY{v.fy}</span>{" "}
                  <span className="flex h-3 w-full bg-sage" aria-hidden="true">
                    <span className="h-full bg-chart-green" style={{ width: `${(a / peak) * 100}%` }} />{" "}
                    <span className="h-full bg-chart-red" style={{ width: `${(d / peak) * 100}%` }} />
                  </span>{" "}
                  <span className="text-sm tabular-nums text-soft">
                    {formatInt(a)} approved, {formatInt(d)} denied
                  </span>
                </li>
              </Fragment>
            );
          })}
        </ul>
      </ChartTips>{" "}
      <p className="mt-2 text-sm text-muted-foreground">Green: approved. Red: denied. Bars to the busiest year&apos;s scale.</p>{" "}
      <p className="mt-4 text-sm text-muted-foreground">
        Counted under {record.names.map((x) => x.name).join(", ")}
        {others > 0 ? ` and ${formatInt(others)} other ${others === 1 ? "spelling" : "spellings"}` : ""}, matched by name. One
        petition can ask for many workers. Appeals, revocations and petitions still pending aren&apos;t counted.
      </p>
    </section>
  );
}
