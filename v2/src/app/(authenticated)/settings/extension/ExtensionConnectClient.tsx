"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useAction, useMutation, useQuery } from "convex/react";
import { CheckCircleIcon, PuzzlePieceIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { EXTENSION_ID_RE, redirectFor } from "@convex/lib/extensionIds";
import { ExtensionCollage } from "@/components/greenCard/PageCollages";
import { Button, buttonVariants } from "@/components/ui/button";
import { CHROME_STORE_URL } from "@/lib/extensionStore";
import { cn } from "@/lib/utils";

import { PageHeading } from "../../components/PageHeading";
import { CARD_TITLE } from "@/lib/pageTitle";

/** What a connected browser can and can't do, said before the yes. */
const CAN = [
  "See your saved cases: each one's stage, DOL's status, next deadline, USCIS receipts and visa bulletin line.",
  "See the alerts we email you, and stop any of them.",
  "Watch a case or a receipt you look up, by email to this account's address, and turn a saved case's watch on or off.",
];
const CANNOT = "The extension can't edit or delete a case, read your notes or documents, or see your password.";

/**
 * With `?connect=<extension id>`: the yes for one browser. Without it: how many browsers are signed in, and a way to
 * sign them all out.
 */
export function ExtensionConnectClient() {
  const params = useSearchParams();
  const asked = params.get("connect") ?? "";
  const extensionId = EXTENSION_ID_RE.test(asked) ? asked : null;
  const connect = useAction(api.extensionLink.connect);
  const disconnectAll = useMutation(api.extensionLink.disconnectAll);
  const mine = useQuery(api.extensionLink.mine, {});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function onConnect() {
    if (!extensionId) return;
    setBusy(true);
    setMessage(null);
    try {
      const r = await connect({ extensionId });
      if (!r.ok) {
        setMessage(r.message);
        setBusy(false);
        return;
      }
      // Chrome hands this address back to the extension that asked and closes the window; the token rides in the
      // fragment, which no server ever receives.
      window.location.replace(`${r.redirect}#token=${encodeURIComponent(r.token)}`);
    } catch {
      setMessage("Something went wrong on our side. Try again in a minute.");
      setBusy(false);
    }
  }

  function onCancel() {
    if (extensionId) window.location.replace(`${redirectFor(extensionId)}#error=cancelled`);
  }

  async function onSignOutAll() {
    setBusy(true);
    try {
      const n = await disconnectAll({});
      setMessage(n === 1 ? "Signed out 1 browser." : `Signed out ${n} browsers.`);
    } catch {
      setMessage("Something went wrong on our side. Try again in a minute.");
    }
    setBusy(false);
  }

  if (extensionId) {
    return (
      <div className="mx-auto max-w-2xl">
        <PageHeading
          title="Connect the Chrome extension"
          lede="The PERM Tracker extension in this browser is asking to sign in to your account."
        />{" "}
        <section aria-labelledby="ext-can" className="mt-6 border-2 border-border bg-card p-5 sm:p-6">
          <h2 id="ext-can" className={CARD_TITLE}>
            Once connected, the extension can
          </h2>{" "}
          <ul className="mt-3 space-y-2 text-base leading-relaxed">
            {CAN.map((line) => (
              <li key={line} className="flex gap-2">
                <CheckCircleIcon aria-hidden="true" weight="bold" className="mt-1 size-5 shrink-0 text-primary-text" />{" "}
                <span>{line}</span>
              </li>
            ))}
          </ul>{" "}
          <p className="mt-4 text-base leading-relaxed text-muted-foreground">{CANNOT}</p>{" "}
          <p className="mt-2 text-base leading-relaxed text-muted-foreground">
            The extension stays signed in for 180 days, or until you sign out here or in the extension.
          </p>
        </section>{" "}
        <div className="mt-6 flex flex-wrap gap-3">
          <Button type="button" onClick={() => void onConnect()} disabled={busy} className="min-h-11">
            {busy ? "Connecting…" : "Connect this browser"}
          </Button>{" "}
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy} className="min-h-11">
            Cancel
          </Button>
        </div>{" "}
        {message ? (
          <p role="alert" className="mt-4 border-2 border-border bg-soft-bad p-3 text-base">
            {message}
          </p>
        ) : null}
      </div>
    );
  }

  const browsers = mine?.browsers ?? 0;
  return (
    <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-8 lg:grid-cols-2 [&>*]:min-w-0">
      <div>
        <PageHeading
          title="Chrome extension"
          picture="plug"
          meta={mine === undefined ? "Checking…" : browsers === 1 ? "Signed in on 1 browser" : `Signed in on ${browsers} browsers`}
          lede="Look up a case, a receipt, an employer or the visa bulletin from your toolbar, and see your saved cases there once you sign in."
        />{" "}
        <div className="mt-6 flex flex-wrap items-center gap-3">
          {CHROME_STORE_URL && browsers === 0 ? (
            <a href={CHROME_STORE_URL} target="_blank" rel="noopener" className={cn(buttonVariants(), "min-h-11")}>
              Add to Chrome
            </a>
          ) : null}{" "}
          <Link href="/extension" className={cn(buttonVariants({ variant: CHROME_STORE_URL && browsers === 0 ? "outline" : "default" }), "min-h-11")}>
            <PuzzlePieceIcon aria-hidden="true" weight="bold" className="size-5" /> About the extension
          </Link>{" "}
          {browsers > 0 ? (
            <Button type="button" variant="outline" onClick={() => void onSignOutAll()} disabled={busy} className="min-h-11">
              Sign out every browser
            </Button>
          ) : null}
        </div>{" "}
        {message ? (
          <p role="status" className="mt-4 text-base">
            {message}
          </p>
        ) : null}
      </div>{" "}
      <ExtensionCollage />
    </div>
  );
}
