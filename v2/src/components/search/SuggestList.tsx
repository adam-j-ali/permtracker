"use client";

import * as React from "react";
import type { Icon } from "@phosphor-icons/react";

import { cn } from "@/lib/utils";

/**
 * The list a search box opens under itself as someone types: rows grouped by kind, each a page, a pick or the search
 * itself. An ARIA combobox: focus stays in the box, the arrows move through the rows, Enter takes the one they're on and
 * Escape puts the list away. The box owns its words and what a row does; this owns the rows and the keys.
 */
export interface SuggestOption {
  id: string;
  /** The heading it sits under; none for the rows at the top. */
  group: string;
  label: string;
  note?: string;
  /** The page it opens; none for a row the box acts on itself. */
  href?: string;
  /** A mark for the rows that act or come from this browser; the names are told apart by their headings. */
  icon?: Icon;
  /** The row Enter takes with nothing picked: sending the form. */
  action?: boolean;
}

const PANEL =
  "@container absolute -inset-x-0.5 top-full z-50 mt-1.5 border-2 border-foreground bg-popover text-left text-base text-popover-foreground shadow-hard animate-in fade-in-0 duration-150 motion-reduce:animate-none";
const HEADING = "px-3 pb-1 pt-3 text-sm font-semibold text-muted-foreground";
const ROW = "flex min-h-11 w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-foreground";
/** The row the arrows are on: the box's own focus ring, drawn inside the row, on the hover grey. */
const ACTIVE = "bg-accent ring-2 ring-inset ring-ring";
/** The row Enter takes: the action, set apart the way the palette sets apart its own (a tinted row, a lime edge). */
const ACTION_ROW = "border-l-4 border-primary bg-tint font-semibold dark:bg-muted";

export interface SuggestKeys {
  active: number;
  setActive: (i: number) => void;
  onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  /** The input's half of the combobox. */
  input: {
    role: "combobox";
    "aria-autocomplete": "list";
    "aria-expanded": boolean;
    "aria-controls": string | undefined;
    "aria-activedescendant": string | undefined;
  };
}

/** The keys of a box with this list, and what its input says about it. */
export function useSuggestKeys({
  options,
  open,
  listId,
  onPick,
  setDismissed,
  canReopen,
}: {
  options: readonly SuggestOption[];
  open: boolean;
  listId: string;
  /** A row taken with Enter; the action row is the form's own, so it never comes here. */
  onPick: (o: SuggestOption, at: number) => void;
  setDismissed: (dismissed: boolean) => void;
  /** Whether the down arrow brings a put-away list back. */
  canReopen: boolean;
}): SuggestKeys {
  const [active, setActive] = React.useState(0);
  // A new set of rows starts on the first, the row Enter takes anyway.
  const optionKey = options.map((o) => o.id).join("|");
  const [keyed, setKeyed] = React.useState(optionKey);
  if (keyed !== optionKey) {
    setKeyed(optionKey);
    setActive(0);
  }
  // The row the arrows are on stays in sight in a list that scrolls.
  React.useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, open, listId]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === "ArrowDown" && canReopen && options.length > 0) {
        e.preventDefault();
        setDismissed(false);
      }
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (i + step + options.length) % options.length);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setDismissed(true);
    } else if (e.key === "Enter") {
      const o = options[active];
      // The first row is what the form does on its own: let it.
      if (!o || o.action) return;
      e.preventDefault();
      onPick(o, active);
    } else if (e.key === "Tab") {
      setDismissed(true);
    }
  };

  return {
    active,
    setActive,
    onKeyDown,
    input: {
      role: "combobox",
      "aria-autocomplete": "list",
      "aria-expanded": open,
      "aria-controls": open ? listId : undefined,
      "aria-activedescendant": open ? `${listId}-${active}` : undefined,
    },
  };
}

export function SuggestPanel({
  listId,
  options,
  active,
  onHover,
  onPick,
  foot,
}: {
  listId: string;
  options: readonly SuggestOption[];
  active: number;
  onHover: (i: number) => void;
  onPick: (o: SuggestOption, at: number) => void;
  /** A line under the rows, while names are still being looked up or couldn't be. */
  foot?: string | null;
}) {
  // Rows by group, in order, each row keeping its place in the whole list for the arrows.
  const grouped: { heading: string; rows: { o: SuggestOption; i: number }[] }[] = [];
  options.forEach((o, i) => {
    const last = grouped[grouped.length - 1];
    if (last && last.heading === o.group) last.rows.push({ o, i });
    else grouped.push({ heading: o.group, rows: [{ o, i }] });
  });
  const row = ({ o, i }: { o: SuggestOption; i: number }) => (
    <OptionRow key={o.id} o={o} i={i} id={`${listId}-${i}`} active={i === active} onPick={onPick} onHover={onHover} />
  );
  return (
    // A press on the list keeps focus in the box, so the list doesn't close before the press lands.
    <div className={PANEL} onMouseDown={(e) => e.preventDefault()}>
      <ul id={listId} role="listbox" aria-label="Suggestions">
        {grouped.map((g) =>
          g.heading ? (
            <li key={g.heading} role="group" aria-label={g.heading}>
              <p aria-hidden="true" className={HEADING}>
                {g.heading}
              </p>{" "}
              <ul role="presentation">{g.rows.map(row)}</ul>
            </li>
          ) : (
            g.rows.map(row)
          ),
        )}
      </ul>{" "}
      {foot ? <p className="border-t-2 border-border px-3 py-2 text-sm text-muted-foreground">{foot}</p> : null}
    </div>
  );
}

function OptionRow({
  o,
  i,
  id,
  active,
  onPick,
  onHover,
}: {
  o: SuggestOption;
  i: number;
  id: string;
  active: boolean;
  onPick: (o: SuggestOption, at: number) => void;
  onHover: (i: number) => void;
}) {
  const Glyph = o.icon;
  return (
    <li
      id={id}
      role="option"
      aria-selected={active}
      onClick={() => onPick(o, i)}
      onMouseMove={() => {
        if (!active) onHover(i);
      }}
      className={cn(ROW, o.action && ACTION_ROW, active && ACTIVE)}
    >
      {Glyph ? (
        <>
          <Glyph aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />{" "}
        </>
      ) : null}
      {/* In a wide list the note sits at the row's end; in a narrow one, under the name, every row alike. */}
      <span className="flex min-w-0 flex-1 flex-col @xs:flex-row @xs:items-baseline @xs:justify-between @xs:gap-x-3">
        <span className="min-w-0 break-words" translate="no">
          {o.label}
        </span>
        {o.note ? (
          <>
            {" "}
            <span className="shrink-0 text-sm font-normal text-muted-foreground">{o.note}</span>
          </>
        ) : null}
      </span>
    </li>
  );
}
