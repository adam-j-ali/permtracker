"use client";

import { Fragment, useId } from "react";

import {
  DECIDED_FILTER_FIELDS,
  anyDecidedFilter,
  facetOptions,
  type DecidedFilters as Filters,
} from "@/lib/decidedFilter";
// One line, deliberately: no-server-only-in-client.test.ts checks each import line on its own.
import type { DecidedCase } from "@/lib/db/decidedDays";
import { buttonVariants } from "@/components/ui/button";
import { FilterCombobox } from "@/components/ui/filter-combobox";
import { keepWhole } from "@/components/ui/keep-whole";
import { FIELD_BOX } from "@/lib/fieldBox";
import { workerStatus } from "@/lib/workerStatus";

const CONTROL =
  `mt-1 w-full ${FIELD_BOX}`;
const LABEL =
  "block text-sm font-bold text-muted-foreground";

/**
 * The fields whose values are open-ended names (occupations, firms, cities,
 * countries, industry codes) get a box you can type into, every value in it;
 * the short fixed lists (state, visa, education) stay plain selects. A select
 * of the long ones had cut the list at 250 without saying so.
 */
const TYPED_NOUN: Partial<Record<string, string>> = {
  soc: "occupations",
  firm: "law firms",
  city: "cities",
  citizenship: "countries",
  naics: "industry codes",
};

function money(v: string): number | undefined {
  if (v.trim() === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

/**
 * The decided half's filters: every published field the loaded rows carry.
 *
 * A field no loaded row carries isn't offered at all (citizenship is PERM's
 * alone, and education only on DOL's old PERM form), and the note under
 * the panel names what's missing for these dates rather than leaving a select
 * that can only ever say "any".
 */
export function DecidedFilters({
  rows = [],
  options,
  value,
  onChange,
}: {
  /** The rows to build the options from, when the route didn't send them. */
  rows?: readonly DecidedCase[];
  /** Each filter's values over every row the route read for these dates, busiest first (/api/decided-cases). */
  options?: Readonly<Record<string, { value: string; n: number }[]>>;
  value: Filters;
  onChange: (next: Filters) => void;
}) {
  const id = useId();
  const live = DECIDED_FILTER_FIELDS.map((f) => ({
    f,
    opts: options ? (options[f.key] ?? []) : facetOptions(rows, f),
  }));
  const shown = live.filter((x) => x.opts.length > 0);
  const missing = live
    .filter((x) => x.opts.length === 0)
    .map((x) => x.f.label.toLowerCase());

  return (
    <div className="mt-4 bg-tint p-4 border-2 border-border">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        {shown.map(({ f, opts }) => (
          <Fragment key={f.key}>
            {" "}
            <div>
              <label htmlFor={`${id}-${f.key}`} className={LABEL}>
                {keepWhole(f.label)}
              </label>{" "}
              {TYPED_NOUN[f.key] ? (
                <FilterCombobox
                  id={`${id}-${f.key}`}
                  noun={TYPED_NOUN[f.key]!}
                  emptyLabel={`Any (${opts.length.toLocaleString("en-US")})`}
                  options={opts.map((o) => ({
                    value: o.value,
                    label: `${o.value} (${o.n.toLocaleString("en-US")})`,
                  }))}
                  value={value[f.key] ?? ""}
                  onChange={(v) => onChange({ ...value, [f.key]: v || undefined })}
                  className={CONTROL}
                />
              ) : (
                <select
                  id={`${id}-${f.key}`}
                  value={value[f.key] ?? ""}
                  onChange={(e) =>
                    onChange({ ...value, [f.key]: e.target.value || undefined })
                  }
                  className={CONTROL}
                >
                  <option value="">
                    Any ({opts.length.toLocaleString("en-US")})
                  </option>
                  {opts.map((o) => (
                    <option key={o.value} value={o.value}>
                      {`${f.key === "visaClass" ? workerStatus(o.value) : o.value} (${o.n.toLocaleString("en-US")})`}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </Fragment>
        ))}{" "}
        <div>
          <label htmlFor={`${id}-wmin`} className={LABEL}>
            Yearly wage at least
          </label>{" "}
          <input
            id={`${id}-wmin`}
            placeholder="Any"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            value={value.wageMin ?? ""}
            onChange={(e) =>
              onChange({ ...value, wageMin: money(e.target.value) })
            }
            className={CONTROL}
          />
        </div>{" "}
        <div>
          <label htmlFor={`${id}-wmax`} className={LABEL}>
            Yearly wage at most
          </label>{" "}
          <input
            id={`${id}-wmax`}
            placeholder="Any"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            value={value.wageMax ?? ""}
            onChange={(e) =>
              onChange({ ...value, wageMax: money(e.target.value) })
            }
            className={CONTROL}
          />
        </div>
      </div>{" "}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm leading-relaxed text-soft">
          Filters run over the rows loaded for these dates. Wages compare as yearly
          figures: an hourly wage counts as its yearly equivalent.
          {missing.length > 0
            ? ` Not published for any loaded case: ${missing.join(", ")}. DOL prints the worker's citizenship on PERM cases, and education only on its old PERM form.`
            : ""}
        </p>{" "}
        {anyDecidedFilter(value) ? (
          <button
            type="button"
            onClick={() => onChange({})}
            className={buttonVariants({ variant: "outline", size: "default" })}
          >
            Clear these filters
          </button>
        ) : null}
      </div>
    </div>
  );
}
