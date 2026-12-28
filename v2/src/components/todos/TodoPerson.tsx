"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { UserIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { NOBODY, type TeamShow } from "@convex/lib/team";
import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { givenTo, PersonMenu } from "@/components/team/PersonMenu";
import { teamName, type TeamPeople } from "@/hooks/useTeamPeople";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";

/** Who on the firm's team does a to-do, and the way to give it to somebody (convex/teamCases.ts). */
export function TodoPerson({ caseId, noteId, assignedTo, team }: { caseId: Id<"cases">; noteId: string; assignedTo?: Id<"users">; team: TeamPeople }) {
  const give = useMutation(api.teamCases.giveTodo);
  const [busy, setBusy] = useState(false);
  const has = team.people.find((p) => p.id === assignedTo)?.id ?? null;

  const pick = async (who: TeamShow) => {
    const to = givenTo(who);
    if (to === has) return;
    setBusy(true);
    try {
      await give({ caseId, noteId, to });
    } catch {
      toast.error("Couldn't change who does this. Try again.");
    }
    setBusy(false);
  };

  return (
    <PersonMenu team={team} value={has ?? NOBODY} onPick={(who) => void pick(who)} last="Nobody" busy={busy} className={cn("min-h-11 max-w-full", OWN_CLICK_UNREAD)}>
      <UserIcon aria-hidden="true" />
      <span className="min-w-0 truncate">{has === null ? "Give to" : <span data-private>{teamName(team, has)}</span>}</span>
    </PersonMenu>
  );
}
