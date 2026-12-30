"use client";

import { useEffect, useState } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { WarningIcon, CaretDownIcon } from "@phosphor-icons/react";

import { LEGACY_KEY, STOP_PATHS, browserAlertPlace, keyFor, startBrowserAlert, stopBrowserAlert } from "@/lib/browserAlerts";
import { convexSiteUrl } from "@/lib/convexSite";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

/**
 * A browser notification with no account and no email: a DOL case's status (CasePushAlert), a new visa
 * bulletin for one line (BulletinPushAlert), or a USCIS receipt's status or a receipt block's news
 * (ReceiptPushAlert, BlockPushAlert). The subscription object the browser hands back is the only thing
 * stored; it identifies a browser, not a person, and it can be revoked here or in the browser's own settings
 * at any time. One component, so the kinds can't drift.
 *
 * Rendered only where it can work: the push API exists, and the VAPID public key was built in. iOS needs the
 * site installed to the home screen first, and the message says so rather than failing quietly.
 */

type State =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "on"; message: string }
  | { kind: "off"; message: string }
  | { kind: "refused"; message: string };

export interface BrowserPushAlertProps {
  /** The Convex routes, e.g. "/case-alert/push" and "/case-alert/push/stop". */
  subscribePath: `/${string}`;
  stopPath: `/${string}`;
  /** What the subscribe POST carries beside the subscription. */
  fields: Record<string, string>;
  /** The folded line, and the explanation it opens to. */
  summary: string;
  explanation: string;
  /** Said once it's on, when the server gives no message. */
  onMessage: string;
  className?: string;
}

export function BrowserPushAlert({ subscribePath, stopPath, fields, summary, explanation, onMessage, className }: BrowserPushAlertProps) {
  // An iPhone or iPad whose site isn't on the home screen says how instead of hiding (browserAlertPlace).
  const [place, setPlace] = useState<ReturnType<typeof browserAlertPlace> | undefined>(undefined);
  const [stored, setStored] = useState<string | null>(null);
  const [storedLegacy, setStoredLegacy] = useState(false);
  const [state, setState] = useState<State>({ kind: "idle" });

  useEffect(() => {
    setPlace(browserAlertPlace());
    try {
      const own = window.localStorage.getItem(keyFor(stopPath));
      setStored(own ?? window.localStorage.getItem(LEGACY_KEY));
      setStoredLegacy(own === null);
    } catch {
      setStored(null);
    }
  }, [stopPath]);

  if (!convexSiteUrl(subscribePath) || place === null) return null;

  async function turnOn() {
    if (state.kind === "working") return;
    setState({ kind: "working" });
    const said = await startBrowserAlert({ subscribePath, stopPath, fields });
    if (!said.ok) {
      setState({ kind: "refused", message: said.message });
      return;
    }
    setStored(said.endpoint);
    setStoredLegacy(false);
    setState({ kind: "on", message: said.message ?? onMessage });
  }

  async function turnOff() {
    if (state.kind === "working" || !stored) return;
    setState({ kind: "working" });
    const said = await stopBrowserAlert({ stopPath, endpoint: stored });
    if (!said.ok) {
      setState({ kind: "refused", message: said.message });
      return;
    }
    try {
      window.localStorage.removeItem(keyFor(stopPath));
      // An endpoint from before the split may watch the other kind too: it moves to the other kinds' keys.
      if (storedLegacy) {
        const shared = window.localStorage.getItem(LEGACY_KEY);
        if (shared) {
          for (const other of STOP_PATHS) {
            if (other !== stopPath && window.localStorage.getItem(keyFor(other)) === null) {
              window.localStorage.setItem(keyFor(other), shared);
            }
          }
        }
        window.localStorage.removeItem(LEGACY_KEY);
      }
    } catch {
      // Nothing to do: the server side is what matters.
    }
    setStored(null);
    setState({ kind: "off", message: said.message });
  }

  // Folded under the email box: one line until asked for, then the
  // explanation and the button open in place.
  return (
    <details className={cn("group print:hidden", className)}>
      <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
        <CaretDownIcon className="size-3.5 shrink-0 fold-caret" weight="bold" aria-hidden="true" />{" "}
        {summary}
      </summary>{" "}
      <div className="pb-1 pl-5">
        <p className="max-w-2xl text-sm leading-relaxed text-soft">{explanation}</p>{" "}
        {place === "home-screen" ? (
          <p className="mt-2 max-w-2xl text-sm leading-relaxed">
            On an iPhone or iPad, add PERM Tracker to your home screen first: tap Share, then Add to Home Screen.
            Open it from there, come back to this page and turn notifications on.{" "}
            <IntentLink href="/app#iphone" className="link font-semibold">
              Each step, with pictures
            </IntentLink>
          </p>
        ) : null}{" "}
        {state.kind === "on" || state.kind === "off" ? (
          <p role="status" className="mt-3 text-sm leading-relaxed text-soft">
            {state.message}
          </p>
        ) : (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="button" variant="outline" onClick={turnOn} loading={state.kind === "working"}>
              Notify this browser
            </Button>{" "}
            {stored ? (
              <Button type="button" variant="link" onClick={turnOff} disabled={state.kind === "working"}>
                Stop notifying this browser
              </Button>
            ) : null}{" "}
            {state.kind === "refused" ? (
              <p role="alert" className="flex items-start gap-2 text-sm">
                <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0 text-data-warn-ink" aria-hidden="true" />{" "}
                {state.message}
              </p>
            ) : null}
          </div>
        )}
      </div>
    </details>
  );
}
