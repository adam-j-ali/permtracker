"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { useNameSuggestions } from "./DidYouMean";
import { formatInt } from "@/lib/format";
import { LIST_MAX } from "@/lib/search/query";
import { cn } from "@/lib/utils";

/**
 * The filter panel's parts, shared by DOL's filters (FilterPanel), the immigration courts' (CourtFilters) and the
 * record lists' (RecordFilters): a group of ticks under its legend, one tick, a folded section, the one field style
 * (16px text, 44px tall), and the employer and law firm finder.
 */

/**
 * Any number of employers or law firms, found by name: a few letters ask the site's own name lookup, and each name
 * found is a tick with the filings behind it. Picked ones stay listed first, with their names, so they can be taken
 * off; a list holds at most LIST_MAX, as the address does.
 */
export function PickNames({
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

export function Group({ legend, id, children }: { legend: string; id?: string; children: ReactNode }) {
  return (
    <fieldset id={id} className="scroll-mt-4">
      <legend className="font-heading text-base font-bold">{legend}</legend>{" "}
      <div className="mt-1">{children}</div>
    </fieldset>
  );
}

export function Tick({
  id,
  label,
  count,
  checked,
  onChange,
  swatch,
  off,
}: {
  id: string;
  label: string;
  count?: number;
  checked: boolean;
  onChange: () => void;
  swatch?: string;
  /** Why it can't be picked now, said in place of its count; one already picked can still be taken off. */
  off?: string;
}) {
  return (
    <label htmlFor={id} className={cn("flex min-h-11 items-center gap-3 text-base", off && !checked ? "cursor-not-allowed text-soft" : "cursor-pointer")}>
      <input id={id} type="checkbox" checked={checked} disabled={!!off && !checked} onChange={onChange} className="size-5 shrink-0 accent-primary-text" />{" "}
      {swatch ? <span aria-hidden="true" className={cn("size-3.5 shrink-0 border border-foreground", swatch)} /> : null}{" "}
      <span className="min-w-0 flex-1">{keepWhole(label)}</span>{" "}
      {off ? (
        <span className="text-sm text-soft">{off}</span>
      ) : count !== undefined ? (
        <span className="font-mono text-sm tabular-nums text-soft">{formatInt(count)}</span>
      ) : null}
    </label>
  );
}

export const FIELD = "h-11 w-full min-w-0 border-2 border-input bg-card px-2 text-base placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function Fold({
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
        <CaretDownIcon aria-hidden="true" className="size-4 group-open:rotate-180 transition-transform duration-200 motion-reduce:transition-none" />
      </summary>{" "}
      <div className="pb-1">{children}</div>
    </details>
  );
}
