"use client";

/**
 * The page an invitation to a shared case opens (convex/clientCaseLinks.ts). Its key rides after the `#`, so it never
 * reaches a server; the page reads it in the browser. Opening the page only reads the invitation: the Accept button
 * accepts it and Decline ends it, each one click. A signed-out visitor met sign-in first (src/proxy.ts), which brought
 * them back here with the key.
 */

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRightIcon, CheckCircleIcon, XIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { SHARED_DATES_SAID, inviterAtStart, isClientLinkKey, sharedCasePath, whatInviterSees } from "@convex/lib/clientCaseLinks";
import { longDate } from "@convex/lib/months";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { keepWhole } from "@/components/ui/keep-whole";
import { easternDay } from "@/lib/time";
import { takeClientLinkKey } from "@/lib/clientLinkKeyCarry";
import { PageHeading } from "../../../components/PageHeading";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

/** The key after the `#`, or "" when there is none. Null on the server, which never sees it. */
function useKeyFromAddress(): string | null {
  // Back from sign-in: the key the sign-in page kept for this tab goes back after the `#` before the first read
  // (src/lib/clientLinkKeyCarry.ts).
  useState(() => {
    if (typeof window !== "undefined" && !window.location.hash) {
      const kept = takeClientLinkKey();
      if (kept) window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}#${kept}`);
    }
    return null;
  });
  return useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => null,
  );
}

/** The page's skeleton while the invitation loads: its heading, a line and the two buttons. */
export function AcceptInvitationSkeleton() {
  return (
    <div className="mx-auto max-w-2xl space-y-6" aria-busy={true}>
      <Skeleton variant="line" className="h-10 w-72 max-w-full" />
      <Skeleton variant="line" className="h-5 w-full" />
      <Skeleton variant="block" className="h-32" />
      <div className="flex gap-3">
        <Skeleton variant="block" className="h-11 w-48" />
        <Skeleton variant="block" className="h-11 w-28" />
      </div>
    </div>
  );
}

/** A plain answer in place of the invitation: what happened, and where to go. */
function Notice({ title, children, href, label }: { title: string; children: ReactNode; href: string; label: string }) {
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeading title={title} picture="folder" />{" "}
      <p className="text-base">{children}</p>{" "}
      <Link href={href} className={buttonVariants({ variant: "outline", className: "min-h-11" })}>
        {label}
        <ArrowRightIcon aria-hidden="true" />
      </Link>
    </div>
  );
}

export function AcceptInvitationClient() {
  const router = useRouter();
  const key = useKeyFromAddress();
  const usable = key !== null && isClientLinkKey(key);
  const invitation = useQuery(api.clientCaseLinks.invitation, usable ? { key } : "skip");
  const accept = useMutation(api.clientCaseLinks.accept);
  const decline = useMutation(api.clientCaseLinks.decline);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [declined, setDeclined] = useState(false);
  // Read once per visit: whether the invitation ran out only needs the day (accept checks it again).
  const [now] = useState(() => Date.now());

  if (key === null) return <AcceptInvitationSkeleton />;

  if (declined) {
    return (
      <Notice title="You declined the invitation" href="/dashboard" label="Go to your dashboard">
        The invitation is ended, and we deleted your address from it. Nothing more will be sent about it.
      </Notice>
    );
  }

  if (!usable) {
    return (
      <Notice title="This link is missing its key" href="/dashboard" label="Go to your dashboard">
        Open the invitation from your email again, and use its button. The part of the link after the # sign has to
        come with it.
      </Notice>
    );
  }

  if (invitation === undefined) return <AcceptInvitationSkeleton />;

  if (invitation.state === "own") {
    return (
      <Notice title="This is your own case" href={`/cases/${invitation.caseId}`} label="Open the case">
        You sent this invitation, so the case is already in your account. The person you invited opens the link in the
        email to accept it.
      </Notice>
    );
  }
  if (invitation.state === "yours") {
    return (
      <Notice title="You already accepted this invitation" href={sharedCasePath(invitation.linkId)} label="Open the case">
        The case is in your account, read-only.
      </Notice>
    );
  }
  if (invitation.state === "used") {
    return (
      <Notice title="This invitation was already used" href="/dashboard" label="Go to your dashboard">
        Another account accepted it. If that wasn&apos;t you, ask whoever sent it to invite you again.
      </Notice>
    );
  }
  if (invitation.state === "invalid") {
    return (
      <Notice title="This invitation isn't valid anymore" href="/dashboard" label="Go to your dashboard">
        It may have been ended, or sent again with a new link. Use the newest email, or ask whoever sent it to invite
        you again.
      </Notice>
    );
  }
  if (now > invitation.expiresAt) {
    return (
      <Notice title="This invitation has expired" href="/dashboard" label="Go to your dashboard">
        Its link worked until {longDate(easternDay(invitation.expiresAt))}. Ask whoever sent it to invite you again.
      </Notice>
    );
  }

  const who = invitation.inviter;
  const Who = inviterAtStart(who);

  const onAccept = async () => {
    setBusy("accept");
    setError(null);
    try {
      const r = await accept({ key });
      if (r.ok) {
        // The case's own page, and the key leaves the address bar with the old address.
        router.replace(sharedCasePath(r.linkId));
        return;
      }
      setError(r.message);
    } catch {
      setError("Couldn't accept it. Try again.");
    }
    setBusy(null);
  };

  const onDecline = async () => {
    setBusy("decline");
    setError(null);
    try {
      const r = await decline({ key });
      if (r.ok) {
        // The key is spent: it leaves the address bar too.
        window.history.replaceState(null, "", window.location.pathname);
        setDeclined(true);
      } else {
        setError(r.message);
      }
    } catch {
      setError("Couldn't decline it. Try again.");
    }
    setBusy(null);
  };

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
      <p className="text-sm text-muted-foreground">
        This invitation works until {longDate(easternDay(invitation.expiresAt))}.
      </p>{" "}
      {error ? (
        <p role="alert" className="text-sm font-bold text-destructive">
          {error}
        </p>
      ) : null}{" "}
      <div className="flex flex-wrap gap-3">
        <Button
          type="button"
          size="lg"
          className="min-h-11"
          loading={busy === "accept"}
          disabled={busy !== null}
          onClick={() => void onAccept()}
        >
          <CheckCircleIcon aria-hidden="true" />
          Accept and see the case
        </Button>{" "}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="min-h-11"
          loading={busy === "decline"}
          disabled={busy !== null}
          onClick={() => void onDecline()}
        >
          <XIcon aria-hidden="true" />
          Decline
        </Button>
      </div>
    </div>
  );
}
