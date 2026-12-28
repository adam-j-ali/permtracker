"use client";

import { CompareBox, type Compared } from "./CompareBox";
import { PeriodBars } from "./PeriodBars";
import { keepWhole } from "@/components/ui/keep-whole";
import { ChoiceRow } from "@/components/ui/choice-row";
import { usePublicQuery } from "@/hooks/usePublicQuery";
import { FIELD_BOX } from "@/lib/fieldBox";
import { lowerFirst } from "@/lib/format";
import { apiUrl, GRAIN_LABEL, type SearchView } from "@/lib/search/address";
import { ROWS_FIGURE, timeFigures, type RecordAsk, type RecordSet } from "@/lib/search/records";
import { barsOf, figureLabels, grainFor, grainsFor, presetsFor, timeDateOf, type RecordCompare, type RecordSeries } from "@/lib/search/recordTime";
import type { Grain, Period } from "@/lib/search/periods";
import type { SearchQuery } from "@/lib/search/query";
import { shortDate } from "@convex/lib/months";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

/**
 * A list of records over time (src/lib/search/recordTime.ts): bars by period and two periods side by side, by the date
 * the reader picks among the set's own. Every choice is in the address.
 */

/** The most choices a row of buttons takes before a list of them reads better. */
const ROW_CHOICES = 3;

