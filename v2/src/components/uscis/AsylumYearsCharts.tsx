"use client";

/**
 * The charts of the asylum offices' years (AsylumHistory, a state's page). Drawn in the browser's part of the page from the
 * years alone, one office at a time: every office's charts at once were half a megabyte of page.
 */

import { useId, useState, type ReactNode } from "react";

import { ColumnChart, type Column } from "@/components/numbers/ColumnChart";
import { KeepWhole } from "@/components/ui/keep-whole";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formatInt } from "@/lib/format";
import { isPartYear, SCREENINGS, type AsylumYear, type FearYear, type Screening } from "@/lib/uscisRecords";

const yearName = (y: { fy: number; months: number }): string => (isPartYear(y) ? `FY${y.fy}, ${y.months} months` : `FY${y.fy}`);

const span = (years: readonly { fy: number }[]) => ({ first: `FY${years[0]!.fy}`, last: `FY${years.at(-1)!.fy}` });

const said = (n: number | null, word: string): string => (n === null ? `No ${word} figure` : `${formatInt(n)} ${word}`);

const CHART_KEYS = { gapKey: "USCIS published nothing by office", partialKey: "Part of the year only" } as const;

function column(y: AsylumYear, value: number | null, tip: string[]): Column {
  return { key: String(y.fy), label: yearName(y), value: value ?? 0, gap: value === null, partial: isPartYear(y), tip: [yearName(y), ...tip].join("\n") };
}

/** I-589s received each year with those completed as a mark across each column, then those waiting at each year's end. */
export function AsylumOfficeYears({ years, place }: { years: readonly AsylumYear[]; place: string }) {
  if (!years.length) return null;
  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
      <div>
        <p className="text-base font-bold">
          <KeepWhole>I-589s received each year</KeepWhole>
        </p>{" "}
        <ColumnChart
          {...CHART_KEYS}
          {...span(years)}
          label={`I-589s received by ${place} each fiscal year, with cases completed`}
          unit="Received"
          markKey="Completed that year"
          columns={years.map((y) => ({
            ...column(y, y.received, [said(y.received, "received"), said(y.completed, "completed")]),
            mark: y.completed ?? undefined,
          }))}
        />
      </div>{" "}
      <div>
        <p className="text-base font-bold">
          <KeepWhole>I-589s waiting at each year&apos;s end</KeepWhole>
        </p>{" "}
        <ColumnChart
          {...CHART_KEYS}
          {...span(years)}
          tone="yellow"
          label={`I-589s waiting at ${place} at the end of each fiscal year`}
          unit="Waiting"
          columns={years.map((y) => column(y, y.pending, [said(y.pending, "waiting")]))}
        />
      </div>
    </div>
  );
}

/** How one screening came out each year: fear found in green, not found in red. */
export function FearScreeningYears({ years, screening, place }: { years: readonly FearYear[]; screening: Screening; place: string }) {
  if (!years.length) return null;
  const name = SCREENINGS.find((s) => s.id === screening)!.label;
  return (
    <div>
      <p className="text-base font-bold">{name}</p>{" "}
      <p aria-hidden="true" className="mt-1 flex flex-wrap gap-x-5 text-sm">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-chart-green" /> Fear found
        </span>{" "}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 border border-border bg-chart-red" /> Not found
        </span>
      </p>{" "}
      <ColumnChart
        {...CHART_KEYS}
        partialKey="Part of the year only, outlined"
        {...span(years)}
        label={`${name} screenings decided by ${place} each fiscal year`}
        unit="Decided"
        columns={years.map((y) => {
          const total = y.found === null && y.notFound === null ? null : (y.found ?? 0) + (y.notFound ?? 0);
          return {
            key: String(y.fy),
            label: yearName(y),
            value: total ?? 0,
            gap: total === null,
            partial: isPartYear(y),
            tip: `${yearName(y)}\n${said(y.found, "found")}\n${said(y.notFound, "not found")}`,
            parts: total === null ? undefined : [
              { value: y.found ?? 0, fill: "bg-chart-green", label: "Fear found" },
              { value: y.notFound ?? 0, fill: "bg-chart-red", label: "Not found" },
            ],
          };
        })}
      />
    </div>
  );
}

/** One office's figures, or every office's together under a null name. */
export interface OfficeYears<T> {
  office: string | null;
  years: T;
}

const placeOf = (office: string | null): string => (office === null ? "every asylum office" : `the ${office} asylum office`);

/** Every office together, then any one of them from the menu. */
function OneOffice<T>({ offices, children }: { offices: readonly OfficeYears<T>[]; children: (picked: OfficeYears<T>) => ReactNode }) {
  const id = useId();
  const [at, setAt] = useState(0);
  return (
    <div className="mt-5">
      <label htmlFor={id} className="text-sm font-semibold">
        Asylum office
      </label>{" "}
      <select id={id} value={at} onChange={(e) => setAt(Number(e.target.value))} className={`mt-1 block max-w-full ${FIELD_BOX}`}>
        {offices.map((o, i) => (
          <option key={o.office ?? ""} value={i}>
            {o.office ?? "All asylum offices"}
          </option>
        ))}
      </select>{" "}
      <div className="mt-5" aria-live="polite">
        {children(offices[at] ?? offices[0]!)}
      </div>
    </div>
  );
}

export function AsylumYearsByOffice({ offices }: { offices: readonly OfficeYears<AsylumYear[]>[] }) {
  return <OneOffice offices={offices}>{(o) => <AsylumOfficeYears years={o.years} place={placeOf(o.office)} />}</OneOffice>;
}

export function FearYearsByOffice({ offices }: { offices: readonly OfficeYears<Record<Screening, FearYear[]>>[] }) {
  return (
    <OneOffice offices={offices}>
      {(o) => (
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
          {SCREENINGS.map((s) => (
            <FearScreeningYears key={s.id} years={o.years[s.id]} screening={s.id} place={placeOf(o.office)} />
          ))}
        </div>
      )}
    </OneOffice>
  );
}
