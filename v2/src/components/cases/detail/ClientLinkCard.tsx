"use client";

import { useId, useState, type FormEvent } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { UserPlusIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { CLIENT_LINK_OPEN, INVITE_DAYS, LIVE_LINKS_PER_CASE } from "@convex/lib/clientCaseLinks";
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
import { Label } from "@/components/ui/label";
import { easternDay } from "@/lib/time";
import { toast } from "@/lib/toast";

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

/** Where one link stands, in a sentence. `now` decides whether a waiting invitation ran out. */
export function linkLine(row: ClientLinkRow, now: number): string {
  const who = row.email ?? "your client";
  if (row.status === "accepted") {
    return `${row.email ?? "Your client"} accepted on ${day(row.acceptedAt)}. The case is in their account, read-only.`;
  }
  if (row.status === "ended") {
    if (row.endedHow === "declined") return `Your client declined the invitation on ${day(row.endedAt)}.`;
    if (row.endedHow === "left") return `Your client ended the link on ${day(row.endedAt)}, and the case left their account.`;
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
 */
export function ClientLinkCard({ caseId }: { caseId: Id<"cases"> }) {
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
  const who = confirming?.email ?? "your client";

  return (
    <section className="detail-card" aria-labelledby={`${id}-h`}>
      <div className="detail-card-head">
        <h2 id={`${id}-h`} className="flex items-center gap-1.5">
          <UserPlusIcon className="h-3.5 w-3.5" aria-hidden="true" />
          Share with your client
        </h2>
      </div>
      <div className="detail-card-body space-y-4">
        <p className="text-base text-muted-foreground">
          Invite your client by email to see this case in their own PERM Tracker account. They can read it and turn on
          its alerts, but they can&apos;t change anything. You&apos;ll see only that they accepted, and when.
        </p>{" "}

        {rows && rows.length > 0 ? (
          <ul className="space-y-3" aria-label="Who this case is shared with">
            {rows.map((row) => (
              <li key={row.linkId} className="space-y-2 border-t-2 border-border pt-3">
                {/* The line names the client's address: the privacy mask blurs it. */}
                <p className="text-base [overflow-wrap:anywhere]" data-private={row.email ? true : undefined}>
                  {linkLine(row, now)}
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

        {rows === undefined ? null : live >= LIVE_LINKS_PER_CASE ? (
          <p className="text-base text-muted-foreground">
            This case is shared with {LIVE_LINKS_PER_CASE} people, the most a case holds. End a link to invite someone
            else.
          </p>
        ) : (
          <form onSubmit={(e) => void send(e)} noValidate className="space-y-3">
            <div className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
              <Label htmlFor={`${id}-email`} className="text-base font-bold">
                Your client&apos;s email address
              </Label>{" "}
              <Input
                id={`${id}-email`}
                type="email"
                inputMode="email"
                autoComplete="off"
                spellCheck={false}
                maxLength={254}
                data-private
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${id}-error` : `${id}-help`}
                className="min-h-11"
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
            <Button type="submit" className="min-h-11" disabled={sending} aria-busy={sending}>
              <UserPlusIcon aria-hidden="true" className="h-4 w-4" /> Send invitation
            </Button>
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
