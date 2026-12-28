"use client";

/** The page an invitation to a firm's team opens (convex/team.ts), on the parts every invitation shares. */

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";

import { api } from "@convex/_generated/api";
import { inviterAtStart } from "@convex/lib/clientCaseLinks";
import { TEAM_KEY_PREFIX } from "@convex/lib/inviteKeys";
import { COLLEAGUE_CAN, COLLEAGUE_CANT, isTeamKey } from "@convex/lib/team";
import { InvitationAnswer, InvitationNotice, InvitationOver, InvitationSkeleton, KeyMissing } from "@/components/invites/InvitationPage";
import { useInviteKey } from "@/lib/useInviteKey";
import { PageHeading } from "../../../components/PageHeading";

export function JoinTeamClient() {
  const router = useRouter();
  const key = useInviteKey(TEAM_KEY_PREFIX);
  const usable = key !== null && isTeamKey(key);
  const invitation = useQuery(api.team.invitation, usable ? { key } : "skip");
  const accept = useMutation(api.team.accept);
  const decline = useMutation(api.team.decline);
  const [declined, setDeclined] = useState(false);
  // Read once per visit: whether the invitation ran out only needs the day (accept checks it again).
  const [now] = useState(() => Date.now());

  if (key === null) return <InvitationSkeleton />;
  if (declined) return <InvitationOver state="declined" />;
  if (!usable) return <KeyMissing />;
  if (invitation === undefined) return <InvitationSkeleton />;
  if (invitation.state === "own") {
    return (
      <InvitationNotice title="This is your own team" href="/settings?tab=team" label="Open your team">
        You sent this invitation. The colleague you invited opens the link in the email to accept it.
      </InvitationNotice>
    );
  }
  if (invitation.state === "yours") {
    return (
      <InvitationNotice title="You're already on this team" href="/cases" label="Open the cases">
        The cases are in your account.
      </InvitationNotice>
    );
  }
  if (invitation.state === "used" || invitation.state === "invalid") return <InvitationOver state={invitation.state} />;
  if (now > invitation.expiresAt) return <InvitationOver state="expired" expiresAt={invitation.expiresAt} />;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeading title="Join a team" picture="folder" />{" "}
      <p className="text-base [overflow-wrap:anywhere]">
        {`${inviterAtStart(invitation.inviter)} invited you to work on their cases with your own sign-in.`}
      </p>{" "}
      <ul className="list-disc space-y-2 pl-5 text-base">
        <li>{`You can ${COLLEAGUE_CAN}.`}</li>{" "}
        <li>{COLLEAGUE_CANT}</li>{" "}
        <li>They see your email address and which cases you add or change. They never see your own cases.</li>{" "}
        <li>Either of you can end it at any time.</li>
      </ul>{" "}
      <InvitationAnswer
        expiresAt={invitation.expiresAt}
        acceptLabel="Accept and open the cases"
        accept={async () => {
          const r = await accept({ key });
          // The key leaves the address bar with the old address.
          if (r.ok) router.replace("/cases");
          return r;
        }}
        decline={() => decline({ key })}
        onDeclined={() => setDeclined(true)}
      />
    </div>
  );
}
