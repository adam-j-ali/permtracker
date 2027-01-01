"use client";

import { useState } from "react";
import { useMutation } from "convex/react";
import { UserIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { NOBODY, type TeamShow } from "@convex/lib/team";
import { teamName, useTeamPeople } from "@/hooks/useTeamPeople";
import { toast } from "@/lib/toast";
import { givenTo, PersonMenu } from "./PersonMenu";

/** On a list, the person on the team who has the case. A case nobody has says nothing. */
export function WhoHasIt({ id }: { id: Id<"users"> }) {
  const team = useTeamPeople();
  const name = team && teamName(team, id);
  if (!name) return null;
  return (
    <span className="inline-flex min-w-0 max-w-full items-center gap-1 text-sm font-normal text-muted-foreground">
      <UserIcon aria-hidden="true" className="size-4 shrink-0" />{" "}
      <span className="sr-only">Who has the case:</span>{" "}
      <span className="min-w-0 truncate" data-private>{name}</span>
    </span>
  );
}

/** On a case's page, who on the team has it, and the way to give it to somebody else. */
export function WhoHasItMenu({ caseId, assignedTo }: { caseId: Id<"cases">; assignedTo?: Id<"users"> }) {
  const team = useTeamPeople(caseId);
  const assign = useMutation(api.teamCases.assign);
  const [busy, setBusy] = useState(false);
  if (!team) return null;
  const has = team.people.find((p) => p.id === assignedTo)?.id ?? null;

  const give = async (who: TeamShow) => {
    const to = givenTo(who);
    if (to === has) return;
    setBusy(true);
    try {
      await assign({ ids: [caseId], to });
    } catch {
      toast.error("Couldn't change who has this case. Try again.");
    }
    setBusy(false);
  };

  return (
    <PersonMenu team={team} value={has ?? NOBODY} onPick={(who) => void give(who)} last="Nobody yet" busy={busy} className="min-h-11 max-w-full">
      <UserIcon aria-hidden="true" />
      <span className="min-w-0 truncate">
        Who has the case: <span data-private>{teamName(team, has) ?? "nobody yet"}</span>
      </span>
    </PersonMenu>
  );
}
