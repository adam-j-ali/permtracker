"use client";

import { useState } from "react";

import { DateRange, FIELD, Fold, Group, Tick } from "./filterParts";
import type { CourtNameWire, CourtNamesWire } from "./searchParts";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { OUTCOMES } from "@/lib/eoirCourts";
import { hasEveryWord } from "@/lib/fuzzy";
import { apiUrl } from "@/lib/search/address";
import { COURT_DIM_LABEL, courtValueLabel, NO_OUTCOME, OUTCOME_VALUES, type CourtAsk, type CourtDim, type NameDim } from "@/lib/search/courts";
import { EMPTY_QUERY } from "@/lib/search/query";
import { cn } from "@/lib/utils";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

/**
 * The immigration courts' filters in the master search's panel (Dec 14 2026): any one alone, several, or none. The
 * fiscal year, the outcome, in absentia, representation, custody and the case type are ticks; a court, a judge and a
 * nationality are found by any part of the name, picked one by one or all at once ("every judge whose name has
 * Garcia", which the address keeps as words, so it reads the same next month).
 */

const COURT_SECTIONS = [
  ["court-days", "Days"],
  ["court-year", "Year"],
  ["court-court", "Court"],
  ["court-judge", "Judge"],
  ["court-nationality", "Nationality"],
  ["court-outcome", "Outcome"],
  ["court-more", "Representation, custody, case type"],
] as const;
export type CourtSection = (typeof COURT_SECTIONS)[number][0];

/** The sections a view holds: a range of days while cases are listed, and nothing about a decision while they wait. */
export function courtSections(ask: CourtAsk): readonly (readonly [CourtSection, string])[] {
  const { kind } = ask.cases;
  const off: readonly CourtSection[] = kind === "waiting" ? ["court-year", "court-outcome"] : kind ? [] : ["court-days"];
  return COURT_SECTIONS.filter(([key]) => !off.includes(key));
}

export function courtSectionActive(ask: CourtAsk, key: CourtSection): boolean {
  const f = ask.filters;
  switch (key) {
    case "court-days":
      return !!ask.cases.from || !!ask.cases.to;
    case "court-year":
      return f.fy.length > 0;
    case "court-court":
      return f.court.length > 0;
    case "court-judge":
      return f.judge.length > 0;
    case "court-nationality":
      return f.nationality.length > 0;
    case "court-outcome":
      return f.outcome.length > 0 || f.absentia.length > 0;
    case "court-more":
      return f.represented.length > 0 || f.custody.length > 0 || f.case_type.length > 0;
  }
}

/** Every court, judge, nationality, case type and custody code by name, asked once while the courts' filters show. */
export function useCourtNames(on: boolean) {
  return usePublicQuery<CourtNamesWire>(on ? apiUrl("court-names", EMPTY_QUERY) : "skip");
}

const OUTCOME_TONE: Record<string, string> = Object.fromEntries(OUTCOMES.map((o) => [o.key, o.tone]));
/** The years a file holds: its newest full fiscal year and the nine before. */
const YEARS = 10;

export function CourtFilters({
  ask,
  onChange,
  idPrefix,
  sec,
  openSection,
}: {
  ask: CourtAsk;
  onChange: (next: CourtAsk) => void;
  idPrefix: string;
  sec: (key: CourtSection) => string;
  openSection?: string | null;
}) {
  const named = useCourtNames(true);
  const names = named.data?.names;
  const fy = named.data?.fy ?? null;
  const set = (dim: CourtDim, values: string[]) => onChange({ ...ask, filters: { ...ask.filters, [dim]: values } });
  const toggle = (dim: CourtDim, v: string) => set(dim, ask.filters[dim].includes(v) ? ask.filters[dim].filter((x) => x !== v) : [...ask.filters[dim], v]);
  const ticks = (dim: CourtDim, values: readonly { value: string; label: string; swatch?: string }[]) =>
    values.map((o) => (
      <Tick
        key={o.value}
        id={`${idPrefix}-court-${dim}-${o.value.replace(/[^A-Za-z0-9]+/g, "_")}`}
        label={o.label}
        swatch={o.swatch}
        checked={ask.filters[dim].includes(o.value)}
        onChange={() => toggle(dim, o.value)}
      />
    ));
  const coded = (dim: NameDim) => (names ?? []).filter((n) => n.dim === dim);
  const shows = new Set(courtSections(ask).map(([key]) => key));
  const years = fy ? Array.from({ length: YEARS }, (_, i) => String(fy - i)) : [];

  return (
    <div className="space-y-6">
      {shows.has("court-days") ? (
        <div id={sec("court-days")} className="scroll-mt-4">
          <DateRange
            legend={ask.cases.kind === "waiting" ? "Hearing between" : "Decided between"}
            id={`${idPrefix}-court-days`}
            from={ask.cases.from}
            to={ask.cases.to}
            onChange={(from, to) => onChange({ ...ask, cases: { ...ask.cases, from, to } })}
          />
        </div>
      ) : null}{" "}
      {shows.has("court-year") ? (
        <Group legend="Fiscal year decided" id={sec("court-year")}>
          {fy === null ? <p className="text-sm text-soft">{named.failed ? "The years couldn't be read just now." : "Reading the years…"}</p> : null}{" "}
          <div className="grid grid-cols-2 gap-x-3 [&>*]:min-w-0">{ticks("fy", years.map((y) => ({ value: y, label: `FY${y}` })))}</div>
        </Group>
      ) : null}{" "}
      <Fold id={sec("court-court")} title="Court" active={ask.filters.court.length > 0} open={openSection === "court-court"} onOpen={() => {}}>
        <PickCoded id={`${idPrefix}-court-court`} dim="court" noun="court" values={ask.filters.court} options={coded("court")} failed={named.failed} onChange={(v) => set("court", v)} />
      </Fold>{" "}
      <Fold id={sec("court-judge")} title="Judge" active={ask.filters.judge.length > 0} open={openSection === "court-judge"} onOpen={() => {}}>
        <PickCoded id={`${idPrefix}-court-judge`} dim="judge" noun="judge" values={ask.filters.judge} options={coded("judge")} failed={named.failed} onChange={(v) => set("judge", v)} />
      </Fold>{" "}
      <Fold
        id={sec("court-nationality")}
        title="Nationality"
        active={ask.filters.nationality.length > 0}
        open={openSection === "court-nationality"}
        onOpen={() => {}}
      >
        <PickCoded
          id={`${idPrefix}-court-nationality`}
          dim="nationality"
          noun="nationality"
          values={ask.filters.nationality}
          options={coded("nationality")}
          failed={named.failed}
          onChange={(v) => set("nationality", v)}
        />
      </Fold>{" "}
      {shows.has("court-outcome") ? (
        <>
          <Group legend="Outcome" id={sec("court-outcome")}>
            {ticks(
              "outcome",
              OUTCOME_VALUES.map((v) => ({ value: v, label: courtValueLabel("outcome", v), swatch: v === NO_OUTCOME ? undefined : OUTCOME_TONE[v] })),
            )}
          </Group>{" "}
          <Group legend="In absentia">
            {ticks("absentia", [
              { value: "yes", label: "Decided in absentia" },
              { value: "no", label: "Not in absentia" },
            ])}
          </Group>
        </>
      ) : null}{" "}
      <Fold
        id={sec("court-more")}
        title="Representation, custody, case type"
        active={ask.filters.represented.length > 0 || ask.filters.custody.length > 0 || ask.filters.case_type.length > 0}
        open={openSection === "court-more"}
        onOpen={() => {}}
      >
        <div className="space-y-6">
          <Group legend="Representation">
            {ticks("represented", [
              { value: "yes", label: "Represented" },
              { value: "no", label: "Not represented" },
            ])}
          </Group>{" "}
          <Group legend="Custody">{ticks("custody", coded("custody").map((n) => ({ value: n.code, label: n.label })))}</Group>{" "}
          <Group legend="Case type">{ticks("case_type", coded("case_type").map((n) => ({ value: n.code, label: n.label })))}</Group>
        </div>
      </Fold>
    </div>
  );
}

