"use client";

import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { useGroupsShown } from "./useGroups";

/** How many of a case's groups a card or a row names before "+1". */
const CHIPS_SHOWN = 2;

/** The groups a case is in, on its card or row. */
export function GroupChips({ groups }: { groups: readonly string[] }) {
  if (!useGroupsShown()) return null;
  const rest = groups.length - CHIPS_SHOWN;
  return (
    <span className={cn("inline-flex min-w-0 max-w-full flex-wrap items-center gap-1", OWN_CLICK_UNREAD)}>
      <span className="sr-only">Groups:</span>{" "}
      {groups.slice(0, CHIPS_SHOWN).map((g) => (
        <Badge key={g} variant="secondary" className="max-w-40 font-normal" title={g} data-private>
          <span className="truncate">{g}</span>
        </Badge>
      ))}
      {rest > 0 ? <span className="text-sm text-muted-foreground">{` +${rest}`}</span> : null}
    </span>
  );
}
