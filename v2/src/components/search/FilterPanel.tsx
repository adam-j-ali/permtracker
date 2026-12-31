"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { RECEIVED_DAYS_ON } from "@/lib/search/receivedDays";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { coverNote, daysAsked, uncovered, type Cover } from "@/lib/search/covers";
import { Fragment, useEffect, useState } from "react";

import { CourtFilters, courtSectionActive, courtSections, type CourtSection } from "./CourtFilters";
import { DateRange, FIELD, Fold, Group, PickNames, Tick } from "./filterParts";
import { RecordFilters } from "./RecordFilters";
import { GROUP_FILL } from "./searchParts";
import {
  COURTS_LABEL,
  GROUP_ORDER,
  PICKABLE_PROGRAMS,
  PICKABLE_SOURCES,
  PROGRAM_LABEL,
  SORT_LABEL,
  SOURCE_LABEL,
} from "@/lib/search/address";
import { EMPTY_COURT } from "@/lib/search/courts";
import { EMPTY_RECORDS, RECORD_SHELVES, recordSet, startRecords } from "@/lib/search/records";
import type { FacetField } from "@/lib/search/plan";
import { dolAsked, LIST_MAX, sortFor, type Program, type SearchQuery, type Sort, type Source, type StatusGroup } from "@/lib/search/query";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { cn } from "@/lib/utils";
import { groupLabel } from "@/lib/search/words";
import { changedAsked, citizenshipHeld, receiptFiltersAsked, reportFiltersAsked, sortsFor } from "@/lib/search/plan";
import { I140_CENTER_IDS, I140_CENTERS, PLACE_RE, PREMIUM_IDS, PREMIUM_LABEL, REPORT_PLACES_ON, PLACE_TEXT_MAX } from "@/lib/search/reportPlaces";
import { RECEIPT_PREFIXES, RECEIPT_TEXT_MAX } from "@/lib/uscis/receipt";
import { blockOfInput } from "@convex/lib/receiptBlocks";
import { prettyStatus } from "@/lib/statusTone";
import { dayFromNumber, dayNumber, easternDay } from "@convex/lib/time";
import { hasEveryWord } from "@/lib/fuzzy";
import { CARD_STEPS, cardStepPicked, withCardStep } from "@/lib/search/cardSteps";
import { statusWordsFor } from "@/lib/search/statusWords";
import { expiryAsked } from "@/lib/search/wageExpiry";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { dolCountry, dolCountryWords } from "@/lib/dolCountry";
import { workerStatus } from "@/lib/workerStatus";
import { AMOUNT_TEXT_MAX } from "@convex/lib/validation";

export type FacetCounts = Partial<Record<FacetField, { value: string; n: number }[]>>;

/** The panel's sections, in its order: the first screen's quick buttons open the phone's sheet at one of them. */
export const FILTER_SECTIONS = [
  ["sort", "Sort"],
  ["program", "Program"],
  ["status", "Status"],
  ["filed", "Filed"],
  ["decided", "Decided"],
  ["expires", "Wage expires"],
  ["employer", "Employer"],
  ["firm", "Law firm"],
  ["wage", "Wage"],
  ["state", "State"],
  ["occupation", "Occupation"],
  ["visa", "Visa"],
  ["country", "Citizenship"],
  ["changed", "Changed status"],
  ["receipt", "USCIS receipt"],
  ["report", "Reported case"],
  ["source", "Source"],
] as const;
export type FilterSection = (typeof FILTER_SECTIONS)[number][0] | CourtSection | "records";

/** The worker's citizenship is offered while a PERM case can be listed, and while one is picked. */
const countryOffered = (q: SearchQuery): boolean => citizenshipHeld(q) || q.countries.length > 0;

/** The programs' section while the courts or a list of records is picked alone. */
const OTHER_RECORDS = "Search other records";

/**
 * The sections a search's panel holds, in its order: the program first, DOL's filters while DOL's cases are asked
 * for (the sort among them), the courts' while the courts are picked, and a list of records' while one is.
 */
