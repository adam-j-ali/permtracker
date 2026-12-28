"use client";

/** The page an invitation to a shared case opens (convex/clientCaseLinks.ts), on the parts every invitation shares. */

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useRouter } from "next/navigation";

import { api } from "@convex/_generated/api";
import { SHARED_DATES_SAID, inviterAtStart, isClientLinkKey, sharedCasePath, whatInviterSees } from "@convex/lib/clientCaseLinks";
import { CLIENT_LINK_KEY_PREFIX } from "@convex/lib/inviteKeys";
import { InvitationAnswer, InvitationNotice, InvitationOver, InvitationSkeleton, KeyMissing } from "@/components/invites/InvitationPage";
import { keepWhole } from "@/components/ui/keep-whole";
import { useInviteKey } from "@/lib/useInviteKey";
import { PageHeading } from "../../../components/PageHeading";

export function AcceptInvitationClient() {
  const router = useRouter();
  const key = useInviteKey(CLIENT_LINK_KEY_PREFIX);
  const usable = key !== null && isClientLinkKey(key);
  const invitation = useQuery(api.clientCaseLinks.invitation, usable ? { key } : "skip");
  const accept = useMutation(api.clientCaseLinks.accept);
  const decline = useMutation(api.clientCaseLinks.decline);
  const [declined, setDeclined] = useState(false);
  // Read once per visit: whether the invitation ran out only needs the day (accept checks it again).
  const [now] = useState(() => Date.now());

  if (key === null) return <InvitationSkeleton />;
  if (declined) return <InvitationOver state="declined" />;
  if (!usable) return <KeyMissing />;
  if (invitation === undefined) return <InvitationSkeleton />;
  if (invitation.state === "own") {
    return (
      <InvitationNotice title="This is your own case" href={`/cases/${invitation.caseId}`} label="Open the case">
        You sent this invitation, so the case is already in your account. The person you invited opens the link in the
        email to accept it.
      </InvitationNotice>
    );
  }
  if (invitation.state === "yours") {
    return (
      <InvitationNotice title="You already accepted this invitation" href={sharedCasePath(invitation.linkId)} label="Open the case">
        The case is in your account, read-only.
      </InvitationNotice>
    );
  }
  if (invitation.state === "used" || invitation.state === "invalid") return <InvitationOver state={invitation.state} />;
  if (now > invitation.expiresAt) return <InvitationOver state="expired" expiresAt={invitation.expiresAt} />;

  const who = invitation.inviter;
  const Who = inviterAtStart(who);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeading title="A case shared with you" picture="folder" />{" "}
      <p className="text-base [overflow-wrap:anywhere]">{keepWhole(`${Who} invited you to see this case in your PERM Tracker account:`)}</p>{" "}
      <p className="font-heading text-2xl font-bold [overflow-wrap:anywhere]">{keepWhole(invitation.caseLine)}</p>{" "}
      <ul className="list-disc space-y-2 pl-5 text-base">
        <li>You&apos;ll see its steps, its dates and where it stands. You can&apos;t change anything.</li>{" "}
        <li>You can turn on email alerts for it.</li>{" "}
        {invitation.showsDates ? (
          <>
            <li>{SHARED_DATES_SAID}</li>{" "}
          </>
        ) : null}
        <li className="[overflow-wrap:anywhere]">{whatInviterSees(Who, invitation.mayShowAccount, invitation.maySuggest)}</li>{" "}
        <li className="[overflow-wrap:anywhere]">
          {`You or ${who} can end the link at any time, and ending it removes the case from your account.`}
        </li>
      </ul>{" "}
      <InvitationAnswer
        expiresAt={invitation.expiresAt}
        acceptLabel="Accept and see the case"
        accept={async () => {
          const r = await accept({ key });
          // The case's own page, and the key leaves the address bar with the old address.
          if (r.ok) router.replace(sharedCasePath(r.linkId));
          return r;
        }}
        decline={() => decline({ key })}
        onDeclined={() => setDeclined(true)}
      />
    </div>
  );
}
