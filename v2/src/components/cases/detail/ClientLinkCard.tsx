"use client";

import { useId, useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { UserPlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import {
  CLIENT_LINK_OPEN,
  INVITE_DAYS,
  LIVE_LINKS_PER_CASE,
  SHARED_VIEW_NEVER,
  sharedViewPartsFor,
  ownShareRefusal,
} from "@convex/lib/clientCaseLinks";
import { longDate } from "@convex/lib/months";
import { InvitePeople } from "@/components/invites/InvitePeople";
import { keepWhole } from "@/components/ui/keep-whole";
import { useOwnCaseSharingOpen } from "@/hooks/useOwnCaseSharingOpen";
import { easternDay } from "@/lib/time";
import { SavedFactAsk } from "./SavedFactAsk";

/** One link as the case's own account sees it (convex/clientCaseLinks.ts, forCase): never the client's account. */
export interface ClientLinkRow {
  linkId: Id<"clientCaseLinks">;
  status: "invited" | "accepted" | "ended";
  email: string | null;
  invitedAt: number;
  lastSentAt: number;
  expiresAt: number;
  canResend: boolean;
  inviteFailed: boolean;
  acceptedAt: number | null;
  endedAt: number | null;
  endedHow: "declined" | "left" | "expired" | null;
}

const STATE = { invited: "waiting", accepted: "in", ended: "over" } as const;

const day = (ms: number | null) => (ms ? longDate(easternDay(ms)) : null);

/** The words both share, for the list and its form (InvitePeople). */
const LINK_WORDS = {
  list: "Who this case is shared with",
  help: `They accept from a PERM Tracker account on this address, and can make one when they open it. The link works for ${INVITE_DAYS} days.`,
  another: "Invite someone else",
  sent: "Invitation sent. The case shows in their account once they accept.",
  end: "End the link",
  endAsk: "End the link with",
  endMeans: "The case leaves their account at once, and any alert they turned on for it stops. You can invite them again later.",
  ended: "Ended. The case left their account.",
} as const;

/** The card's words: a case manager sharing a client's case, or a person sharing their own (`own`). */
const WORDS = {
  client: {
    ...LINK_WORDS,
    first: "Invite your client",
    heading: "Share with your client",
    intro:
      "Invite your client by email to see this case in their own PERM Tracker account. They can read it and turn on its alerts, but they can't change anything. You'll see that they accepted, and when.",
    label: "Your client's email address",
    someone: "your client",
  },
  own: {
    ...LINK_WORDS,
    first: "Invite someone",
    heading: "Share your case",
    intro:
      "Invite someone you choose by email, such as your attorney or a family member. They'll see your case read-only in their own account. They can turn on its alerts but can't change anything. You'll see only that they accepted, and when.",
    label: "Their email address",
    someone: "the person you invited",
  },
} as const;

/**
 * Where one link stands, in a sentence. `now` decides whether a waiting invitation ran out; `someone` names the person
 * invited once their address is erased.
 */
export function linkLine(row: ClientLinkRow, now: number, someone: string = WORDS.client.someone): string {
  const Someone = someone.charAt(0).toUpperCase() + someone.slice(1);
  const who = row.email ?? someone;
  if (row.status === "accepted") {
    return `${row.email ?? Someone} accepted on ${day(row.acceptedAt)}. The case is in their account, read-only.`;
  }
  if (row.status === "ended") {
    if (row.endedHow === "declined") return `${Someone} declined the invitation on ${day(row.endedAt)}.`;
    if (row.endedHow === "left") return `${Someone} ended the link on ${day(row.endedAt)}, and the case left their account.`;
    return `The invitation ran out on ${day(row.endedAt)} without an answer.`;
  }
  if (row.inviteFailed) return `We couldn't send the invitation to ${who}.`;
  if (now > row.expiresAt) return `The invitation to ${who} ran out on ${day(row.expiresAt)}.`;
  return `Invited ${who} on ${day(row.lastSentAt)}. The link works until ${day(row.expiresAt)}.`;
}

/**
 * "Share with your client" on a case's Overview: the case's own account invites a client by email to see this case in
 * the client's own account, read-only (convex/clientCaseLinks.ts). The card lists each link with where it stands, and
 * sends an invitation once more, cancels it, or ends a link after a confirm. It shows the address the account typed
 * and that and when the client accepted, and nothing of the client's account.
 *
 * `own` is "Share your case" on a person's own case page (MyCaseDetails, behind OWN_CASE_SHARING_OPEN): the same
 * invitation to someone they choose, and before it, what that person will see and never see (SHARED_VIEW_PARTS, which
 * names every field the shared view carries).
 */
export function ClientLinkCard({ caseId, own = false, caseData }: { caseId: Id<"cases">; own?: boolean; caseData?: Record<string, unknown> }) {
  const words = own ? WORDS.own : WORDS.client;
  const id = useId();
  const links = useQuery(api.clientCaseLinks.forCase, { caseId });
  const invite = useAction(api.clientCaseLinks.invite);
  const resend = useAction(api.clientCaseLinks.resend);
  const end = useMutation(api.clientCaseLinks.end);
  // Read once per visit: whether a waiting invitation ran out only needs the day.
  const [now] = useState(() => Date.now());

  if (!CLIENT_LINK_OPEN) return null;

  const rows = links?.map((link) => ({ ...link, id: link.linkId, state: STATE[link.status] }));
  const live = (rows ?? []).filter((r) => r.state !== "over").length;

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <UserPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {words.heading}
        </h2>
      </div>
      <div className="detail-card-body space-y-4">
        <p className="text-base text-muted-foreground">{words.intro}</p>{" "}
        {own ? (
          <div className="space-y-2">
            <h3 id={`${id}-sees`} className="text-base font-bold">
              What they&apos;ll see
            </h3>{" "}
            <ul aria-labelledby={`${id}-sees`} className="list-disc space-y-1 pl-5 text-base">
              {sharedViewPartsFor(caseData).map((part) => (
                <li key={part.says}>{keepWhole(part.says)}</li>
              ))}
            </ul>{" "}
            <p className="text-base text-muted-foreground">{keepWhole(SHARED_VIEW_NEVER)}</p>
          </div>
        ) : null}{" "}
        <InvitePeople
          rows={rows}
          line={(row) => linkLine(row, now, words.someone)}
          words={words}
          invite={(email) => invite({ caseId, email })}
          resend={({ linkId }) => resend({ linkId })}
          end={({ linkId }) => end({ linkId })}
          // The case manager's form opens on its button: open on every case's overview, it was an empty box and a second
          // lime button under the reminders' own. A person sharing their own case sees it open.
          startOpen={own}
          full={
            live >= LIVE_LINKS_PER_CASE
              ? `This case is shared with ${LIVE_LINKS_PER_CASE} people, the most for one case. End a link to invite someone else.`
              : null
          }
          beforeForm={live > 0 ? <SavedFactAsk uses={own ? ["sharedVisa"] : ["firmName", "sharedVisa"]} /> : null}
        />
      </div>
    </section>
  );
}

/**
 * "Share your case": a person's own case, shared read-only with someone they choose (ClientLinkCard's own variant: the
 * case manager's invitation and every check it makes). Offered only while OWN_CASE_SHARING_OPEN is on, and only for a
 * case they may share (ownShareRefusal: never a family member's road, nor a kind kept for their own use).
 */
export function ShareYourCaseCard({ caseId, caseData }: { caseId: Id<"cases">; caseData: Record<string, unknown> }) {
  const open = useOwnCaseSharingOpen();
  if (!open || caseData.isSample === true || ownShareRefusal(caseData) !== null) return null;
  return <ClientLinkCard caseId={caseId} own caseData={caseData} />;
}
