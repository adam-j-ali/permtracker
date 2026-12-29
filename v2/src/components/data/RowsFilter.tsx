"use client";

import { useMemo, useState } from "react";

import { ListFilter } from "@/components/search/ListFilter";
import { hasEveryWord } from "@/lib/fuzzy";

/**
 * A search box over rows the server drew in a shape of their own (a form's fees over several lines of one table, under
 * the heading of its group). The rows stay in the page as they are: a style rule hides each one that doesn't match, and
 * a group with none left. A row carries `data-row`, its group `data-row-group`, inside the element `listId` names.
 */
export function RowsFilter({
  listId,
  groups,
  label,
  placeholder,
  noun,
  className,
}: {
  listId: string;
  /** Every row by its `data-row`, with the words it's found by; a group's name finds all of its rows. */
  groups: readonly { id: string; title: string; rows: readonly { key: string; find: string }[] }[];
  label: string;
  placeholder: string;
  /** Plural ("forms"). */
  noun: string;
  className?: string;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim();
  const total = groups.reduce((n, g) => n + g.rows.length, 0);
  const hidden = useMemo(
    () =>
      groups.map((g) => ({ id: g.id, of: g.rows.length, keys: q ? g.rows.filter((r) => !hasEveryWord(q, [`${g.title} ${r.find}`])).map((r) => r.key) : [] })),
    [groups, q],
  );
  const gone = hidden.flatMap((g) => (g.keys.length === g.of ? [`[data-row-group="${g.id}"]`] : g.keys.map((k) => `[data-row="${k}"]`)));
  return (
    <div className={className}>
      <ListFilter
        label={label}
        placeholder={placeholder}
        value={query}
        onChange={setQuery}
        found={total - hidden.reduce((n, g) => n + g.keys.length, 0)}
        total={total}
        noun={noun}
      />
      {gone.length > 0 ? <style>{`#${listId} :is(${gone.join(",")}){display:none}`}</style> : null}
    </div>
  );
}
