"use client";

import { useId } from "react";

import { RecentSearchesField } from "@/components/search/RecentSearches";
import { formatInt } from "@/lib/format";

/** The words a list's own filter holds at most. */
const WORDS_MAX = 80;

/** The box that narrows a list on its page as words are typed, with the reader's recent searches, and how many match. */
export function ListFilter({
  label,
  placeholder,
  value,
  onChange,
  found,
  total,
  noun,
  className = "max-w-xl",
}: {
  /** What the box finds, as its visible name ("Find a form"). */
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  found: number;
  total: number;
  /** Plural ("forms"). */
  noun: string;
  className?: string;
}) {
  const id = useId();
  return (
    <>
      <RecentSearchesField record="filter" value={value} onRestore={onChange} className={className}>
        <label className="flex min-h-11 w-full items-center gap-2 border-2 border-input bg-card px-3 shadow-hard-sm focus-within:ring-2 focus-within:ring-ring">
          <span className="shrink-0 text-sm font-bold text-muted-foreground">{label}</span>{" "}
          <input
            type="search"
            autoComplete="off"
            value={value}
            maxLength={WORDS_MAX}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            aria-describedby={`${id}-count`}
            className="min-h-11 w-full min-w-0 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </label>
      </RecentSearchesField>{" "}
      <p id={`${id}-count`} role="status" className="mt-2 text-sm text-muted-foreground">
        {value.trim() ? `${formatInt(found)} of ${formatInt(total)} ${noun} match` : `All ${formatInt(total)} ${noun}`}
      </p>{" "}
    </>
  );
}