export function sectionsFor(q: SearchQuery): readonly (readonly [FilterSection, string])[] {
  const dol = dolAsked(q);
  const set = recordSet(q.records.set);
  const own = [...(q.court.on ? courtSections(q.court) : []), ...(set ? [["records", set.label] as const] : [])];
  // Picked alone, the courts or a list lead with their own filters, and the other programs come last.
  if (!dol) return [...own, ["program", OTHER_RECORDS]];
  return [...FILTER_SECTIONS.filter(([key]) => (key === "report" ? REPORT_PLACES_ON : key !== "country" || countryOffered(q))), ...own];
}

/** Whether a section holds a choice, for the quick buttons' marks. */
export function sectionActive(q: SearchQuery, key: FilterSection): boolean {
  if (key.startsWith("court-")) return courtSectionActive(q.court, key as CourtSection);
  switch (key) {
    case "records":
      return Object.keys(q.records.filters).length > 0;
    case "sort":
      return q.sort !== sortFor(q);
    case "program":
      return q.programs.length > 0 || q.court.on || !!q.records.set;
    case "status":
      return q.groups.length > 0 || q.statuses.length > 0;
    case "filed":
      return q.filedFrom !== null || q.filedTo !== null;
    case "decided":
      return q.decidedFrom !== null || q.decidedTo !== null;
    case "expires":
      return expiryAsked(q);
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
    case "country":
      return q.countries.length > 0;
    case "changed":
      return changedAsked(q);
    case "receipt":
      return receiptFiltersAsked(q);
    case "report":
      return reportFiltersAsked(q);
    case "source":
      return q.sources.length > 0;
    default:
      return false;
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
  /** Employers' and law firms' names by their page's slug, for the ones picked; a list of records' picked pages too. */
  names?: { employers: Record<string, string>; firms: Record<string, string>; pages?: Record<string, string> };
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
  const dol = dolAsked(query);
  // Which programs' records reach the days asked, read only once a day is picked.
  const covers = usePublicQuery<{ covers: Cover[] }>(daysAsked(query) ? "/api/search?view=covers" : "skip").data?.covers;
  const before = covers ? uncovered(covers, query) : new Set<Program>();
  const coverage = covers ? coverNote(covers, query, query.programs) : null;
  const programs = (
    <Group legend="Program" id={sec("program")}>
      {PICKABLE_PROGRAMS.map((p) => (
        <Tick
          key={p}
          id={`${idPrefix}-program-${p}`}
          label={PROGRAM_LABEL[p]}
          count={countOf("program", p)}
          checked={query.programs.includes(p)}
          off={before.has(p) ? "starts later" : undefined}
          onChange={() => set({ programs: toggle<Program>(query.programs, p) })}
        />
      ))}{" "}
      {/* The immigration courts' decisions: counts by any mix of court, judge, year and more (courts.ts). Picked on
          their own they open by year. */}
      <Tick
        id={`${idPrefix}-program-courts`}
        label={COURTS_LABEL}
        checked={query.court.on}
        onChange={() => set({ court: query.court.on ? EMPTY_COURT : { ...EMPTY_COURT, on: true, group: ["fy"] } })}
      />{" "}
      {/* Lists of records (records.ts), under their shelves: one list at a time, so a pick takes the place of another. */}
      {RECORD_SHELVES.map((shelf) => (
        <Fragment key={shelf.title}>
          <p className="mt-3 text-sm font-semibold text-soft">{shelf.title}</p>{" "}
          {shelf.sets.map((s) => (
            <Tick
              key={s.key}
              id={`${idPrefix}-program-${s.key}`}
              label={s.label}
              checked={query.records.set === s.key}
              onChange={() => set({ records: query.records.set === s.key ? EMPTY_RECORDS : startRecords(s.key) })}
            />
          ))}{" "}
        </Fragment>
      ))}
    </Group>
  );
  const courtFilters = query.court.on ? (
    <CourtFilters ask={query.court} onChange={(court) => set({ court })} idPrefix={idPrefix} sec={sec} openSection={openSection} />
  ) : null;
  const recordFilters = query.records.set ? (
    <RecordFilters
      ask={query.records}
      onChange={(records) => set({ records })}
      idPrefix={idPrefix}
      id={sec("records")}
      pages={names?.pages ?? {}}
    />
  ) : null;

  // The courts or a list of records picked alone: their own filters, and none of DOL's, which can't narrow them.
  if (!dol) {
    return (
      <div className="space-y-6">
        {recordFilters}{" "}
        {courtFilters}{" "}
        <Fold id={sec("program")} title={OTHER_RECORDS} active={false} open={openSection === "program"} onOpen={() => {}}>
          {programs}
        </Fold>
      </div>
    );
  }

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
            {sortsFor(query).map((o) => (
              <option key={o} value={o}>
                {SORT_LABEL[o]}
              </option>
            ))}
          </select>
        </div>
      ) : null}{" "}
      {programs}{" "}
      {courtFilters}{" "}
      {recordFilters}{" "}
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
      />{" "}
      <p role="status" className={cn("text-sm text-soft", coverage && "mt-3")}>
        {coverage ? keepWhole(coverage) : null}
      </p>
      </div>{" "}
      <Fold id={sec("expires")} title="Wage expires" active={expiryAsked(query)} open={openSection === "expires"} onOpen={() => {}}>
        <p className="text-sm text-soft">
          The last day an issued prevailing wage is valid, worked out from the day DOL issued it. A wage DOL hasn&apos;t published yet isn&apos;t listed.
        </p>{" "}
        <div className="mt-3">
          <DateRange
            legend="Wage expires between"
            id={`${idPrefix}-expires`}
            from={query.expiresFrom}
            to={query.expiresTo}
            onChange={(expiresFrom, expiresTo) => set({ expiresFrom, expiresTo })}
          />
        </div>
      </Fold>{" "}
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
          name={workerStatus}
          onChange={(visas) => set({ visas })}
        />
      </Fold>{" "}
      {countryOffered(query) ? (
        <Fold id={sec("country")} title="Worker's citizenship" active={query.countries.length > 0} open={openSection === "country"} onOpen={() => onNeed("country")}>
          <p className="text-sm text-soft">DOL prints it on PERM cases only.</p>{" "}
          <PickMany
            id={`${idPrefix}-country`}
            legend="Worker's country of citizenship"
            noun="country"
            values={query.countries}
            options={facets.country}
            name={dolCountry}
            words={dolCountryWords}
            onChange={(countries) => set({ countries })}
          />
        </Fold>
      ) : null}{" "}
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
          Cases our check of DOL&apos;s live record saw move, from Aug 30, 2026 on.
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
      <Fold
        id={sec("receipt")}
        title="USCIS receipt"
        active={receiptFiltersAsked(query)}
        open={openSection === "receipt"}
        onOpen={() => {
          onNeed("form");
          onNeed("center");
        }}
      >
        <p className="text-sm text-soft">
          The receipts in our large USCIS sample. USCIS publishes no employer for a receipt.
        </p>{" "}
        <p aria-hidden="true" className="mt-4 font-heading text-base font-bold">Form</p>{" "}
        <PickMany
          id={`${idPrefix}-form`}
          legend="USCIS form"
          noun="form"
          values={query.forms}
          options={facets.form}
          name={(v) => v}
          onChange={(forms) => set({ forms })}
        />{" "}
        <p aria-hidden="true" className="mt-4 font-heading text-base font-bold">Service center or IOE</p>{" "}
        <PickMany
          id={`${idPrefix}-center`}
          legend="Service center or IOE"
          noun="service center"
          values={query.centers}
          options={facets.center}
          name={(v) => (RECEIPT_PREFIXES[v] ? `${RECEIPT_PREFIXES[v]!.name} (${v})` : v)}
          onChange={(centers) => set({ centers })}
        />{" "}
        <div className="mt-4">
          <BlockField id={`${idPrefix}-block`} blocks={query.blocks} onChange={(blocks) => set({ blocks })} />
        </div>{" "}
        <div className="mt-4">
          <MonthRange
            legend="Received by USCIS"
            id={`${idPrefix}-received`}
            from={query.receivedFrom}
            to={query.receivedTo}
            onChange={(receivedFrom, receivedTo) => set({ receivedFrom, receivedTo })}
          />
        </div>{" "}
        {RECEIVED_DAYS_ON ? (
          <div className="mt-4">
            <DateRange
              legend="The exact day USCIS received it"
              id={`${idPrefix}-received-day`}
              from={query.receivedDayFrom}
              to={query.receivedDayTo}
              onChange={(receivedDayFrom, receivedDayTo) => set({ receivedDayFrom, receivedDayTo })}
            />{" "}
            <p className="mt-2 text-sm text-soft">Known only for a case whose page still said it was received when we checked it.</p>
          </div>
        ) : null}{" "}
        <div className="mt-4">
          <Group legend="Where the card is" id={`${idPrefix}-card`}>
            {CARD_STEPS.map((step) => (
              <Tick
                key={step.key}
                id={`${idPrefix}-card-${step.key}`}
                label={step.label}
                checked={cardStepPicked(query.statuses, step)}
                onChange={() => set(withCardStep(query, step))}
              />
            ))}
          </Group>
        </div>{" "}
        <div className="mt-4">
          <DateRange
            legend="Status last moved"
            id={`${idPrefix}-moved`}
            from={query.movedFrom}
            to={query.movedTo}
            onChange={(movedFrom, movedTo) => set({ movedFrom, movedTo })}
          />
        </div>
      </Fold>{" "}
      {REPORT_PLACES_ON ? (
        <Fold id={sec("report")} title="Reported case" active={reportFiltersAsked(query)} open={openSection === "report"} onOpen={() => {}}>
          <PlaceField id={`${idPrefix}-place`} place={query.place} onChange={(place) => set({ place })} />{" "}
          <Group legend="Service center for the I-140" id={`${idPrefix}-i140-center`}>
            {I140_CENTER_IDS.map((c) => (
              <Tick
                key={c}
                id={`${idPrefix}-i140-center-${c}`}
                label={I140_CENTERS[c]}
                checked={query.i140Centers.includes(c)}
                onChange={() => set({ i140Centers: toggle(query.i140Centers, c) })}
              />
            ))}
          </Group>{" "}
          <Group legend="Premium" id={`${idPrefix}-premium`}>
            {PREMIUM_IDS.map((p) => (
              <Tick
                key={p}
                id={`${idPrefix}-premium-${p}`}
                label={PREMIUM_LABEL[p]}
                checked={query.premium.includes(p)}
                onChange={() => set({ premium: toggle(query.premium, p) })}
              />
            ))}
          </Group>
        </Fold>
      ) : null}{" "}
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

