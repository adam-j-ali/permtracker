"use client";

import { useEffect, useState } from "react";

import { FIELD, Fold, Group, PickNames, Tick } from "./filterParts";
import { keepWhole } from "@/components/ui/keep-whole";
import { hasEveryWord } from "@/lib/fuzzy";
import { choicesOf, filterWords, NONE_VALUE, recordSet, unquoted, type RecordAsk, type RecordField, type RecordSet, RECORD_TEXT_MAX, RECORD_WHOLE_MAX } from "@/lib/search/records";
import { fiscalYearOf } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { cn } from "@/lib/utils";
import { lowerFirst } from "@convex/lib/format";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";
import { AMOUNT_TEXT_MAX } from "@convex/lib/validation";

/**
 * A list of records' filters in the master search's panel (Dec 14 2026): any one alone, several, or none. Its page (an
 * employer's or a law firm's) is found by name; a name, a city or a ZIP code by any part of its words; each choice is a
 * tick; each figure a range. Every change is a new search from its first page.
 */

/** Choices longer than this get a box to find one, and scroll in their own box. */
const FIND_FROM = 12;

export function RecordFilters({
  ask,
  onChange,
  idPrefix,
  id,
  pages,
}: {
  ask: RecordAsk;
  onChange: (next: RecordAsk) => void;
  idPrefix: string;
  /** The section's anchor, for the quick buttons. */
  id: string;
  /** The picked pages' names, by slug. */
  pages: Record<string, string>;
}) {
  const set = recordSet(ask.set);
  if (!set) return null;
  const put = (key: string, values: string[]) => {
    const filters = { ...ask.filters };
    if (values.length) filters[key] = values;
    else delete filters[key];
    onChange({ ...ask, filters });
  };
  const values = (f: RecordField) => ask.filters[f.key] ?? [];
  const pre = `${idPrefix}-rec-${set.key}`;
  const page = set.fields.find((f) => f.kind === "page");
  const texts = set.fields.filter((f) => f.kind === "text");
  // A choice with no list of values (the month a step finished) is only a way to group: its dates have a range of their own.
  const choices = set.fields.filter((f) => f.kind === "choice" && (f.firstYear || f.choices));
  const dates = set.fields.filter((f) => f.kind === "date");
  const numbers = set.fields.filter((f) => f.kind === "number");
  const figuresOn = numbers.some((f) => values(f).length > 0);

  return (
    <div id={id} className="scroll-mt-4 space-y-6">
      <p className="text-sm text-soft">{keepWhole(`Filters for ${lowerFirst(set.label)}`)}</p>{" "}
      {page && set.link ? (
        <Fold title={page.label} active={values(page).length > 0} onOpen={() => {}}>
          <PickNames
            id={`${pre}-page`}
            kind={set.link.kind}
            noun={set.family === "firm" ? "law firm" : "employer"}
            values={values(page)}
            names={pages}
            onChange={(v) => put(page.key, v)}
          />
        </Fold>
      ) : null}{" "}
      {texts.map((f) => (
        <TextFilter key={f.key} id={`${pre}-${f.key}`} set={set} field={f} single={set.pin?.field === f.key} values={values(f)} onChange={(v) => put(f.key, v)} />
      ))}{" "}
      {choices.map((f) => (
        <ChoiceFilter key={f.key} id={`${pre}-${f.key}`} set={set} field={f} values={values(f)} onChange={(v) => put(f.key, v)} />
      ))}{" "}
      {dates.map((f) => (
        <DateFilter key={f.key} id={`${pre}-${f.key}`} field={f} value={values(f)[0] ?? null} onChange={(v) => put(f.key, v ? [v] : [])} />
      ))}{" "}
      {numbers.length ? (
        <Fold title="Figures" active={figuresOn} onOpen={() => {}}>
          <div className="space-y-5">
            {numbers.map((f) => (
              <NumberFilter key={f.key} id={`${pre}-${f.key}`} field={f} value={values(f)[0] ?? null} onChange={(v) => put(f.key, v ? [v] : [])} />
            ))}
          </div>
        </Fold>
      ) : null}
    </div>
  );
}

/**
 * Words looked for in one text field: each picked set of words is a tick, a new one is typed and kept with Enter. A
 * code matched whole reads as the code, and a field read one value at a time (`single`) takes the new one in its place.
 */
