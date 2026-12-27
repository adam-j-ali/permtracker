"use client";

/**
 * Follow a USCIS form's filing month by email (convex/monthAlerts.ts), for someone with no receipt number: a lost
 * notice, or one that hasn't come. One email when the sample shows USCIS has reached the month, then nothing more.
 *
 * The page passes the forms and, for each, the months it may be followed for (`followableMonths`: months the sample
 * holds that USCIS hasn't reached), so the picker never offers a month that's already answered. On a form's own page
 * there's one form and no form picker. The page renders this only while FILING_MONTH_ALERTS_OPEN is on. Same posture
 * as the other alert forms: a plain POST to the backend's route, double opt-in, the server's own reply shown as it came.
 */

import { useId, useState } from "react";

import { monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { Button } from "@/components/ui/button";
import { SelectInput } from "@/components/forms/SelectInput";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";

export interface MonthFollowChoice {
  form: string;
  /** The form as people say it ("I-765, work permit"). */
  name: string;
  /** The months it may be followed for, newest first, "YYYY-MM". */
  months: readonly string[];
}

/** The form's words where the month isn't a USCIS form's (a consulate's month). */
export interface MonthFollowWords {
  intro: string;
  /** The first picker's label, and the month picker's. */
  pick: string;
  month: string;
  missing: string;
  button: string;
}

export function MonthFollowForm({
  forms,
  source,
  className,
  words,
}: {
  forms: readonly MonthFollowChoice[];
  source: string;
  className?: string;
  words?: MonthFollowWords;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("month", source);
  const formId = useId();
  const monthId = useId();
  const emailId = useId();
  const noteId = useId();
  const choices = forms.filter((f) => f.months.length > 0);
  const [form, setForm] = useState(choices[0]?.form ?? "");
  const [month, setMonth] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/month-alert/subscribe");
  const picked = choices.find((c) => c.form === form) ?? choices[0];
  if (!endpoint || !picked) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    if (!month) {
      setMessage(words?.missing ?? "Pick the month you filed.");
      setStatus("error");
      return;
    }
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, form: picked!.form, month, source }),
      });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setQueued(isQueued(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok && body?.ok ? "done" : "error");
      trackAlertSignup("month", res.ok && body?.ok ? "accepted" : "refused", { source, status: res.status, form: picked!.form });
    } catch {
      trackAlertSignup("month", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return (
      <div className={className}>
        <p className="font-heading text-lg font-bold">{replyHeading(queued)}</p>{" "}
        <AlertDone message={message} queued={queued} email={email} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={noteId} className={cn("print:hidden", className)}>
      <p className="max-w-2xl text-base leading-relaxed">
        {keepWhole(
          words?.intro ?? `No receipt number yet, or lost the notice? Pick the month you filed ${choices.length > 1 ? "your form" : `your ${picked.form}`}. We'll email you once, when our sample shows USCIS has reached that month: at least half its ${withIoeNumbers("cases")} decided.`,
        )}
      </p>{" "}
      <div className={cn("mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0", choices.length > 1 ? "sm:grid-cols-3" : "sm:grid-cols-2")}>
        {choices.length > 1 ? (
          <div>
            <Label htmlFor={formId}>{words?.pick ?? "Form"}</Label>{" "}
            <SelectInput
              id={formId}
              name="form"
              value={picked.form}
              onChange={(e) => {
                setForm(e.target.value);
                setMonth("");
              }}
              options={choices.map((c) => ({ value: c.form, label: c.name }))}
              className="mt-2 h-12"
            />
          </div>
        ) : null}{" "}
        <div>
          <Label htmlFor={monthId}>{words?.month ?? "Month you filed"}</Label>{" "}
          <SelectInput
            id={monthId}
            name="month"
            required
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            placeholder="Select a month"
            options={picked.months.map((m) => ({ value: m, label: monthYear(m) ?? m }))}
            aria-describedby={words ? undefined : `${monthId}-why`}
            className="mt-2 h-12"
          />{" "}
          {words ? null : (
            <p id={`${monthId}-why`} className="mt-1.5 text-sm text-muted-foreground">
              A month that isn&apos;t listed has been reached already, or our sample has no cases from it.
            </p>
          )}
        </div>{" "}
        <div>
          <Label htmlFor={emailId}>Your email address</Label>{" "}
          <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>
      </div>{" "}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="month-follow">
          {words?.button ?? "Email me when USCIS gets there"}
        </Button>{" "}
        {status === "error" && message ? (
          <p id={noteId} className="text-sm font-semibold text-data-warn-ink" role="alert">
            {message}
          </p>
        ) : (
          <AlertNote id={noteId} />
        )}
      </div>
    </form>
  );
}
