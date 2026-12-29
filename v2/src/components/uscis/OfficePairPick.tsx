"use client";

import { Fragment, useState } from "react";

import ShareButtons from "@/components/content/ShareButtons";
import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { ChoiceRow } from "@/components/ui/choice-row";
import { patchAddress, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { approvedPer100, countOrSmall, per100Words } from "@/lib/uscisQuarterlyShape";
import { COUNTS_A_QUARTER, unpackCounts, type OfficeQuarterCounts, type PairForm } from "@/components/uscis/officeQuarterCounts";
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

/** Two offices side by side for one form: the newest quarter's counts, then one count quarter by quarter. */
export function OfficePairPick({ forms, offices }: {
  /** The first is shown until another is picked. */
  forms: readonly PairForm[];
  offices: readonly OfficeQuarterCounts[];
}) {
  const params = useUrlSearchParams();
  const form = forms.find((f) => f.value === params.get("form")) ?? forms[0]!;
  const { quarters } = form;
  const [measure, setMeasure] = useState<Measure>("approved");
  const listed = offices.map(([name, href], i) => ({ name, href, i })).filter((o) => o.href).sort((a, b) => a.name.localeCompare(b.name));
  const picks = PARAMS.map((p) => listed.find((o) => slugOf(o.href) === params.get(p)));
  const [a, b] = picks;
  const newest = quarters.length - 1;
  const chosen = MEASURES.find((m) => m.value === measure)!;
  const countsOf = (o: { i: number }) => (form.counts ? unpackCounts(form.counts[o.i] ?? "") : offices[o.i]![2]);
  const at = (o: { i: number }, q: number, column: number) => countsOf(o)[q * COUNTS_A_QUARTER + column] ?? null;
  const series = a && b ? [a, b].map((o) => quarters.map((_, q) => at(o, q, chosen.at))) : [];
  const scaleMax = Math.max(1, ...series.flat().map((n) => n ?? 0));
  // An office the form's file doesn't list has no counts at all, which isn't the same as a withheld one.
  const cell = (o: { i: number }, column: number) => (countsOf(o).length ? countOrSmall(at(o, newest, column)) : "Not listed");
  const rate = (o: { i: number }) => {
    const n = approvedPer100(at(o, newest, 1), at(o, newest, 3));
    return n === null ? "not given" : per100Words(n);
  };
  const picked = form === forms[0] ? "" : `&form=${form.value}`;
  const address = a && b ? `${PATH}?${PARAMS[0]}=${slugOf(a.href)}&${PARAMS[1]}=${slugOf(b.href)}${picked}#two-offices` : "";
  return (
    <div>
      {forms.length > 1 ? (
        <ChoiceRow<PairForm["value"]> label="Form" className="mb-4" options={forms} value={form.value} onChange={(v) => patchAddress({ form: v === forms[0]!.value ? null : v })} />
      ) : null}{" "}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {PARAMS.map((p, i) => (
          <Fragment key={p}>{" "}
          <label className="block text-sm font-semibold">
            {i === 0 ? "First office" : "Second office"}{" "}
            <select value={slugOf(picks[i]?.href ?? null)} onChange={(e) => patchAddress({ [p]: e.target.value || null })} className={`mt-1 block w-full ${FIELD_BOX}`}>
              <option value="">Pick an office</option>
              {listed.map(({ name, href }) => (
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
            <caption className="pb-2 text-left font-bold"><KeepWhole>{`${form.what}, ${quarters[newest]}`}</KeepWhole></caption>
            <thead className="border-b-2 border-foreground">
              <tr>
                <th scope="col" className="py-2 pr-2 text-left">Count{" "}</th>
                {[a, b].map((o, i) => (
                  <th key={i} scope="col" className="px-1 py-2 text-right">{o.name}{" "}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {MEASURES.map((m) => (
                <tr key={m.value} className="border-b border-border">
                  <th scope="row" className="py-2 pr-2 text-left font-normal">{m.label}{" "}</th>
                  {[a, b].map((o, i) => (
                    <td key={i} className="px-1 py-2 text-right font-mono tabular-nums">{cell(o, m.at)}{" "}</td>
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
                  <h3 className="font-heading text-lg font-bold">{o.name}</h3>{" "}
                  <ColumnChart
                    columns={columns}
                    tone={chosen.tone}
                    label={`${o.name}: ${form.what}, ${chosen.label.toLowerCase()} by quarter`}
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
            <ShareButtons title={`${form.what} at ${a.name} and ${b.name}, ${quarters[newest]}`} url={address} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
