"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { Fragment, useEffect, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { GROUP_FILL } from "./searchParts";
import { useNameSuggestions } from "./DidYouMean";
import {
  GROUP_ORDER,
  PICKABLE_PROGRAMS,
  PICKABLE_SOURCES,
  PROGRAM_LABEL,
  SORT_LABEL,
  SOURCE_LABEL,
} from "@/lib/search/address";
import type { FacetField } from "@/lib/search/plan";
import { LIST_MAX, SORTS, type Program, type SearchQuery, type Sort, type Source, type StatusGroup } from "@/lib/search/query";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { formatInt } from "@/lib/format";
import { cn } from "@/lib/utils";
import { groupLabel } from "@/lib/search/words";
import { changedAsked } from "@/lib/search/plan";
import { prettyStatus } from "@/lib/statusTone";
import { dayFromNumber, dayNumber, easternDay } from "@convex/lib/time";
import { hasEveryWord } from "@/lib/fuzzy";
import { statusWordsFor } from "@/lib/search/statusWords";

export type FacetCounts = Partial<Record<FacetField, { value: string; n: number }[]>>;

/** The panel's sections, in its order: the first screen's quick buttons open the phone's sheet at one of them. */
export const FILTER_SECTIONS = [
  ["sort", "Sort"],
  ["program", "Program"],
  ["status", "Status"],
  ["filed", "Filed"],
  ["decided", "Decided"],
  ["employer", "Employer"],
  ["firm", "Law firm"],
  ["wage", "Wage"],
  ["state", "State"],
  ["occupation", "Occupation"],
  ["visa", "Visa"],
  ["changed", "Changed status"],
  ["source", "Source"],
] as const;
export type FilterSection = (typeof FILTER_SECTIONS)[number][0];

