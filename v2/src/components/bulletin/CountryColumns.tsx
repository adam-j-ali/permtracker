"use client";

import { useId, useSyncExternalStore, type ReactNode } from "react";

import type { CountryKey } from "@/lib/perm";
import { cn } from "@/lib/utils";

/**
 * A visa bulletin table with a column per country, one country at a time on a phone. Five columns of dates are wider
 * than a phone, so India, Mexico and the Philippines sat off the screen; here the reader picks theirs from a box above
 * the table and its column takes the width. A wide screen shows every column and no box.
 *
 * The table is the page's own: each country's `<th>` and `<td>` carries `data-col={country}`, and this hides the
 * others by a style rule, so every figure stays in the page's HTML. Every table on a page follows one pick.
 */

/** Written out whole, so Tailwind finds each rule. */
const ONLY: Record<CountryKey, string> = {
  worldwide: "max-sm:[&_[data-col]:not([data-col=worldwide])]:hidden",
  china: "max-sm:[&_[data-col]:not([data-col=china])]:hidden",
  india: "max-sm:[&_[data-col]:not([data-col=india])]:hidden",
  mexico: "max-sm:[&_[data-col]:not([data-col=mexico])]:hidden",
  philippines: "max-sm:[&_[data-col]:not([data-col=philippines])]:hidden",
};

// From a phone up to a wide screen the page's sidebar leaves too little room for six columns at full padding: the
// cells tighten and the table takes the width there is, so the last country stays in view.
const FITS = "sm:max-xl:[&_table]:min-w-0 sm:max-xl:[&_th]:px-1.5 sm:max-xl:[&_td]:px-1.5";

let picked: CountryKey | null = null;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => void listeners.delete(fn);
};
const pick = (country: CountryKey) => {
  picked = country;
  listeners.forEach((fn) => fn());
};

export function CountryColumns({
  countries,
  initial = "worldwide",
  className,
  children,
}: {
  /** The table's countries in its own order, with the names its header prints. */
  countries: readonly { key: CountryKey; label: string }[];
  /** The column a phone shows until the reader picks. */
  initial?: CountryKey;
  className?: string;
  children: ReactNode;
}) {
  const id = useId();
  const country = useSyncExternalStore(
    subscribe,
    () => picked ?? initial,
    () => initial,
  );
  return (
    <div className={cn(ONLY[country], FITS, className)}>
      <label
        htmlFor={id}
        className="mt-4 flex min-h-[44px] w-full min-w-0 items-center gap-2 border-2 border-input bg-card px-3 shadow-hard-sm focus-within:ring-2 focus-within:ring-primary sm:hidden"
      >
        <span className="shrink-0 text-sm font-bold text-muted-foreground">Country of birth</span>{" "}
        <select
          id={id}
          value={country}
          onChange={(e) => pick(e.target.value as CountryKey)}
          className="min-h-11 min-w-0 flex-1 truncate bg-transparent text-base outline-none"
        >
          {countries.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </label>{" "}
      {children}
    </div>
  );
}
