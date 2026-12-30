"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAction, useConvexAuth, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { answerUrl, type AuthorizationRequest } from "@convex/lib/connectorRequest";
import { Button } from "@/components/ui/button";
import { RETURN_PARAM } from "@/lib/auth/returnTo";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";

/** Where a request waits while the person signs in. Kept in this tab, never cut to fit a return address. */
const WAITING = "connect-app-request";
const CARD = "border-2 border-border bg-card p-5 sm:p-6";

/** Back from sign-in: the request that waited here is read again from the start, or there's nothing to connect. */
export function Resume() {
  const [nothing, setNothing] = useState(false);
  useEffect(() => {
    const query = sessionStorage.getItem(WAITING);
    sessionStorage.removeItem(WAITING);
    if (query) window.location.replace(`/connect-app${query}`);
    else setNothing(true);
  }, []);
  if (!nothing) return <p role="status">Loading…</p>;
  return (
    <div className={CARD}>
      <h1 className={APP_PAGE_TITLE}>No app is asking to connect</h1>{" "}
      <p className="mt-3 text-base leading-relaxed">Start from the app you want to connect, and it brings you back here.</p>
    </div>
  );
}

export function Consent({ request }: { request: AuthorizationRequest }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const user = useQuery(api.users.currentUser, isAuthenticated ? {} : "skip");
  const approve = useAction(api.connectorApps.approve);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading || isAuthenticated) return;
    sessionStorage.setItem(WAITING, window.location.search);
    window.location.replace(`/login?${RETURN_PARAM}=/connect-app`);
  }, [isLoading, isAuthenticated]);

  if (!isAuthenticated || user === undefined) return <p role="status">Loading…</p>;

  const { client, clientId, redirectUri, challenge, state } = request;
  const goBack = (url: string) => window.location.replace(url);

  async function allow() {
    setBusy(true);
    setMessage(null);
    try {
      const r = await approve({ clientId, redirectUri, challenge, state });
      if (r.ok) return goBack(r.redirect);
      setMessage(r.message);
    } catch {
      setMessage("Something went wrong on our side. Try again in a minute.");
    }
    setBusy(false);
  }

  return (
    <>
      <h1 className={APP_PAGE_TITLE}>Connect {client.name}</h1>{" "}
      <p className="mt-3 text-base leading-relaxed">
        {client.name} is asking to use your PERM Tracker account,{" "}
        <b data-private className="break-words">
          {user?.email}
        </b>
        . You&apos;ll go back to <b>{new URL(redirectUri).host}</b>.
      </p>{" "}
      <dl className={`${CARD} mt-5 space-y-4 text-base leading-relaxed`}>
        <div>
          <dt className="font-bold">It can read</dt>{" "}
          <dd>Public immigration records and the status of a USCIS receipt, counted against your account&apos;s limits.</dd>
        </div>
        <div>
          <dt className="font-bold">It never sees</dt>{" "}
          <dd>Your saved cases, names, notes, documents or alerts, or anything about your firm or clients.</dd>
        </div>
      </dl>{" "}
      {client.loopback ? (
        <p className="mt-4 text-base font-bold leading-relaxed">Only allow it if you just started this on your computer.</p>
      ) : null}{" "}
      <div className="mt-5 flex flex-wrap gap-3">
        <Button type="button" className="min-h-11" loading={busy} onClick={() => void allow()}>
          Allow
        </Button>{" "}
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={busy}
          onClick={() => goBack(answerUrl(redirectUri, { error: "access_denied" }, state))}
        >
          Cancel
        </Button>
      </div>{" "}
      {message ? (
        <p role="alert" className="mt-4 border-2 border-border bg-soft-bad p-3 text-base">
          {message}
        </p>
      ) : null}
      <p className="mt-5 text-sm text-muted-foreground">
        Remove it any time in{" "}
        <Link href="/settings?tab=api-keys" className="link">
          Settings
        </Link>
        .
      </p>
    </>
  );
}
