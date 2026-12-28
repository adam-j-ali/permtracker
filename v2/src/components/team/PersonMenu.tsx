"use client";

import type { ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { NOBODY, type TeamShow } from "@convex/lib/team";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { teamName, type TeamPeople } from "@/hooks/useTeamPeople";

type Choice = Exclude<TeamShow, null>;

/**
 * Pick one person on the team, or one of the other answers (`first` above the people, `last` below them). With `value`
 * the picked one is marked; without it, it's a list of things to do ("Give to").
 */
export function PersonMenu({
  team,
  value,
  onPick,
  first,
  last,
  children,
  busy = false,
  className,
}: {
  team: TeamPeople;
  value?: TeamShow;
  onPick: (who: TeamShow) => void;
  /** The answer that isn't a person, above them: everyone (null). */
  first?: string;
  /** The one below them: nobody. */
  last: string;
  children: ReactNode;
  busy?: boolean;
  className?: string;
}) {
  const everyone = "everyone";
  const answers = [
    ...(first ? [{ key: everyone, words: first, person: false }] : []),
    ...team.people.map((p) => ({ key: p.id as string, words: teamName(team, p.id)!, person: true })),
    { key: NOBODY as string, words: last, person: false },
  ];
  const pick = (key: string) => onPick(key === everyone ? null : (key as Choice));
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className={className} loading={busy} disabled={busy}>
          {children}
          <CaretDownIcon aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      {/* Above the bar for several picked cases (SelectionBar, z-[60]). */}
      <DropdownMenuContent align="start" collisionPadding={16} className="z-[70] max-w-[min(20rem,calc(100vw-2rem))]">
        {value === undefined ? (
          answers.map((a) => (
            <DropdownMenuItem key={a.key} onSelect={() => pick(a.key)}>
              <span className="min-w-0 [overflow-wrap:anywhere]" data-private={a.person || undefined}>{a.words}</span>
            </DropdownMenuItem>
          ))
        ) : (
          <DropdownMenuRadioGroup value={value ?? (first ? everyone : NOBODY)} onValueChange={pick}>
            {answers.map((a) => (
              <DropdownMenuRadioItem key={a.key} value={a.key}>
                <span className="min-w-0 [overflow-wrap:anywhere]" data-private={a.person || undefined}>{a.words}</span>
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What `assign` is given for a pick: nobody is no person at all. */
export const givenTo = (who: TeamShow): Id<"users"> | null => (who === NOBODY ? null : who);
