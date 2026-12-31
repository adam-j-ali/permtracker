"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { UserIcon, UserPlusIcon } from "@phosphor-icons/react";

import { EMAIL_MAX } from "@convex/lib/emailShape";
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
import { ToneBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/toast";

/** Where an invitation stands, in a word on its colour. */
const STATE_CHIP = {
  waiting: { label: "Waiting", tone: "warn" },
  in: { label: "Joined", tone: "good" },
  over: { label: "Ended", tone: "flat" },
} as const;

/** One person invited by email, as the account that invited them sees it: a client (ClientLinkCard) or a colleague (TeamSection). */
export interface Invited {
  id: string;
  /** Waiting for an answer, in, or over. */
  state: "waiting" | "in" | "over";
  email: string | null;
  canResend: boolean;
}

/** What an invitation or a second send answers (convex/clientCaseLinks.ts and convex/team.ts). */
export type InviteAnswer = { ok: true; sent: boolean } | { ok: false; message: string };

export interface InviteWords {
  /** Names the list for a screen reader. */
  list: string;
  /** The address box. */
  label: string;
  /** Under the box: how they accept, and how long the link works. */
  help: string;
  /** Who a row is about once its address is erased. */
  someone: string;
  /** The button that opens the form: with nobody invited yet, and after. */
  first: string;
  another: string;
  /** The toast after an invitation goes. */
  sent: string;
  /** Ending someone who's in: the button, the question before the name, what follows, and the toast. */
  end: string;
  endAsk: string;
  endMeans: string;
  ended: string;
}

/**
 * Inviting people by email, one place for every feature that does: who's invited and where each stands, a second send,
 * ending one after a question, and the form. The caller gives the words, a line for each row and the three calls.
 */
export function InvitePeople<T extends Invited>({
  rows,
  line,
  words,
  invite,
  resend,
  end,
  full,
  startOpen = false,
  beforeForm,
}: {
  rows: readonly T[] | undefined;
  line: (row: T) => string;
  words: InviteWords;
  invite: (email: string) => Promise<InviteAnswer>;
  resend: (row: T) => Promise<InviteAnswer>;
  end: (row: T) => Promise<unknown>;
  /** Said in place of the form once no more fit. */
  full: string | null;
  /** Whether the form is there without a press of its button. */
  startOpen?: boolean;
  beforeForm?: ReactNode;
}) {
  const id = useId();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<T | null>(null);
  const [inviting, setInviting] = useState(startOpen);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      setError("Type their email address first.");
      return;
    }
    setSending(true);
    setError(null);
    try {
      const r = await invite(email);
      if (!r.ok) {
        setError(r.message);
      } else {
        setEmail("");
        setInviting(startOpen);
        if (r.sent) toast.success(words.sent);
        else toast.error("We saved the invitation but couldn't send the email. Use Send again.");
      }
    } catch {
      setError("Couldn't send the invitation. Try again.");
    } finally {
      setSending(false);
    }
  };

  const sendAgain = async (row: T) => {
    setBusy(row.id);
    try {
      const r = await resend(row);
      if (!r.ok) toast.error(r.message);
      else if (r.sent) toast.success("Sent again with a new link. The first link no longer works.");
      else toast.error("We couldn't send it. Try again later.");
    } catch {
      toast.error("Couldn't send it again. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const remove = async (row: T) => {
    setBusy(row.id);
    try {
      await end(row);
      setConfirming(null);
      toast.success(row.state === "in" ? words.ended : "Removed.");
    } catch {
      toast.error("Couldn't end it. Try again.");
    } finally {
      setBusy(null);
    }
  };

  const who = confirming?.email ?? words.someone;
  const ending = confirming?.state === "in";

  return (
    <>
      {rows && rows.length > 0 ? (
        <ul className="space-y-3" aria-label={words.list}>
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center gap-3 border-t-2 border-border pt-3">
              <span aria-hidden="true" data-private={row.email ? true : undefined} className="flex size-11 shrink-0 items-center justify-center border-2 border-foreground bg-tint font-heading text-lg font-bold">
                {row.email ? row.email.charAt(0).toUpperCase() : <UserIcon className="size-5" />}
              </span>{" "}
              <div className="min-w-48 flex-1 basis-0 space-y-1">
                <ToneBadge tone={STATE_CHIP[row.state].tone}>{STATE_CHIP[row.state].label}</ToneBadge>{" "}
                {/* The line names the person's address: the privacy mask blurs it. */}
                <p className="text-base [overflow-wrap:anywhere]" data-private={row.email ? true : undefined}>
                  {line(row)}
                </p>
              </div>{" "}
              <div className="flex flex-wrap gap-2">
                {row.state === "waiting" && row.canResend ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    loading={busy === row.id}
                    disabled={busy !== null}
                    onClick={() => void sendAgain(row)}
                  >
                    Send again
                  </Button>
                ) : null}{" "}
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  loading={row.state === "over" && busy === row.id}
                  disabled={busy !== null}
                  onClick={() => (row.state === "over" ? void remove(row) : setConfirming(row))}
                >
                  {row.state === "over" ? "Remove" : row.state === "in" ? words.end : "Cancel the invitation"}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}{" "}

      {beforeForm}{" "}

      {rows === undefined ? null : full ? (
        <p className="text-base text-muted-foreground">{full}</p>
      ) : !inviting ? (
        <Button type="button" variant="outline" className="min-h-11" onClick={() => setInviting(true)}>
          <UserPlusIcon aria-hidden="true" className="h-4 w-4" /> {rows.length > 0 ? words.another : words.first}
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
              autoFocus={!startOpen}
            />
          </div>{" "}
          {error ? (
            <p id={`${id}-error`} role="alert" className="text-sm font-bold text-destructive">
              {error}
            </p>
          ) : (
            <p id={`${id}-help`} className="text-sm text-muted-foreground">
              {words.help}
            </p>
          )}{" "}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={sending} aria-busy={sending}>
              <UserPlusIcon aria-hidden="true" className="h-4 w-4" /> Send invitation
            </Button>
            {startOpen ? null : (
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

      <AlertDialog open={confirming !== null} onOpenChange={(open) => (open || busy ? null : setConfirming(null))}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="[overflow-wrap:anywhere]">
              {ending ? words.endAsk : "Cancel the invitation to"}{" "}
              <span data-private={confirming?.email ? true : undefined}>{who}</span>?
            </AlertDialogTitle>
            <AlertDialogDescription>
              {ending ? words.endMeans : "Its link stops working at once. You can invite them again later."}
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
              {ending ? words.end : "Cancel the invitation"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
