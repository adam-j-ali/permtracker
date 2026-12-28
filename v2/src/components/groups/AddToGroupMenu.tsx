"use client";

import { useState } from "react";
import { FolderIcon } from "@phosphor-icons/react";

import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { toast } from "@/lib/toast";
import { GroupPicker } from "./GroupPicker";
import { useChangeGroups, useGroupNames } from "./useGroups";

/** For the cases picked on the list: put them all into one group. */
export function AddToGroupMenu({ ids, onDone, className }: { ids: Id<"cases">[]; onDone: () => void; className?: string }) {
  const offered = useGroupNames();
  const { change, busy } = useChangeGroups();
  const [open, setOpen] = useState(false);

  const add = async (name: string) => {
    const done = await change(ids, { add: name });
    if (!done) return;
    setOpen(false);
    const many = (n: number) => `${n} ${n === 1 ? "case" : "cases"}`;
    toast.success(done.full > 0 ? `${many(done.changed)} added. ${many(done.full)} already in as many groups as a case can be.` : `${many(done.changed)} added.`);
    onDone();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={className} disabled={busy}>
          <FolderIcon aria-hidden="true" />
          Add to a group
        </Button>
      </PopoverTrigger>
      {/* Above the bar for several picked cases (SelectionBar, z-[60]). */}
      <PopoverContent align="start" side="top" collisionPadding={16} aria-label="Add to a group" className="z-[70] w-[min(20rem,calc(100vw-2rem))] border-border">
        <GroupPicker label="Group" offered={offered} busy={busy} onAdd={(name) => void add(name)} />
      </PopoverContent>
    </Popover>
  );
}
