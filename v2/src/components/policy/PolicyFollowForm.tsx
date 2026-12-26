"use client";

/**
 * Follow policy changes by email (convex/policyAlerts.ts), at the top of /policy-changes: pick the kinds, type an
 * address. An email when one is recorded, at most one a day, until it's stopped. The other alert forms' posture: a
 * plain POST to the backend's route, double opt-in, the server's own reply shown as it came.
 */

import { Fragment, useId, useState } from "react";

import { DEFAULT_GROUPS, POLICY_GROUPS, type PolicyGroup } from "@convex/lib/policyGroups";
import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { convexSiteUrl } from "@/lib/convexSite";
import { formText } from "@/lib/forms/formText";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { cn } from "@/lib/utils";
import { CARD_TITLE } from "@/lib/pageTitle";

const SOURCE = "policy-changes";

export function PolicyFollowForm({ className }: { className?: string }) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("policy", SOURCE);
  const emailId = useId();
  const noteId = useId();
  const [email, setEmail] = useState("");
  const [groups, setGroups] = useState<readonly PolicyGroup[]>(DEFAULT_GROUPS);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/policy-alert/subscribe");
  if (!endpoint) return null;

  const toggle = (key: PolicyGroup) => setGroups((g) => (g.includes(key) ? g.filter((k) => k !== key) : [...g, key]));

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    if (groups.length === 0) {
      setStatus("error");
      setMessage("Pick at least one kind of change.");
      return;
    }
    // The box itself, not only React's copy: an autofilled address can skip the event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, groups, source: SOURCE }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setQueued(isQueued(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok && body?.ok ? "done" : "error");
      trackAlertSignup("policy", res.ok && body?.ok ? "accepted" : "refused", { source: SOURCE, status: res.status });
    } catch {
      trackAlertSignup("policy", "error", { source: SOURCE });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  const box = cn("border-2 border-foreground bg-card p-5 shadow-hard sm:p-6 print:hidden", className);
  if (status === "done") {
    return (
      <div className={box}>
        <h2 className={CARD_TITLE}>{replyHeading(queued)}</h2>{" "}
        <AlertDone message={message} queued={queued} email={email} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} noValidate={false} aria-describedby={noteId} className={box}>
      <h2 className={CARD_TITLE}>Email me when a policy changes</h2>{" "}
      <fieldset className="mt-3">
        <legend className="text-base">Pick what to hear about. At most one email a day.</legend>{" "}
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
          {POLICY_GROUPS.map((g) => {
            const on = groups.includes(g.key);
            return (
              <Fragment key={g.key}>
                <label
                  className={cn(
                    "flex min-h-11 cursor-pointer items-center gap-3 border-2 px-3 py-2 text-base font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                    on ? "border-foreground bg-primary text-black" : "border-input bg-card hover:bg-tint",
                  )}
                >
                  <input type="checkbox" name="groups" value={g.key} checked={on} onChange={() => toggle(g.key)} className="size-5 shrink-0 accent-black" />
                  {g.label}
                </label>{" "}
              </Fragment>
            );
          })}
        </div>
      </fieldset>{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
        <div>
          <Label htmlFor={emailId}>Your email address</Label>{" "}
          <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>{" "}
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="policy-follow">
          Email me
        </Button>
      </div>{" "}
      {status === "error" && message ? (
        <p id={noteId} className="mt-3 text-sm font-semibold text-data-warn-ink" role="alert">
          {message}
        </p>
      ) : (
        <AlertNote id={noteId} className="mt-3" />
      )}
    </form>
  );
}
