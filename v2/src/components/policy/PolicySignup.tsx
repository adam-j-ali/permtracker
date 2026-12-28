"use client";

/**
 * The sign-up every policy follow shares (convex/policyAlerts.ts): what's followed, an address, one confirmation. A
 * plain POST to the backend's route, double opt-in, the server's own reply shown as it came. Each form gives its title,
 * what's picked and any field of its own.
 */
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { FollowPushAlert } from "@/components/tools/QueueEmployerPushAlerts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { convexSiteUrl } from "@/lib/convexSite";
import { formText } from "@/lib/forms/formText";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { CARD_TITLE } from "@/lib/pageTitle";
import { cn } from "@/lib/utils";

export function PolicySignup({
  title,
  groups,
  source,
  cta,
  beside,
  className,
  children,
}: {
  title: string;
  /** What this sign-up asks for (convex/lib/policyGroups.ts). */
  groups: readonly string[];
  source: string;
  cta: string;
  /** A field on the address's own row, before it. */
  beside?: ReactNode;
  className?: string;
  /** What comes between the title and the address. */
  children: ReactNode;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("policy", source);
  const emailId = useId();
  const noteId = useId();
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/policy-alert/subscribe");
  if (!endpoint) return null;

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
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
        body: JSON.stringify({ email: address, groups, source }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setQueued(isQueued(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok && body?.ok ? "done" : "error");
      trackAlertSignup("policy", res.ok && body?.ok ? "accepted" : "refused", { source, status: res.status });
    } catch {
      trackAlertSignup("policy", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  const box = cn("border-2 border-foreground bg-card p-5 shadow-hard sm:p-6 print:hidden", className);
  if (status === "done") {
    return (
      <div className={box}>
        <h2 className={CARD_TITLE}>{replyHeading(queued)}</h2>{" "}
        <AlertDone message={message} queued={queued} email={email} onFix={() => setStatus("idle")} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={noteId} className={box}>
      <h2 className={CARD_TITLE}>{title}</h2> {children}{" "}
      <div
        className={cn(
          "mt-4 grid grid-cols-1 gap-3 sm:items-end [&>*]:min-w-0",
          beside ? "sm:grid-cols-[14rem_minmax(0,1fr)_auto]" : "sm:grid-cols-[minmax(0,1fr)_auto]",
        )}
      >
        {beside}{" "}
        <div>
          <Label htmlFor={emailId}>Your email address</Label>{" "}
          <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>{" "}
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta={cta}>
          Email me
        </Button>
      </div>{" "}
      {status === "error" && message ? (
        <p id={noteId} className="mt-3 text-sm font-semibold text-data-warn-ink" role="alert">
          {message}
        </p>
      ) : (
        <AlertNote id={noteId} className="mt-3" />
      )}{" "}
      <FollowPushAlert topic="policy" fields={{ groups: groups.join(",") }} className="mt-3" />
    </form>
  );
}
