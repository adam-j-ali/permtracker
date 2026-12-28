"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { XIcon } from "@phosphor-icons/react";

import { GROUP_NAME_MAX, groupKey } from "@convex/lib/groups";
import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { Button } from "@/components/ui/button";
import { FIELD_BOX } from "@/lib/fieldBox";
import { cn } from "@/lib/utils";

/**
 * A box that offers the account's group names as you type and takes a new one, with the groups already picked above it,
 * each removable. No form of its own, so it can sit inside the case form.
 */
export function GroupPicker({
  groups = [],
  offered,
  onAdd,
  onRemove,
  label,
  busy = false,
  addOnBlur = false,
}: {
  groups?: readonly string[];
  offered: readonly { name: string }[];
  onAdd: (name: string) => void;
  onRemove?: (name: string) => void;
  label: string;
  busy?: boolean;
  /** In a form, a name typed and left counts: Save mustn't drop it. */
  addOnBlur?: boolean;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const add = () => {
    const name = typed.trim();
    if (!name || busy) return;
    setTyped("");
    onAdd(name);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    add();
  };
  const held = new Set(groups.map(groupKey));

  return (
    <div className={cn("space-y-2", OWN_CLICK_UNREAD)}>
      <label htmlFor={id} className="block text-sm font-semibold">
        {label}
      </label>
      {onRemove && groups.length > 0 ? (
        <ul className="flex flex-wrap gap-2">
          {groups.map((g) => (
            <li key={g} className="min-w-0 max-w-full">
              <Button type="button" variant="secondary" className="min-h-11 max-w-full font-normal" disabled={busy} onClick={() => onRemove(g)} aria-label={`Take out of ${g}`} data-private>
                <span className="min-w-0 truncate">{g}</span>
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      <div className="flex gap-2">
        <input
          id={id}
          list={`${id}-offered`}
          className={cn(FIELD_BOX, "w-full flex-1")}
          value={typed}
          maxLength={GROUP_NAME_MAX}
          autoComplete="off"
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={addOnBlur ? add : undefined}
          data-private
        />
        <datalist id={`${id}-offered`} data-private>
          {offered.filter((o) => !held.has(groupKey(o.name))).map((o) => (
            <option key={o.name} value={o.name} />
          ))}
        </datalist>
        <Button type="button" variant="outline" className="min-h-11" disabled={busy || !typed.trim()} onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}