/** Whether a section holds a choice, for the quick buttons' marks. */
export function sectionActive(q: SearchQuery, key: FilterSection): boolean {
  switch (key) {
    case "sort":
      return q.sort !== SORTS[0];
    case "program":
      return q.programs.length > 0;
    case "status":
      return q.groups.length > 0 || q.statuses.length > 0;
    case "filed":
      return q.filedFrom !== null || q.filedTo !== null;
    case "decided":
      return q.decidedFrom !== null || q.decidedTo !== null;
    case "employer":
      return q.employers.length > 0;
    case "firm":
      return q.firms.length > 0;
    case "wage":
      return q.wageMin !== null || q.wageMax !== null;
    case "state":
      return q.states.length > 0;
    case "occupation":
      return q.socs.length > 0;
    case "visa":
      return q.visas.length > 0;
    case "changed":
      return changedAsked(q);
    case "source":
      return q.sources.length > 0;
  }
}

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
  names,
  idPrefix,
  openSection,
  withSort = false,
}: {
  query: SearchQuery;
  onChange: (next: SearchQuery) => void;
  facets: FacetCounts;
  onNeed: (field: FacetField) => void;
  /** Occupation names by their job code ("15-1252"), where the page has them. */
  socNames?: Record<string, string>;
  /** Employers' and law firms' names by their page's slug, for the ones picked. */
  names?: { employers: Record<string, string>; firms: Record<string, string> };
  /** Keeps ids apart when the panel is drawn twice (the wide column and the phone's sheet). */
  idPrefix: string;
  /** A section to open, the one a quick button asked for. */
  openSection?: FilterSection | null;
  /** The sort too: the phone's sheet holds every choice; the wide screen sorts above its list. */
  withSort?: boolean;
}) {
  const sec = (key: FilterSection) => `${idPrefix}-sec-${key}`;
  const set = (over: Partial<SearchQuery>) => onChange({ ...query, ...over, page: 1 });
  const countOf = (field: FacetField, value: string) => facets[field]?.find((f) => f.value === value)?.n;
  const toggle = <T extends string>(list: readonly T[], v: T): T[] => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <div className="space-y-6">
      {withSort ? (
        <div id={sec("sort")} className="scroll-mt-4">
          <label htmlFor={`${idPrefix}-sort`} className="block font-heading text-base font-bold">
            Sort
          </label>{" "}
          <select
            id={`${idPrefix}-sort`}
            value={query.sort}
            onChange={(e) => set({ sort: e.target.value as Sort })}
            className={cn(FIELD, "mt-1 block")}
          >
            {SORTS.map((o) => (
              <option key={o} value={o}>
                {SORT_LABEL[o]}
              </option>
            ))}
          </select>
        </div>
      ) : null}{" "}
      <Group legend="Program" id={sec("program")}>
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
      <Group legend="Status" id={sec("status")}>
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
      {/* The agency's own status words, exactly ("CERTIFIED - EXPIRED", "ANALYST REVIEW"): the finer pick the grouped
          ticks above can't make. A fixed list for the picked programs, never counted (statusWords.ts says why). */}
      {statusWordsFor(query.programs).length > 0 ? (
      <Fold
        id={`${idPrefix}-status-words`}
        title="Status in the agency's own words"
        active={query.statuses.length > 0}
        onOpen={() => {}}
      >
        <PickMany
          id={`${idPrefix}-status-words-pick`}
          legend="Status in the agency's own words"
          noun="status"
          values={query.statuses}
          options={statusWordsFor(query.programs).map((value) => ({ value }))}
          name={prettyStatus}
          onChange={(statuses) => set({ statuses })}
        />
      </Fold>
      ) : null}{" "}
      <div id={sec("filed")} className="scroll-mt-4">
      <DateRange
        legend="Filed"
        id={`${idPrefix}-filed`}
        from={query.filedFrom}
        to={query.filedTo}
        onChange={(filedFrom, filedTo) => set({ filedFrom, filedTo })}
      />
      </div>{" "}
      <div id={sec("decided")} className="scroll-mt-4">
      <DateRange
        legend="Decided"
        id={`${idPrefix}-decided`}
        from={query.decidedFrom}
        to={query.decidedTo}
        onChange={(decidedFrom, decidedTo) => set({ decidedFrom, decidedTo })}
      />
      </div>{" "}
      <Fold id={sec("employer")} title="Employer" active={query.employers.length > 0} open={openSection === "employer"} onOpen={() => {}}>
        <PickNames
          id={`${idPrefix}-employer`}
          kind="employer"
          noun="employer"
          values={query.employers}
          names={names?.employers ?? {}}
          onChange={(employers) => set({ employers })}
        />
      </Fold>{" "}
      <Fold id={sec("firm")} title="Law firm" active={query.firms.length > 0} open={openSection === "firm"} onOpen={() => {}}>
        <PickNames
          id={`${idPrefix}-firm`}
          kind="attorney"
          noun="law firm"
          values={query.firms}
          names={names?.firms ?? {}}
          onChange={(firms) => set({ firms })}
        />
      </Fold>{" "}
      <div id={sec("wage")} className="scroll-mt-4">
        <WageRange id={`${idPrefix}-wage`} min={query.wageMin} max={query.wageMax} onChange={(wageMin, wageMax) => set({ wageMin, wageMax })} />
      </div>{" "}
      <Fold id={sec("state")} title="Worksite state" active={query.states.length > 0} open={openSection === "state"} onOpen={() => onNeed("state")}>
        <PickMany
          id={`${idPrefix}-state`}
          legend="Worksite state"
          noun="state"
          values={query.states}
          options={facets.state}
          name={(v) => US_STATE_NAMES[v] ?? v}
          onChange={(states) => set({ states })}
        />
      </Fold>{" "}
      <Fold id={sec("occupation")} title="Occupation" active={query.socs.length > 0} open={openSection === "occupation"} onOpen={() => onNeed("soc_group")}>
        <PickMany
          id={`${idPrefix}-soc`}
          legend="Occupation"
          noun="occupation"
          values={query.socs}
          options={facets.soc_group}
          name={(v) => (socNames[v] ? `${socNames[v]} (${v})` : v)}
          onChange={(socs) => set({ socs })}
        />
      </Fold>{" "}
      <Fold id={sec("visa")} title="Visa held when filed" active={query.visas.length > 0} open={openSection === "visa"} onOpen={() => onNeed("visa_class")}>
        <PickMany
          id={`${idPrefix}-visa`}
          legend="Visa held when filed"
          noun="visa"
          values={query.visas}
          options={facets.visa_class}
          name={(v) => v}
          onChange={(visas) => set({ visas })}
        />
      </Fold>{" "}
      <Fold
        id={sec("changed")}
        title="Changed status"
        active={changedAsked(query)}
        open={openSection === "changed"}
        onOpen={() => {
          onNeed("changed_from");
          onNeed("changed_to");
        }}
      >
        <p className="text-sm text-soft">
          Cases our daily check of DOL&apos;s live record saw move, from Aug 30, 2026 on.
        </p>{" "}
        <div className="mt-2 flex flex-wrap gap-2">
          {CHANGE_WINDOWS.map((w) => {
            const start = w.days === null ? null : dayFromNumber(dayNumber(easternDay()) - (w.days - 1));
            const on = query.changedEnd === null && query.changedStart === start && (w.days !== null || changedAsked(query));
            return (
              <Fragment key={w.label}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => set({ changedStart: start, changedEnd: null })}
                  className={cn(
                    "min-h-11 border-2 px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    // One weight in both states, so picking a window never nudges the ones after it.
                    on ? "border-foreground bg-primary text-primary-foreground" : "border-border bg-card hover:border-foreground",
                  )}
                >
                  {w.label}
                </button>{" "}
              </Fragment>
            );
          })}
        </div>{" "}
        <div className="mt-3">
          <DateRange
            legend="Changed between"
            id={`${idPrefix}-changed`}
            from={query.changedStart}
            to={query.changedEnd}
            onChange={(changedStart, changedEnd) => set({ changedStart, changedEnd })}
          />
        </div>{" "}
        <p aria-hidden="true" className="mt-4 font-heading text-base font-bold">Changed from</p>{" "}
        <PickMany
          id={`${idPrefix}-changed-from`}
          legend="Changed from"
          noun="status"
          values={query.changedFrom}
          options={facets.changed_from}
          name={prettyStatus}
          onChange={(changedFrom) => set({ changedFrom })}
        />{" "}
        <p aria-hidden="true" className="mt-4 font-heading text-base font-bold">Changed to</p>{" "}
        <PickMany
          id={`${idPrefix}-changed-to`}
          legend="Changed to"
          noun="status"
          values={query.changedTo}
          options={facets.changed_to}
          name={prettyStatus}
          onChange={(changedTo) => set({ changedTo })}
        />
      </Fold>{" "}
      <Group legend="Where the case comes from" id={sec("source")}>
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

