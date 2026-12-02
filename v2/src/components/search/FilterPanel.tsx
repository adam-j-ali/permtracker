"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { useEffect, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { GROUP_FILL } from "./searchParts";
import {
  GROUP_ORDER,
  PICKABLE_PROGRAMS,
  PICKABLE_SOURCES,
  PROGRAM_LABEL,
  SOURCE_LABEL,
} from "@/lib/search/address";
import type { FacetField } from "@/lib/search/plan";
import type { Program, SearchQuery, Source, StatusGroup } from "@/lib/search/query";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { groupLabel } from "@/lib/search/words";

export type FacetCounts = Partial<Record<FacetField, { value: string; n: number }[]>>;

/**
 * Every filter the search has, each with the cases its values hold within the other filters.
 *
 * Program and status are always open, with counts: they're the first two questions. The dates and the wage come next.
 * State, occupation and visa class are folded, and their counts are asked for only when one is opened (`onNeed`), so
 * a search doesn't read four lists nobody looked at. Every change is a new search from its first page: the wide
 * screen applies it at once, the phone's sheet holds it until "Show" (FilterSheet).
 */
export function FilterPanel({
  query,
  onChange,
  facets,
  onNeed,
  socNames = {},
  idPrefix,
}: {
  query: SearchQuery;
  onChange: (next: SearchQuery) => void;
  facets: FacetCounts;
  onNeed: (field: FacetField) => void;
  /** Occupation names by their job code ("15-1252"), where the page has them. */
  socNames?: Record<string, string>;
  /** Keeps ids apart when the panel is drawn twice (the wide column and the phone's sheet). */
  idPrefix: string;
}) {
  const set = (over: Partial<SearchQuery>) => onChange({ ...query, ...over, page: 1 });
  const countOf = (field: FacetField, value: string) => facets[field]?.find((f) => f.value === value)?.n;
  const toggle = <T extends string>(list: readonly T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="space-y-6">
      <Group legend="Program">
        {PICKABLE_PROGRAMS.map((p) => (
          <Tick
            key={p}
            id={`${idPrefix}-program-${p}`}
            label={PROGRAM_LABEL[p]}
            count={countOf("program", p)}
            checked={query.programs.includes(p)}
            onChange={() => set({ programs: toggle<Program>(query.programs, p) })}
          />
        ))}
      </Group>{" "}
      <Group legend="Status">
        {/* A status the picked programs can't hold (none counted once the counts are in) isn't offered: shown as zero
            it reads as "none yet". One already picked always stays, so it can be taken off. */}
        {GROUP_ORDER.filter((g) => query.groups.includes(g) || !facets.status_group || (countOf("status_group", g) ?? 0) > 0).map((g) => (
          <Tick
            key={g}
            id={`${idPrefix}-group-${g}`}
            label={groupLabel(g, query.programs)}
            swatch={GROUP_FILL[g]}
            count={countOf("status_group", g)}
            checked={query.groups.includes(g)}
            onChange={() => set({ groups: toggle<StatusGroup>(query.groups, g) })}
          />
        ))}
      </Group>{" "}
      <DateRange
        legend="Filed"
        id={`${idPrefix}-filed`}
        from={query.filedFrom}
        to={query.filedTo}
        onChange={(filedFrom, filedTo) => set({ filedFrom, filedTo })}
      />{" "}
      <DateRange
        legend="Decided"
        id={`${idPrefix}-decided`}
        from={query.decidedFrom}
        to={query.decidedTo}
        onChange={(decidedFrom, decidedTo) => set({ decidedFrom, decidedTo })}
      />{" "}
      <WageRange id={`${idPrefix}-wage`} min={query.wageMin} max={query.wageMax} onChange={(wageMin, wageMax) => set({ wageMin, wageMax })} />{" "}
      <Fold title="Worksite state" active={query.state !== null} onOpen={() => onNeed("state")}>
        <Pick
          id={`${idPrefix}-state`}
          label="Worksite state"
          value={query.state}
          options={facets.state}
          name={(v) => US_STATE_NAMES[v] ?? v}
          onChange={(state) => set({ state })}
        />
      </Fold>{" "}
      <Fold title="Occupation" active={query.soc !== null} onOpen={() => onNeed("soc_group")}>
        <Pick
          id={`${idPrefix}-soc`}
          label="Occupation"
          value={query.soc}
          options={facets.soc_group}
          name={(v) => (socNames[v] ? `${socNames[v]} (${v})` : v)}
          onChange={(soc) => set({ soc })}
        />
      </Fold>{" "}
      <Fold title="Visa held when filed" active={query.visa !== null} onOpen={() => onNeed("visa_class")}>
        <Pick
          id={`${idPrefix}-visa`}
          label="Visa held when filed"
          value={query.visa}
          options={facets.visa_class}
          name={(v) => v}
          onChange={(visa) => set({ visa })}
        />
      </Fold>{" "}
      <Group legend="Where the case comes from">
        {PICKABLE_SOURCES.map((s) => (
          <Tick
            key={s}
            id={`${idPrefix}-source-${s}`}
            label={SOURCE_LABEL[s]}
            checked={query.sources.includes(s)}
            onChange={() => set({ sources: toggle<Source>(query.sources, s) })}
          />
        ))}
      </Group>
    </div>
  );
}

