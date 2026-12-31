"use client";

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";

import { api } from "@convex/_generated/api";
import { INVITE_DAYS } from "@convex/lib/clientCaseLinks";
import { longDate } from "@convex/lib/months";
import { COLLEAGUE_CAN, COLLEAGUE_CANT } from "@convex/lib/team";
import { BoldPicture } from "@/components/ui/bold-picture";
import { InvitePeople } from "@/components/invites/InvitePeople";
import { Button } from "@/components/ui/button";
import { easternDay } from "@/lib/time";
import { toast } from "@/lib/toast";
import { SettingsCard } from "./SettingsCard";

type Team = NonNullable<FunctionReturnType<typeof api.team.mine>>;
type Colleague = Team["team"][number];

const STATE = { invited: "waiting", member: "in", ended: "over" } as const;

const day = (ms: number | null) => (ms ? longDate(easternDay(ms)) : null);

const WORDS = {
  list: "Your team",
  label: "Your colleague's work email",
  help: `They accept from a PERM Tracker account on this address, and can make one when they open it. The link works for ${INVITE_DAYS} days.`,
  someone: "a colleague",
  first: "Invite a colleague",
  another: "Invite another colleague",
  sent: "Invitation sent. They work on your cases once they accept.",
  end: "Take off the team",
  endAsk: "Take off your team:",
  endMeans: "They stop seeing your cases at once. What they added or changed stays. You can invite them again later.",
  ended: "Taken off. They no longer see your cases.",
} as const;

/** Where one colleague stands, in a sentence. `now` decides whether a waiting invitation ran out. */
export function colleagueLine(row: Colleague, now: number): string {
  if (row.state === "member") return `${row.email} joined on ${day(row.joinedAt)}.`;
  if (row.state === "ended") {
    if (row.endedHow === "left") return `A colleague left your team on ${day(row.endedAt)}.`;
    if (row.endedHow === "declined") return `A colleague declined your invitation on ${day(row.endedAt)}.`;
    return `An invitation ran out on ${day(row.endedAt)} without an answer.`;
  }
  if (row.inviteFailed) return `We couldn't send the invitation to ${row.email}.`;
  if (now > row.expiresAt) return `The invitation to ${row.email} ran out on ${day(row.expiresAt)}.`;
  return `Invited ${row.email} on ${day(row.lastSentAt)}. The link works until ${day(row.expiresAt)}.`;
}

/** The team the person is on: whose cases, since when, and the way out. */
function PlaceCard({ place }: { place: NonNullable<Team["place"]> }) {
  const leave = useMutation(api.team.leave);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const onLeave = async () => {
    setBusy(true);
    try {
      await leave({});
      toast.success("You left the team.");
    } catch {
      toast.error("Couldn't leave the team. Try again.");
      setBusy(false);
    }
  };
  return (
    <SettingsCard title="The team you're on" description={`You can ${COLLEAGUE_CAN}. ${COLLEAGUE_CANT}`}>
      <p className="text-base [overflow-wrap:anywhere]" data-private>
        {`You joined ${place.invitedBy} on ${day(place.joinedAt)}.`}
      </p>{" "}
      {asking ? (
        <div className="space-y-3">
          <p className="text-base">Their cases leave your account at once. To come back you need a new invitation.</p>{" "}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="destructive" className="min-h-11" loading={busy} disabled={busy} onClick={() => void onLeave()}>
              Leave the team
            </Button>{" "}
            <Button type="button" variant="ghost" className="min-h-11" disabled={busy} onClick={() => setAsking(false)}>
              Stay
            </Button>
          </div>
        </div>
      ) : (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setAsking(true)}>
          Leave the team
        </Button>
      )}
    </SettingsCard>
  );
}

/** Settings, Your team: the colleagues who work on this account's cases, and the team this account is on (convex/team.ts). */
export default function TeamSection() {
  const team = useQuery(api.team.mine, {});
  const invite = useAction(api.team.invite);
  const resend = useAction(api.team.resend);
  const remove = useMutation(api.team.remove);
  // Read once per visit: whether a waiting invitation ran out only needs the day.
  const [now] = useState(() => Date.now());
  if (!team) return null;

  const rows = team.team.map((r) => ({ ...r, state: STATE[r.state], was: r }));
  const live = rows.filter((r) => r.state !== "over").length;
  return (
    <div className="space-y-8">
      {team.place ? <PlaceCard place={team.place} /> : null}{" "}
      {team.canInvite || rows.length > 0 ? (
        <SettingsCard
          title="Your team"
          description={`Invite colleagues to work on your cases with their own sign-in. They can ${COLLEAGUE_CAN}. ${COLLEAGUE_CANT}`}
        >
          {rows.length === 0 ? <BoldPicture name="practice" framed className="mb-4 w-40" /> : null}{" "}
          <InvitePeople
            rows={rows}
            line={(row) => colleagueLine(row.was, now)}
            words={WORDS}
            invite={(email) => invite({ email })}
            resend={(row) => resend({ id: row.id })}
            end={(row) => remove({ id: row.id })}
            full={
              !team.canInvite
                ? "Colleagues are for accounts that manage cases for others. Your role is under Profile."
                : live >= team.max
                  ? `Your team has ${team.max} people, the most it holds. Take someone off to invite another.`
                  : null
            }
          />
        </SettingsCard>
      ) : null}
    </div>
  );
}
