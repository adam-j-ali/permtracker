"use client";

import { Fragment, useState } from "react";

import ShareButtons from "@/components/content/ShareButtons";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { approvedPer100, countOrSmall, per100Words } from "@/lib/uscisQuarterlyShape";
import { COUNTS_A_QUARTER, type OfficeQuarterCounts } from "@/components/uscis/officeQuarterCounts";
import { KeepWhole } from "@/components/ui/keep-whole";

const MEASURES = [
  { value: "approved", label: "Approved", at: 1, tone: "green" },
  { value: "waiting", label: "Still waiting", at: 3, tone: "yellow" },
  { value: "received", label: "Received", at: 0, tone: "blue" },
  { value: "denied", label: "Denied", at: 2, tone: "blue" },
] as const;
type Measure = (typeof MEASURES)[number]["value"];

/** The address's two picks: each an office's page slug. */
const PARAMS = ["office", "with"] as const;
const PATH = "/i485-by-field-office";

const slugOf = (href: string | null) => href?.split("/").pop() ?? "";

/** Two offices side by side, employment-based: the newest quarter's counts, then one count quarter by quarter. */
export function OfficePairPick({ quarters, offices }: {
  /** Each quarter in words, oldest first. */
  quarters: readonly string[];
  offices: readonly OfficeQuarterCounts[];
}) {
  const params = useUrlSearchParams();
  const [measure, setMeasure] = useState<Measure>("approved");
  const listed = offices.filter(([, href]) => href).sort(([a], [b]) => a.localeCompare(b));
  const picks = PARAMS.map((p) => listed.find(([, href]) => slugOf(href) === params.get(p)));
  const [a, b] = picks;
  const newest = quarters.length - 1;
  const chosen = MEASURES.find((m) => m.value === measure)!;
  const at = (o: OfficeQuarterCounts, q: number, column: number) => o[2][q * COUNTS_A_QUARTER + column] ?? null;
  const series = a && b ? [a, b].map((o) => quarters.map((_, q) => at(o, q, chosen.at))) : [];
  const scaleMax = Math.max(1, ...series.flat().map((n) => n ?? 0));
  const rate = (o: OfficeQuarterCounts) => {
    const n = approvedPer100(at(o, newest, 1), at(o, newest, 3));
    return n === null ? "not given" : per100Words(n);
  };
  const address = a && b ? `${PATH}?${PARAMS[0]}=${slugOf(a[1])}&${PARAMS[1]}=${slugOf(b[1])}#two-offices` : "";
  return (
    <div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {PARAMS.map((p, i) => (
          <Fragment key={p}>{" "}
          <label className="block text-sm font-semibold">
            {i === 0 ? "First office" : "Second office"}{" "}
            <select value={slugOf(picks[i]?.[1] ?? null)} onChange={(e) => patchAddress({ [p]: e.target.value || null })} className={`mt-1 block w-full ${FIELD_BOX}`}>
              <option value="">Pick an office</option>
              {listed.map(([name, href]) => (
                <option key={href} value={slugOf(href)}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          </Fragment>
        ))}
      </div>{" "}
      {a && b ? (
        <div aria-live="polite">
          <table className="mt-4 w-full border-collapse text-base">
            <caption className="pb-2 text-left font-bold"><KeepWhole>{`Employment-based I-485s, ${quarters[newest]}`}</KeepWhole></caption>
            <thead className="border-b-2 border-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 text-left">Count{" "}</th>
                {[a, b].map((o, i) => (
                  <th key={i} scope="col" className="px-1 py-2 text-right">{o[0]}{" "}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEASURES.map((m) => (
                <tr key={m.value} className="border-b border-border">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">{m.label}{" "}</th>
                  {[a, b].map((o, i) => (
                    <td key={i} className="px-1 py-2 text-right font-mono tabular-nums">{countOrSmall(at(o, newest, m.at))}{" "}</td>
                  ))}
                </tr>
              ))}
              <tr className="border-b border-border">
                <th scope="row" className="py-2 pr-2 text-left font-normal">Approved for every 100 waiting{" "}</th>
                {[a, b].map((o, i) => (
                  <td key={i} className="px-1 py-2 text-right font-mono font-bold tabular-nums">{rate(o)}{" "}</td>
                ))}
              </tr>
            </tbody>
          </table>{" "}
          <p className="mt-3 text-base leading-relaxed">
            USCIS can move a case to another office before it&apos;s decided, so an office&apos;s approvals aren&apos;t one case&apos;s
            odds or wait.
          </p>{" "}
          <ChoiceRow<Measure> label="Quarter by quarter" className="mt-5" options={MEASURES} value={measure} onChange={setMeasure} />{" "}
          <div className="mt-3 grid grid-cols-1 gap-6 sm:grid-cols-2 [&>*]:min-w-0">
            {[a, b].map((o, i) => {
              const columns: Column[] = series[i]!.map((n, q) => ({
                key: quarters[q]!,
                label: quarters[q]!,
                value: n ?? 0,
                gap: n === null,
                tip: `${quarters[q]}\n${n === null ? "No figure" : `${formatInt(n)} ${chosen.label.toLowerCase()}`}`,
              }));
              return (
                <div key={i}>
                  <h3 className="font-heading text-lg font-bold">{o[0]}</h3>{" "}
                  <ColumnChart
                    columns={columns}
                    tone={chosen.tone}
                    label={`${o[0]}: ${chosen.label.toLowerCase()} by quarter`}
                    unit={chosen.label}
                    first={quarters[0]}
                    last={quarters[newest]}
                    scaleMax={scaleMax}
                    gapKey="No figure: withheld (1 to 9 cases) or not listed"
                    showMax={false}
                  />
                </div>
              );
            })}
          </div>{" "}
          <div className="mt-5">
            <ShareButtons title={`I-485s at ${a[0]} and ${b[0]}, ${quarters[newest]}`} url={address} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