/** How many of a long list show before the reader types: the rest are a few letters away. */
const SHOWN_MAX = 40;

/**
 * Any number of courts, judges or nationalities, found by any part of the name. Picked ones stay listed first, so they
 * can be taken off; the words typed can be picked too, as every value whose name holds them.
 */
function PickCoded({
  id,
  dim,
  noun,
  values,
  options,
  failed,
  onChange,
}: {
  id: string;
  dim: NameDim;
  noun: string;
  values: readonly string[];
  options: CourtNameWire[];
  failed: boolean;
  onChange: (values: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const needle = find.trim();
  const byCode = new Map(options.map((o) => [o.code, o]));
  const labelOf = (v: string) => (v.startsWith("~") ? `Every ${noun} whose name has "${v.slice(1)}"` : (byCode.get(v === "-" ? "" : v)?.label ?? courtValueLabel(dim, v === "-" ? "" : v, null)));
  const matching = options.filter((o) => !values.includes(o.code) && (!needle || hasEveryWord(needle, [o.label, o.code])));
  const shown = matching.slice(0, SHOWN_MAX);
  const words = needle ? `~${needle.slice(0, 60)}` : null;
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const idOf = (v: string) => `${id}-${v.replace(/[^A-Za-z0-9]+/g, "_") || "none"}`;
  return (
    <fieldset>
      <legend className="sr-only">{COURT_DIM_LABEL[dim]}</legend>{" "}
      {values.map((v) => (
        <Tick key={v} id={idOf(v)} label={labelOf(v)} checked onChange={() => toggle(v)} />
      ))}{" "}
      <label htmlFor={`${id}-find`} className="mt-1 block text-sm">
        {`Find ${/^[aeiou]/i.test(noun) ? "an" : "a"} ${noun} by any part of the name`}{" "}
        <input maxLength={SEARCH_TEXT_MAX} id={`${id}-find`} type="search" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} className={cn(FIELD, "mt-1 block")} />
      </label>{" "}
      {failed && options.length === 0 ? <p className="mt-2 text-sm text-soft">{`The ${noun} names couldn't be read just now.`}</p> : null}{" "}
      {words && !values.includes(words) && matching.length > 1 ? (
        <Tick id={idOf(words)} label={labelOf(words)} count={matching.length} checked={false} onChange={() => toggle(words)} />
      ) : null}{" "}
      {needle && matching.length === 0 && !failed ? <p className="mt-2 text-sm text-soft">{`No ${noun} has "${needle}" in its name.`}</p> : null}{" "}
      <div className={cn("mt-2", options.length > SHOWN_MAX && "max-h-80 overflow-y-auto")}>
        {shown.map((o) => (
          <Tick key={o.code || "none"} id={idOf(o.code)} label={o.label} checked={false} onChange={() => toggle(o.code || "-")} />
        ))}
      </div>{" "}
      {matching.length > shown.length ? (
        <p className="mt-2 text-sm text-soft">{`${matching.length - shown.length} more: type a few letters to find one.`}</p>
      ) : null}
    </fieldset>
  );
}
