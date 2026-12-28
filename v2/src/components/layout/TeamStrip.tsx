"use client";

import { useState } from "react";
import { usePathname } from "next/navigation";
import { useMutation } from "convex/react";
import { ArrowsLeftRightIcon, UsersThreeIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { NOBODY, type TeamShow } from "@convex/lib/team";
import { PersonMenu } from "@/components/team/PersonMenu";
import { Button } from "@/components/ui/button";
import { teamName, useTeamPeople } from "@/hooks/useTeamPeople";
import { useTeamPlace } from "@/hooks/useTeamPlace";
import { toast } from "@/lib/toast";

/** The pages whose lists follow the choice of whose cases to show (convex/lib/teamCases.ts, `readShownCases`). */
const LISTS: ReadonlySet<string> = new Set(["/dashboard", "/cases", "/calendar", "/timeline"]);

/**
 * Whose cases are open, for a firm's team (convex/team.ts). A colleague sees it on every page of the app, so they never
 * wonder whether a case they add joins the firm's or their own, and one press moves between the two. On the pages that
 * list cases, everybody on the team picks here whose to see.
 */
export function TeamStrip() {
  const place = useTeamPlace();
  const people = useTeamPeople();
  const lists = LISTS.has(usePathname() ?? "");
  const workOn = useMutation(api.team.workOn);
  const show = useMutation(api.teamCases.show);
  const [busy, setBusy] = useState(false);
  const team = lists ? people : null;
  if (!place && !team) return null;

  const run = async (work: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    try {
      await work();
    } catch {
      toast.error(failed);
    }
    setBusy(false);
  };

  return (
    <section aria-label="Whose cases are open" className="border-b-2 border-border bg-muted">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-2 sm:px-8">
        <p className="flex min-w-0 items-center gap-2 text-base [overflow-wrap:anywhere]" aria-live="polite">
          <UsersThreeIcon aria-hidden="true" className="size-5 shrink-0" />{" "}
          <span className="min-w-0" data-private={place?.working || undefined}>
            {!place ? "Your team's cases" : place.working ? `You're working on the cases of ${place.invitedBy}.` : "You're working on your own cases."}
          </span>
        </p>{" "}
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {team ? (
            <PersonMenu
              team={team}
              value={team.show}
              onPick={(who: TeamShow) => void run(() => show({ who }), "Couldn't change whose cases show. Try again.")}
              first="Everyone"
              last="Nobody yet"
              className="min-h-11 max-w-full"
            >
              <span className="min-w-0 truncate">
                Showing:{" "}
                <span data-private={(team.show !== null && team.show !== NOBODY) || undefined}>
                  {team.show === null ? "everyone" : team.show === NOBODY ? "nobody yet" : teamName(team, team.show)}
                </span>
              </span>
            </PersonMenu>
          ) : null}{" "}
          {place ? (
            <Button type="button" variant="outline" size="sm" className="min-h-11" loading={busy} disabled={busy} onClick={() => void run(() => workOn({ team: !place.working }), "Couldn't switch. Try again.")}>
              <ArrowsLeftRightIcon aria-hidden="true" />
              {place.working ? "Switch to your own" : "Switch to your team's"}
            </Button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