function Group({ legend, id, children }: { legend: string; id?: string; children: ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-4">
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

function Fold({
  id,
  title,
  active,
  open = false,
  onOpen,
  children,
}: {
  id?: string;
  title: string;
  active: boolean;
  /** Opened by a quick button. */
  open?: boolean;
  onOpen: () => void;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={active || open || undefined}
      onToggle={(e) => {
        if ((e.currentTarget as HTMLDetailsElement).open) onOpen();
      }}
      className="group scroll-mt-4"
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 font-heading text-base font-bold [&::-webkit-details-marker]:hidden">
        <span>{title}</span>{" "}
        <CaretDownIcon aria-hidden="true" className="size-4 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
      </summary>{" "}
      <div className="pb-1">{children}</div>
    </details>
  );
}

/** The quick picks for a change's days: today, the last week and month counting today, or any day on record. */
const CHANGE_WINDOWS: { label: string; days: number | null }[] = [
  { label: "Today", days: 1 },
  { label: "Last 7 days", days: 7 },
  { label: "Last 30 days", days: 30 },
  { label: "Any day", days: null },
];

/** Lists longer than this get a box to find a value by name. */
const FIND_FROM = 12;

/**
 * Any number of a field's values, each a tick box with the cases it holds within the other filters. The order is the
 * counts' and stays put while values are ticked (a row that moved would lose the keyboard's place); a picked value
 * this search counts none of is listed first, so it can be taken off.
 */
function PickMany({
  id,
  legend,
  noun,
  values,
  options,
  name,
  onChange,
}: {
  id: string;
  legend: string;
  noun: string;
  values: readonly string[];
  /** `n` is the count beside each, left out for a fixed list. */
  options: { value: string; n?: number }[] | undefined;
  name: (value: string) => string;
  onChange: (values: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const list = options ?? [];
  const missing = values.filter((v) => !list.some((o) => o.value === v)).map((value) => ({ value, n: undefined as number | undefined }));
  const needle = find.trim();
  // The site's one plain match: every typed word, in any order, case and accents aside.
  const shown = [...missing, ...list].filter((o) => !needle || values.includes(o.value) || hasEveryWord(needle, [name(o.value), o.value]));
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const idOf = (v: string) => `${id}-${v.replace(/[^A-Za-z0-9]+/g, "_")}`;
  return (
    <fieldset aria-busy={options === undefined || undefined}>
      <legend className="sr-only">{legend}</legend>{" "}
      {list.length > FIND_FROM ? (
        <label htmlFor={`${id}-find`} className="block text-sm">
          Find {/^[aeiou]/i.test(noun) ? "an" : "a"} {noun}{" "}
          <input id={`${id}-find`} type="search" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} className={cn(FIELD, "mt-1 block")} />
        </label>
      ) : null}{" "}
      {options === undefined ? <p className="mt-2 text-sm text-soft">Counting…</p> : null}{" "}
      {options !== undefined && shown.length === 0 ? (
        <p className="mt-2 text-sm text-soft">{needle ? `No ${noun} matches "${find.trim()}".` : `None of these cases has one.`}</p>
      ) : null}{" "}
      {/* Only a long list scrolls in its own box; a short one shows every value. */}
      <div className={cn("mt-2", list.length > FIND_FROM && "max-h-80 overflow-y-auto")}>
        {shown.map((o) => (
          <Tick
            key={o.value}
            id={idOf(o.value)}
            label={name(o.value)}
            count={o.n}
            checked={values.includes(o.value)}
            onChange={() => toggle(o.value)}
          />
        ))}
      </div>
    </fieldset>
  );
}

/**
 * Any number of employers or law firms, found by name: a few letters ask the site's own name lookup, and each name
 * found is a tick with the filings behind it. Picked ones stay listed first, with their names, so they can be taken
 * off; a list holds at most LIST_MAX, as the address does.
 */
function PickNames({
  id,
  kind,
  noun,
  values,
  names,
  onChange,
}: {
  id: string;
  kind: "employer" | "attorney";
  noun: string;
  values: readonly string[];
  names: Record<string, string>;
  onChange: (values: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const [known, setKnown] = useState<Record<string, string>>({});
  const needle = find.trim();
  const asking = needle.length >= 2;
  const { suggestions, loading } = useNameSuggestions(kind, needle, asking);
  const nameOf = (slug: string) => names[slug] ?? known[slug] ?? slug;
  // A name is kept as it's ticked (never copied from each answer, which would redraw without end).
  const toggle = (v: string, name?: string) => {
    if (name && known[v] !== name) setKnown((k) => ({ ...k, [v]: name }));
    onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v].slice(0, LIST_MAX));
  };
  const found = asking ? suggestions.filter((n) => !values.includes(n.slug)) : [];
  const idOf = (v: string) => `${id}-${v.replace(/[^A-Za-z0-9]+/g, "_")}`;
  const article = /^[aeiou]/i.test(noun) ? "an" : "a";
  return (
    <fieldset>
      <legend className="sr-only">{noun === "law firm" ? "Law firms" : "Employers"}</legend>{" "}
      {values.map((v) => (
        <Tick key={v} id={idOf(v)} label={nameOf(v)} checked onChange={() => toggle(v)} />
      ))}{" "}
      <label htmlFor={`${id}-find`} className="mt-1 block text-sm">
        Find {article} {noun}{" "}
        <input
          id={`${id}-find`}
          type="search"
          autoComplete="off"
          value={find}
          onChange={(e) => setFind(e.target.value)}
          className={cn(FIELD, "mt-1 block")}
        />
      </label>{" "}
      {asking && loading && found.length === 0 ? <p className="mt-2 text-sm text-soft">Looking…</p> : null}{" "}
      {asking && !loading && found.length === 0 ? (
        <p className="mt-2 text-sm text-soft">No other {noun} matches &quot;{needle}&quot;.</p>
      ) : null}{" "}
      <div className="mt-2">
        {found.map((n) => (
          <Tick key={n.slug} id={idOf(n.slug)} label={n.name} count={n.cases} checked={false} onChange={() => toggle(n.slug, n.name)} />
        ))}
      </div>
    </fieldset>
  );
}
