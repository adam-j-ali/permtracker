"use client";

import { useId, useState, type FormEvent } from "react";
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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { useOwnCaseSharingOpen } from "@/hooks/useOwnCaseSharingOpen";
import { easternDay } from "@/lib/time";
import { toast } from "@/lib/toast";
import { SavedFactAsk } from "./SavedFactAsk";
import { EMAIL_MAX } from "@convex/lib/emailShape";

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

const day = (ms: number | null) => (ms ? longDate(easternDay(ms)) : null);

/** The card's words: a case manager sharing a client's case, or a person sharing their own (`own`). */
const WORDS = {
  client: {
    heading: "Share with your client",
    intro:
      "Invite your client by email to see this case in their own PERM Tracker account. They can read it and turn on its alerts, but they can't change anything. You'll see that they accepted, and when.",
    label: "Your client's email address",
    someone: "your client",
  },
  own: {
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
  const rows = useQuery(api.clientCaseLinks.forCase, { caseId });
  const invite = useAction(api.clientCaseLinks.invite);
  const resend = useAction(api.clientCaseLinks.resend);
  const end = useMutation(api.clientCaseLinks.end);
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<Id<"clientCaseLinks"> | null>(null);
  const [confirming, setConfirming] = useState<ClientLinkRow | null>(null);
  // The case manager's form opens on its button: open on every case's overview, it was an empty box and a second
  // lime button under the reminders' own. A person sharing their own case sees it open, as before.
  const [inviting, setInviting] = useState(own);
  // Read once per visit: whether a waiting invitation ran out only needs the day.
  const [now] = useState(() => Date.now());

  if (!CLIENT_LINK_OPEN) return null;

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("Type their email address first.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const r = await invite({ caseId, email });
      if (!r.ok) {
        setError(r.message);
      } else {
        setEmail("");
        if (!own) setInviting(false);
        if (r.sent) toast.success("Invitation sent. The case shows in their account once they accept.");
        else toast.error("We saved the invitation but couldn't send the email. Use Send again.");
      }
    } catch {
      setError("Couldn't send the invitation. Try again.");
    } finally {
      setSending(false);
    }
  };

  const sendAgain = async (row: ClientLinkRow) => {
    setBusy(row.linkId);
    try {
      const r = await resend({ linkId: row.linkId });
      if (!r.ok) toast.error(r.message);
      else if (r.sent) toast.success("Sent again with a new link. The first link no longer works.");
      else toast.error("We couldn't send it. Try again later.");
    } catch {
      toast.error("Couldn't send it again. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: ClientLinkRow) => {
    setBusy(row.linkId);
    try {
      await end({ linkId: row.linkId });
      setConfirming(null);
      toast.success(row.status === "ended" ? "Removed." : "Ended. The case left their account.");
    } catch {
      toast.error("Couldn't end it. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const live = (rows ?? []).filter((r) => r.status !== "ended").length;
  const who = confirming?.email ?? words.someone;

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

        {rows && rows.length > 0 ? (
          <ul className="space-y-3" aria-label="Who this case is shared with">
            {rows.map((row) => (
              <li key={row.linkId} className="space-y-2 border-t-2 border-border pt-3">
                {/* The line names the client's address: the privacy mask blurs it. */}
                <p className="text-base [overflow-wrap:anywhere]" data-private={row.email ? true : undefined}>
                  {linkLine(row, now, words.someone)}
                </p>{" "}
                <div className="flex flex-wrap gap-2">
                  {row.status === "invited" && row.canResend ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      loading={busy === row.linkId}
                      disabled={busy !== null}
                      onClick={() => void sendAgain(row)}
                    >
                      Send again
                    </Button>
                  ) : null}{" "}
                  {row.status === "ended" ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      loading={busy === row.linkId}
                      disabled={busy !== null}
                      onClick={() => void remove(row)}
                    >
                      Remove
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      className="min-h-11"
                      disabled={busy !== null}
                      onClick={() => setConfirming(row)}
                    >
                      {row.status === "accepted" ? "End the link" : "Cancel the invitation"}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : null}{" "}

        {live > 0 ? <SavedFactAsk uses={own ? ["sharedVisa"] : ["firmName", "sharedVisa"]} /> : null}{" "}

        {rows === undefined ? null : live >= LIVE_LINKS_PER_CASE ? (
          <p className="text-base text-muted-foreground">
            This case is shared with {LIVE_LINKS_PER_CASE} people, the most a case holds. End a link to invite someone
            else.
          </p>
        ) : !inviting ? (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => setInviting(true)}>
            <UserPlusIcon aria-hidden="true" className="h-4 w-4" /> {rows.length > 0 ? "Invite someone else" : "Invite your client"}
          </Button>
        ) : (
          <form method="post" onSubmit={(e) => void send(e)} noValidate className="space-y-3">
            <div className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
              <Label htmlFor={`${id}-email`} className="text-base font-bold">
                {words.label}
              </Label>{" "}
              <Input
                id={`${id}-email`}
                type="email"
                inputMode="email"
                autoComplete="off"
                spellCheck={false}
                maxLength={EMAIL_MAX}
                data-private
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : `${id}-help`}
                className="min-h-11"
                // Opened by the reader's own press of the invite button: the box they came for takes the focus.
                autoFocus={!own}
              />
            </div>{" "}
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-sm font-bold text-destructive">
                {error}
              </p>
            ) : (
              <p id={`${id}-help`} className="text-sm text-muted-foreground">
                They accept from a PERM Tracker account on this address, and can make one when they open it. The link
                works for {INVITE_DAYS} days.
              </p>
            )}{" "}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" className="min-h-11" disabled={sending} aria-busy={sending}>
                <UserPlusIcon aria-hidden="true" className="h-4 w-4" /> Send invitation
              </Button>
              {own ? null : (
                <>
                  {" "}
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11"
                    disabled={sending}
                    onClick={() => {
                      setInviting(false);
                      setError(null);
                    }}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          </form>
        )}
      </div>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => (open || busy ? null : setConfirming(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              {confirming?.status === "accepted" ? "End the link with " : "Cancel the invitation to "}
              <span data-private={confirming?.email ? true : undefined}>{who}</span>?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming?.status === "accepted"
                ? "The case leaves their account at once, and any alert they turned on for it stops. You can invite them again later."
                : "Its link stops working at once. You can invite them again later."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                if (confirming) void remove(confirming);
              }}
              disabled={busy !== null}
              aria-busy={busy !== null}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {confirming?.status === "accepted" ? "End the link" : "Cancel the invitation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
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