function TextFilter({
  id,
  set,
  field,
  single = false,
  values,
  onChange,
}: {
  id: string;
  set: RecordSet;
  field: RecordField;
  single?: boolean;
  values: string[];
  onChange: (v: string[]) => void;
}) {
  const [typed, setTyped] = useState("");
  const add = () => {
    const v = typed.trim().replace(/\s+/g, " ");
    if (v && !values.includes(v)) onChange(single ? [v] : [...values, v]);
    setTyped("");
  };
  const ask = field.exact
    ? single || !values.length
      ? "A whole code"
      : "Or a whole code"
    : values.length
      ? "Or words in it, or all of it in quotes"
      : "Words in it, or all of it in quotes";
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">{field.label}</legend>{" "}
      {field.note ? <p className="text-sm text-soft">{field.note}</p> : null}{" "}
      {values.map((v) => (
        <Tick
          key={v}
          id={`${id}-${v.replace(/[^A-Za-z0-9]+/g, "_")}`}
          label={v === NONE_VALUE || unquoted(v) !== null ? filterWords(set, field, v) : field.exact ? `Code ${v}` : `Has "${v}"`}
          checked
          onChange={() => onChange(values.filter((x) => x !== v))}
        />
      ))}{" "}
      <label htmlFor={`${id}-words`} className="mt-1 block text-sm">
        {ask}{" "}
        <input
          // A whole name in its quotes runs longer than words typed to find one.
          maxLength={field.exact ? RECORD_TEXT_MAX : RECORD_WHOLE_MAX + 2}
          id={`${id}-words`}
          type="search"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onBlur={add}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
          className={cn(FIELD, "mt-1 block")}
        />
      </label>
    </fieldset>
  );
}

/** One value of a choice or several: a tick each, a long list with a box to find one. */
function ChoiceFilter({
  id,
  set,
  field,
  values,
  onChange,
}: {
  id: string;
  set: RecordSet;
  field: RecordField;
  values: string[];
  onChange: (v: string[]) => void;
}) {
  const [find, setFind] = useState("");
  const options = [
    // The pick of the rows with none, which a counts view's row opens, unticked like any other.
    ...(values.includes(NONE_VALUE) ? [{ value: NONE_VALUE, label: filterWords(set, field, NONE_VALUE) }] : []),
    ...choicesOf(field, fiscalYearOf(easternDay())),
  ];
  const needle = find.trim();
  const long = options.length > FIND_FROM;
  const shown = options.filter((o) => values.includes(o.value) || !needle || hasEveryWord(needle, [o.label, o.value]));
  const toggle = (v: string) => onChange(values.includes(v) ? values.filter((x) => x !== v) : [...values, v]);
  // A big table read a few years at a time takes no more than it reads.
  const max = set.bound?.field === field.key ? set.bound.max : null;
  const body = (
    <>
      {field.note ? <p className="text-sm text-soft">{field.note}</p> : null}{" "}
      {max ? <p className="text-sm text-soft">{`Up to ${max} at a time.`}</p> : null}{" "}
      {long ? (
        <label htmlFor={`${id}-find`} className="mt-1 block text-sm">
          {`Find ${/^[aeiou]/i.test(field.label) ? "an" : "a"} ${field.label.toLowerCase()}`}{" "}
          <input maxLength={SEARCH_TEXT_MAX} id={`${id}-find`} type="search" autoComplete="off" value={find} onChange={(e) => setFind(e.target.value)} className={cn(FIELD, "mt-1 block")} />
        </label>
      ) : null}{" "}
      <div className={cn("mt-1", long && "max-h-80 overflow-y-auto", !long && options.length > 3 && "grid grid-cols-2 gap-x-3 [&>*]:min-w-0")}>
        {shown.map((o) => (
          <Tick
            key={o.value}
            id={`${id}-${o.value.replace(/[^A-Za-z0-9]+/g, "_")}`}
            label={o.label}
            checked={values.includes(o.value)}
            onChange={() => {
              if (!values.includes(o.value) && max && values.length >= max) return;
              toggle(o.value);
            }}
          />
        ))}
      </div>
    </>
  );
  // A long list folds until it's opened or holds a pick; a short one stays open.
  return long ? (
    <Fold title={field.label} active={values.length > 0} onOpen={() => {}}>
      <fieldset>
        <legend className="sr-only">{field.label}</legend>{" "}
        {body}
      </fieldset>
    </Fold>
  ) : (
    <Group legend={field.label}>{body}</Group>
  );
}