/**
 * A month range, both ends whole months ("2026-04"). A browser without a month picker shows a text box that takes the
 * same "2026-04".
 */
function MonthRange({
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
  const month = (v: string) => (/^\d{4}-(0[1-9]|1[0-2])$/.test(v) ? v : null);
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">{legend}</legend>{" "}
      <div className="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-1 [&>*]:min-w-0">
        <label htmlFor={`${id}-from`} className="text-sm">
          From{" "}
          <input id={`${id}-from`} type="month" placeholder="2026-04" value={from ?? ""} onChange={(e) => onChange(month(e.target.value), to)} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>{" "}
        <label htmlFor={`${id}-to`} className="text-sm">
          Through{" "}
          <input id={`${id}-to`} type="month" placeholder="2026-04" value={to ?? ""} onChange={(e) => onChange(from, month(e.target.value))} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>
      </div>
    </fieldset>
  );
}

/**
 * Receipt blocks, typed: a block's name ("IOE09366", "EAC359021") or any receipt in it, several split by commas. Read
 * when the box is left or Enter is pressed; what isn't a block is said under the box.
 */
function BlockField({ id, blocks, onChange }: { id: string; blocks: readonly string[]; onChange: (blocks: string[]) => void }) {
  const [typed, setTyped] = useState(blocks.join(", "));
  const [bad, setBad] = useState<string[]>([]);
  useEffect(() => setTyped(blocks.join(", ")), [blocks]);
  const apply = () => {
    const parts = typed.split(",").map((s) => s.trim()).filter(Boolean);
    const read = parts.map((p) => blockOfInput(p));
    setBad(parts.filter((_, i) => read[i] === null));
    const next = [...new Set(read.filter((b): b is string => b !== null))].slice(0, LIST_MAX);
    if (next.join() !== blocks.join()) onChange(next);
  };
  return (
    <div>
      <label htmlFor={id} className="block font-heading text-base font-bold">
        Receipt block
      </label>{" "}
      <p id={`${id}-note`} className="text-sm text-soft">
        A block&apos;s name, like IOE09366, or any receipt in it.
      </p>{" "}
      <input
        maxLength={LIST_MAX * RECEIPT_TEXT_MAX}
        id={id}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          }
        }}
        aria-describedby={`${id}-note${bad.length ? ` ${id}-bad` : ""}`}
        aria-invalid={bad.length > 0 || undefined}
        autoComplete="off"
        className={cn(FIELD, "mt-1 block")}
      />{" "}
      {bad.length ? (
        <p id={`${id}-bad`} role="status" className="mt-1 text-sm">
          {`Not a receipt block: ${bad.join(", ")}`}
        </p>
      ) : null}
    </div>
  );
}