export function RecordPeriods({
  set,
  query,
  view,
  onChange,
  heading,
}: {
  set: RecordSet;
  query: SearchQuery;
  view: SearchView;
  onChange: (query: SearchQuery, view: SearchView) => void;
  heading?: React.ReactNode;
}) {
  const ask = query.records;
  const date = timeDateOf(set, ask)!;
  const grain = grainFor(date.finest, view.grain);
  const presets = presetsFor(date.finest);
  const compare = view.compare && presets.includes(view.compare) ? view.compare : null;
  const series = usePublicQuery<RecordSeries>(apiUrl("record-series", query, { grain }));
  const compared = usePublicQuery<RecordCompare>(
    compare ? apiUrl("record-compare", query, { grain, preset: compare, ...(view.focus ? { focus: view.focus } : {}) }) : "skip",
  );
  const figures = figureLabels(set);
  const shownKey = figures.some((f) => f.key === barsOf(set, ask)) ? barsOf(set, ask) : ROWS_FIGURE;
  const figure = figures.find((f) => f.key === shownKey)!;
  const answered = series.data?.set === set.key && series.data.date === date.field.key ? series.data : undefined;
  const setAsk = (next: Partial<RecordAsk>, nextView: SearchView = view) => onChange({ ...query, records: { ...ask, ...next }, page: 1 }, nextView);

  // One period's rows: the date narrowed to it (a fiscal year, for a list kept by year), in the list.
  const listPeriod = (p: Period) => {
    const value = date.finest === "fy" ? p.end.slice(0, 4) : `${p.start}..${p.end}`;
    setAsk({ filters: { ...ask.filters, [date.field.key]: [value] } }, { ...view, mode: "list", compare: null, focus: null });
  };

  const c = compared.data?.set === set.key && compared.data.date === date.field.key ? compared.data : undefined;
  const answerNotes = c?.beforeData && c.held.since ? `The record starts ${shortDate(c.held.since)}, so the earlier period is only partly held.` : undefined;
  const comparison: Compared | undefined = c && {
    label: c.label,
    toDate: c.toDate,
    base: { label: c.base.label, total: c.base.figures[shownKey] ?? null },
    against: { label: c.against.label, total: c.against.figures[shownKey] ?? null },
    change: c.change[shownKey] ?? null,
    note: answerNotes,
    rows:
      figures.length > 1
        ? figures.map((f) => ({ key: f.key, label: f.label, base: c.base.figures[f.key] ?? null, against: c.against.figures[f.key] ?? null, change: c.change[f.key] ?? null }))
        : [],
  };
  const reaches = answered?.held.asOf ? shortDate(answered.held.asOf) : null;
  const headingId = `records-${set.key}-heading`;
  const noun = shownKey === ROWS_FIGURE ? set.many : lowerFirst(figure.label);

  return (
    <section aria-labelledby={headingId} className="scroll-mt-24">
      <h2 id={headingId} className={cn(SECTION_TITLE, !heading && "sr-only")}>
        {keepWhole(set.label)}
      </h2>{" "}
      {heading}{" "}
      {[...(answered?.refused ?? [])].map((r) => (
        <p key={r} className="mt-4 bg-tint p-4 text-sm">{`${r}.`}</p>
      ))}{" "}
      <div className="mt-6">
        <PeriodBars
          title={`${set.label} by period`}
          controls={
            <>
              {set.time!.dates.length === 1 ? null : set.time!.dates.length <= ROW_CHOICES ? (
                <ChoiceRow<string>
                  label="Count by"
                  options={set.time!.dates.map((d) => ({ value: d.field, label: set.fields.find((f) => f.key === d.field)!.label }))}
                  value={date.field.key}
                  onChange={(on) => setAsk({ on }, { ...view, focus: null })}
                />
              ) : (
                <label className="block min-w-0 max-w-full text-sm font-semibold">
                  Count by{" "}
                  <select value={date.field.key} onChange={(e) => setAsk({ on: e.target.value }, { ...view, focus: null })} className={`mt-1 block max-w-full ${FIELD_BOX}`}>
                    {set.time!.dates.map((d) => (
                      <option key={d.field} value={d.field}>
                        {set.fields.find((f) => f.key === d.field)!.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}{" "}
              {grainsFor(date.finest).length > 1 ? (
                <ChoiceRow<Grain>
                  label="One bar per"
                  options={grainsFor(date.finest).map((g) => ({ value: g, label: GRAIN_LABEL[g] }))}
                  value={grain}
                  onChange={(g) => onChange(query, { ...view, grain: g, focus: null })}
                />
              ) : null}{" "}
              {timeFigures(set).length > 0 ? (
                <label className="block min-w-0 max-w-full text-sm font-semibold">
                  Bars show{" "}
                  <select value={shownKey} onChange={(e) => setAsk({ bars: e.target.value })} className={`mt-1 block max-w-full ${FIELD_BOX}`}>
                    {figures.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>
          }
          points={answered?.points.map((p) => ({
            period: p.period,
            label: p.label,
            current: p.current,
            total: p.figures[shownKey] ?? null,
            parts: [{ key: shownKey, label: figure.label, fill: "bg-chart-blue", n: p.figures[shownKey] ?? 0 }],
          }))}
          failed={series.failed}
          failedWords={series.failure?.message ?? "The bars couldn't be counted just now. Try again in a moment, or pick a longer period."}
          emptyWords={`No ${set.one} in this view has a date to count by.`}
          legend={[]}
          noun={noun}
          verb={date.field.label}
          grain={grain}
          onPick={listPeriod}
          note={[answered?.note, answered?.undated ? `${answered.undated.toLocaleString("en-US")} ${answered.undated === 1 ? `${set.one} has` : `${set.many} have`} no ${lowerFirst(date.field.label)} date and aren't drawn.` : null].filter(Boolean).join(" ") || undefined}
          currentNote={`The hatched bar is a period the data hasn't reached the end of${reaches ? ` (it reaches ${reaches})` : ""}: its figures are still growing.`}
          marked={c ? { base: c.base.period.start, against: c.against.period.start } : null}
        />
      </div>{" "}
      <CompareBox
        presets={presets}
        value={compare}
        onCompare={(next) => onChange(query, { ...view, compare: next })}
        periods={[...(answered?.points ?? [])].reverse().map((p) => ({ start: p.period.start, label: p.label }))}
        focus={view.focus}
        onFocus={(focus) => onChange(query, { ...view, focus })}
        currentLabel="The newest one held"
        answer={comparison}
        failed={compared.failed}
        rowHeading="Figure"
      />{" "}
      <p className="mt-6 max-w-3xl text-sm text-soft">{keepWhole(set.source)}</p>
    </section>
  );
}