/** A date's range: from, through, either or both, each a day picked in the browser's own date box. */
function DateFilter({ id, field, value, onChange }: { id: string; field: RecordField; value: string | null; onChange: (v: string | null) => void }) {
  const [from0, to0] = value ? value.split("..") : ["", ""];
  // A month's field is picked by month: the address keeps each end's day, the box shows its month.
  const month = field.grain === "month";
  const [from, to] = month ? [(from0 ?? "").slice(0, 7), (to0 ?? "").slice(0, 7)] : [from0 ?? "", to0 ?? ""];
  const set = (a: string, b: string) => onChange(a || b ? `${a}..${b}` : null);
  const type = month ? "month" : "date";
  return (
    <fieldset>
      <legend className="font-heading text-base font-bold">{field.label}</legend>{" "}
      <div className="mt-2 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-1 [&>*]:min-w-0">
        <label htmlFor={`${id}-from`} className="text-sm">
          From{" "}
          <input id={`${id}-from`} type={type} value={from} onChange={(e) => set(e.target.value, to)} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>{" "}
        <label htmlFor={`${id}-to`} className="text-sm">
          Through{" "}
          <input id={`${id}-to`} type={type} value={to} onChange={(e) => set(from, e.target.value)} className={cn(FIELD, "mt-1 block min-w-0")} />
        </label>
      </div>
    </fieldset>
  );
}

/** A loosely typed figure ("1,200", "$95000"), or null. */
const figure = (s: string): string | null => {
  const t = s.replace(/[$,\s]/g, "");
  return t !== "" && Number.isFinite(Number(t)) ? String(Number(t)) : null;
};

/** A figure's range: from, up to, either or both, applied on Enter or leaving the box. */
function NumberFilter({ id, field, value, onChange }: { id: string; field: RecordField; value: string | null; onChange: (v: string | null) => void }) {
  const [lo0, upper] = !value || value === NONE_VALUE ? ["", ""] : value.includes("..") ? value.split("..") : [value, value];
  // A counts view's row opens a range that stops short of its end ("..<365"): its box reads "Under" until retyped.
  const under = !!upper?.startsWith("<");
  const hi0 = under ? upper!.slice(1) : upper;
  const [lo, setLo] = useState(lo0 ?? "");
  const [hi, setHi] = useState(hi0 ?? "");
  useEffect(() => setLo(lo0 ?? ""), [lo0]);
  useEffect(() => setHi(hi0 ?? ""), [hi0]);
  const apply = () => {
    // Leaving a box untouched changes nothing, so a range or a pick the boxes can't say is kept.
    if (lo === (lo0 ?? "") && hi === (hi0 ?? "")) return;
    const [a, b] = [figure(lo), figure(hi)];
    const next = a === null && b === null ? null : a !== null && a === b ? a : `${a ?? ""}..${b ?? ""}`;
    if (next !== value) onChange(next);
  };
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      apply();
    }
  };
  return (
    <fieldset>
      <legend className="text-base font-semibold">{field.label}</legend>{" "}
      <div className="mt-1 grid grid-cols-2 gap-2 [&>*]:min-w-0">
        <label htmlFor={`${id}-min`} className="text-sm">
          From{" "}
          <input maxLength={AMOUNT_TEXT_MAX} id={`${id}-min`} inputMode="decimal" value={lo} onChange={(e) => setLo(e.target.value)} onBlur={apply} onKeyDown={onKey} className={cn(FIELD, "mt-1 block")} />
        </label>{" "}
        <label htmlFor={`${id}-max`} className="text-sm">
          {under && hi === hi0 ? "Under" : "Up to"}{" "}
          <input maxLength={AMOUNT_TEXT_MAX} id={`${id}-max`} inputMode="decimal" value={hi} onChange={(e) => setHi(e.target.value)} onBlur={apply} onKeyDown={onKey} className={cn(FIELD, "mt-1 block")} />
        </label>
      </div>
    </fieldset>
  );
}
