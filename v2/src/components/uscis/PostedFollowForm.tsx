"use client";

/**
 * Follow USCIS's posted processing time by email (convex/postedAlerts.ts): a form's, on its own page beside the posted
 * times, or a field office's family-based I-485 or N-400 time, on the office's page. A service center's page and the
 * National Benefits Center's list many forms, so there the reader picks which one (`choices`): the follow is the
 * form's own, everywhere USCIS times it, and the box says so. An email when USCIS posts
 * a figure that differs from the one before, until the follow is stopped. Same posture as the other alert forms: a
 * plain POST to the backend's route, double opt-in, the server's own reply shown as it came.
 */

import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { FollowPushAlert } from "@/components/tools/QueueEmployerPushAlerts";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { FIELD_BOX } from "@/lib/fieldBox";

export function PostedFollowForm({
  form: only,
  choices,
  office,
  source,
  className,
}: {
  /** The form as USCIS posts it, "I-485". With `choices`, the one picked to begin with. */
  form: string;
  /** The forms the reader may pick from, on a page that lists several (`followChoices`). */
  choices?: readonly string[];
  /** A field office's code and name, on its page: the follow is that office's own time for the form (OFFICE_ROWS). */
  office?: { code: string; name: string };
  source: string;
  className?: string;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("posted", source);
  const emailId = useId();
  const noteId = useId();
  const pickId = useId();
  const [form, setForm] = useState(only);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/posted-alert/subscribe");
  if (!endpoint) return null;

  const title = office
    ? `Email me when USCIS posts a new ${form} time for ${office.name}`
    : `Email me when USCIS posts a new time for the ${form}`;
  const what = office ? `the ${form === "I-485" ? "family-based I-485" : form} time for ${office.name}` : `the ${form} time`;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, form, ...(office ? { office: office.code } : {}), source }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setQueued(isQueued(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok && body?.ok ? "done" : "error");
      trackAlertSignup("posted", res.ok && body?.ok ? "accepted" : "refused", { source, status: res.status, form, office: office?.code });
    } catch {
      trackAlertSignup("posted", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div className={className}>
        <p className="font-heading text-lg font-bold">{replyHeading(queued)}</p>{" "}
        <AlertDone message={message} queued={queued} email={email} onFix={() => setStatus("idle")} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={noteId} className={cn("print:hidden", className)}>
      <p className="font-heading text-lg font-bold">{keepWhole(title)}</p>{" "}
      <p className="mt-2 max-w-2xl text-base leading-relaxed">
        {keepWhole(
          `USCIS posts its processing times about once a month. We'll email you when ${what} changes${choices ? " at any place USCIS times it" : ""}, until you stop.`,
        )}
      </p>{" "}
      {choices && choices.length > 1 ? (
        <div className="mt-4 max-w-xs">
          <Label htmlFor={pickId}>Which form?</Label>{" "}
          <select
            id={pickId}
            value={form}
            onChange={(e) => setForm(e.target.value)}
            className={`mt-2 w-full ${FIELD_BOX}`}
          >
            {choices.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>
      ) : null}{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
        <div>
          <Label htmlFor={emailId}>Your email address</Label>{" "}
          <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>{" "}
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="posted-follow">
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
      <FollowPushAlert topic="posted" fields={{ form, office: office?.code ?? "" }} className="mt-3" />
    </form>
  );
}
