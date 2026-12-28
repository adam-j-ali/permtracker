"use client";

import { FolderIcon } from "@phosphor-icons/react";

import type { Id } from "@convex/_generated/dataModel";
import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { GroupPicker } from "./GroupPicker";
import { useChangeGroups, useGroupNames } from "./useGroups";

/** On a case's page: the groups it's in, or the way into one. */
export function CaseGroups({ caseId, groups }: { caseId: Id<"cases">; groups: readonly string[] }) {
  const offered = useGroupNames(caseId);
  const { change, busy } = useChangeGroups();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={cn("min-h-11 max-w-full", OWN_CLICK_UNREAD)}>
          <FolderIcon aria-hidden="true" />
          {groups.length > 0 ? (
            <span className="min-w-0 truncate">
              <span className="sr-only">Groups:</span> <span data-private>{groups.join(", ")}</span>
            </span>
          ) : (
            "Add to a group"
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={16} aria-label="Groups" className="w-[min(20rem,calc(100vw-2rem))] border-border">
        <GroupPicker
          label="Group"
          groups={groups}
          offered={offered}
          busy={busy}
          onAdd={(add) => void change([caseId], { add })}
          onRemove={(remove) => void change([caseId], { remove })}
        />
      </PopoverContent>
    </Popover>
  );
}