function Group({ legend, children }: { legend: string; children: ReactNode }) {
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">{legend}</legend>{" "}
      <div className="mt-1">{children}</div>
    </fieldset>
  );
}

function Tick({
  id,
  label,
  count,
  checked,
  onChange,
  swatch,
}: {
  id: string;
  label: string;
  count?: number;
  checked: boolean;
  onChange: () => void;
  swatch?: string;
}) {
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center gap-3 text-base">
      <input id={id} type="checkbox" checked={checked} onChange={onChange} className="size-5 shrink-0 accent-primary-text" />{" "}
      {swatch ? <span aria-hidden="true" className={cn("size-3.5 shrink-0 border border-foreground", swatch)} /> : null}{" "}
      <span className="min-w-0 flex-1">{keepWhole(label)}</span>{" "}
      {count !== undefined ? <span className="font-mono text-sm tabular-nums text-soft">{formatInt(count)}</span> : null}
    </label>
  );
}

const FIELD = "h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function DateRange({
  legend,
  id,
  from,
  to,
  onChange,
}: {
  legend: string;
  id: string;
  from: string | null;
  to: string | null;
  onChange: (from: string | null, to: string | null) => void;
}) {
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">{legend}</legend>{" "}
      <div className="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-1 [&>*]:min-w-0">
        <label htmlFor={`${id}-from`} className="text-sm">
          From{" "}
          <input id={`${id}-from`} type="date" value={from ?? ""} onChange={(e) => onChange(e.target.value || null, to)} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>{" "}
        <label htmlFor={`${id}-to`} className="text-sm">
          Through{" "}
          <input id={`${id}-to`} type="date" value={to ?? ""} onChange={(e) => onChange(from, e.target.value || null)} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>
      </div>
    </fieldset>
  );
}

/** A dollar figure typed loosely ("120,000", "$95000"), or null. */
const dollars = (s: string): number | null => {
  const n = Number(s.replace(/[$,\s]/g, ""));
  return s.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
};

function WageRange({
  id,
  min,
  max,
  onChange,
}: {
  id: string;
  min: number | null;
  max: number | null;
  onChange: (min: number | null, max: number | null) => void;
}) {
  const [lo, setLo] = useState(min === null ? "" : String(min));
  const [hi, setHi] = useState(max === null ? "" : String(max));
  useEffect(() => setLo(min === null ? "" : String(min)), [min]);
  useEffect(() => setHi(max === null ? "" : String(max)), [max]);
  const apply = () => {
    const [a, b] = [dollars(lo), dollars(hi)];
    if (a !== min || b !== max) onChange(a, b);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      apply();
    }
  };
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">Wage, per year</legend>{" "}
      <p id={`${id}-note`} className="text-sm text-soft">
        Only decided cases DOL has published carry one.
      </p>{" "}
      <div className="mt-2 grid grid-cols-2 gap-2 [&>*]:min-w-0">
        <label htmlFor={`${id}-min`} className="text-sm">
          From{" "}
          <input id={`${id}-min`} inputMode="numeric" value={lo} onChange={(e) => setLo(e.target.value)} onBlur={apply} onKeyDown={onKey} aria-describedby={`${id}-note`} placeholder="$80,000" className={cn(FIELD, "mt-1 block")} />
        </label>{" "}
        <label htmlFor={`${id}-max`} className="text-sm">
          Up to{" "}
          <input id={`${id}-max`} inputMode="numeric" value={hi} onChange={(e) => setHi(e.target.value)} onBlur={apply} onKeyDown={onKey} aria-describedby={`${id}-note`} placeholder="$200,000" className={cn(FIELD, "mt-1 block")} />
        </label>
      </div>
    </fieldset>
  );
}

function Fold({ title, active, onOpen, children }: { title: string; active: boolean; onOpen: () => void; children: ReactNode }) {
  return (
    <details
      open={active || undefined}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) onOpen();
      }}
      className="group"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>{" "}
        <CaretDownIcon aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>{" "}
      <div className="pb-1">{children}</div>
    </details>
  );
}

function Pick({
  id,
  label,
  value,
  options,
  name,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  options: { value: string; n: number }[] | undefined;
  name: (value: string) => string;
  onChange: (value: string | null) => void;
}) {
  const list = options ?? [];
  const hasValue = value !== null && list.some((o) => o.value === value);
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>{" "}
      <select id={id} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} className={FIELD} aria-busy={options === undefined || undefined}>
        <option value="">{options === undefined ? "Counting…" : `Any (${list.length} with cases)`}</option>
        {value !== null && !hasValue ? <option value={value}>{name(value)}</option> : null}
        {list.map((o) => (
          <option key={o.value} value={o.value}>
            {`${name(o.value)}: ${formatInt(o.n)}`}
          </option>
        ))}
      </select>
    </>
  );
}