function PlaceField({ id, place, onChange }: { id: string; place: string | null; onChange: (place: string | null) => void }) {
  const [typed, setTyped] = useState(place ?? "");
  const [bad, setBad] = useState(false);
  useEffect(() => setTyped(place ?? ""), [place]);
  const apply = () => {
    const next = typed.trim() || null;
    const wrong = next !== null && !PLACE_RE.test(next);
    setBad(wrong);
    if (!wrong && next !== place) onChange(next);
  };
  return (
    <div>
      <label htmlFor={id} className="block font-heading text-base font-bold">
        USCIS office or consulate
      </label>{" "}
      <p id={`${id}-note`} className="text-sm text-soft">
        Any part of the name, like San Jose or Mumbai.
      </p>{" "}
      <input
        maxLength={PLACE_TEXT_MAX}
        id={id}
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
        onBlur={apply}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            apply();
          }
        }}
        aria-describedby={`${id}-note${bad ? ` ${id}-bad` : ""}`}
        aria-invalid={bad || undefined}
        autoComplete="off"
        className={cn(FIELD, "mt-1 block")}
      />{" "}
      {bad ? (
        <p id={`${id}-bad`} role="status" className="mt-1 text-sm">
          A place is letters only.
        </p>
      ) : null}
    </div>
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
          <input maxLength={AMOUNT_TEXT_MAX} id={`${id}-min`} inputMode="numeric" value={lo} onChange={(e) => setLo(e.target.value)} onBlur={apply} onKeyDown={onKey} aria-describedby={`${id}-note`} placeholder="$80,000" className={cn(FIELD, "mt-1 block")} />
        </label>{" "}
        <label htmlFor={`${id}-max`} className="text-sm">
          Up to{" "}
          <input maxLength={AMOUNT_TEXT_MAX} id={`${id}-max`} inputMode="numeric" value={hi} onChange={(e) => setHi(e.target.value)} onBlur={apply} onKeyDown={onKey} aria-describedby={`${id}-note`} placeholder="$200,000" className={cn(FIELD, "mt-1 block")} />
        </label>
      </div>
    </fieldset>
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
  words = (v) => [name(v), v],
  onChange,
}: {
  id: string;
  legend: string;
  noun: string;
  values: readonly string[];
  /** `n` is the count beside each, left out for a fixed list. */
  options: { value: string; n?: number }[] | undefined;
  name: (value: string) => string;
  /** The words the find box matches a value by: its name and itself, or more. */
  words?: (value: string) => string[];
  onChange: (values: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const list = options ?? [];
  const missing = values.filter((v) => !list.some((o) => o.value === v)).map((value) => ({ value, n: undefined as number | undefined }));
  const needle = find.trim();
  // The site's one plain match: every typed word, in any order, case and accents aside.
  const shown = [...missing, ...list].filter((o) => !needle || values.includes(o.value) || hasEveryWord(needle, words(o.value)));
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  const idOf = (v: string) => `${id}-${v.replace(/[^A-Za-z0-9]+/g, "_")}`;
  return (
    <fieldset aria-busy={options === undefined || undefined}>
      <legend className="sr-only">{legend}</legend>{" "}
      {list.length > FIND_FROM ? (
        <label htmlFor={`${id}-find`} className="block text-sm">
          Find {/^[aeiou]/i.test(noun) ? "an" : "a"} {noun}{" "}
          <input maxLength={SEARCH_TEXT_MAX} id={`${id}-find`} type="search" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} className={cn(FIELD, "mt-1 block")} />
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
