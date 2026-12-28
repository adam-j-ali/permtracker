"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckCircleIcon, XIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { easternDay } from "@/lib/time";
import { PageHeading } from "@/app/(authenticated)/components/PageHeading";

/**
 * The parts every invitation's page shares (a client's case, a firm's team). Its key rides after the `#`, so it never
 * reaches a server; the page reads it in the browser. Opening the page only reads the invitation: the Accept button
 * accepts it and Decline ends it, each one click. A signed-out visitor met sign-in first (src/proxy.ts), which brought
 * them back here with the key.
 */

/** The page's skeleton while the invitation loads: its heading, a line and the two buttons. */
export function InvitationSkeleton() {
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
export function InvitationNotice({
  title,
  children,
  href = "/dashboard",
  label = "Go to your dashboard",
}: {
  title: string;
  children: ReactNode;
  href?: string;
  label?: string;
}) {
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

/** The states no invitation can be answered in, in the words both pages use. */
export function KeyMissing() {
  return (
    <InvitationNotice title="This link is missing its key">
      Open the invitation from your email again, and use its button. The part of the link after the # sign has to come
      with it.
    </InvitationNotice>
  );
}

export function InvitationOver({ state, expiresAt }: { state: "used" | "invalid" | "expired" | "declined"; expiresAt?: number }) {
  if (state === "declined") {
    return (
      <InvitationNotice title="You declined the invitation">
        The invitation is ended, and we deleted your address from it. Nothing more will be sent about it.
      </InvitationNotice>
    );
  }
  if (state === "used") {
    return (
      <InvitationNotice title="This invitation was already used">
        Another account accepted it. If that wasn&apos;t you, ask whoever sent it to invite you again.
      </InvitationNotice>
    );
  }
  if (state === "expired") {
    return (
      <InvitationNotice title="This invitation has expired">
        Its link worked until {expiresAt ? longDate(easternDay(expiresAt)) : "its last day"}. Ask whoever sent it to invite you again.
      </InvitationNotice>
    );
  }
  return (
    <InvitationNotice title="This invitation isn't valid anymore">
      It may have been ended, or sent again with a new link. Use the newest email, or ask whoever sent it to invite you
      again.
    </InvitationNotice>
  );
}

type Answer = { ok: true } | { ok: false; message: string };

/** The last day the link works, what went wrong, and the two buttons. `accept` moves on by itself when it's done. */
export function InvitationAnswer({
  expiresAt,
  acceptLabel,
  accept,
  decline,
  onDeclined,
}: {
  expiresAt: number;
  acceptLabel: string;
  accept: () => Promise<Answer>;
  decline: () => Promise<Answer>;
  onDeclined: () => void;
}) {
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const answer = async (which: "accept" | "decline") => {
    setBusy(which);
    setError(null);
    try {
      const r = await (which === "accept" ? accept() : decline());
      if (r.ok) {
        if (which === "accept") return;
        // The key is spent: it leaves the address bar too.
        window.history.replaceState(null, "", window.location.pathname);
        onDeclined();
      } else {
        setError(r.message);
      }
    } catch {
      setError(`Couldn't ${which} it. Try again.`);
    }
    setBusy(null);
  };

  return (
    <>
      <p className="text-sm text-muted-foreground">This invitation works until {longDate(easternDay(expiresAt))}.</p>{" "}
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
          onClick={() => void answer("accept")}
        >
          <CheckCircleIcon aria-hidden="true" />
          {acceptLabel}
        </Button>{" "}
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="min-h-11"
          loading={busy === "decline"}
          disabled={busy !== null}
          onClick={() => void answer("decline")}
        >
          <XIcon aria-hidden="true" />
          Decline
        </Button>
      </div>
    </>
  );
}
