"use client";

/**
 * Follow a USCIS form's filing month by email (convex/monthAlerts.ts), for someone with no receipt number: a lost
 * notice, or one that hasn't come. Picking the month says at once where it stands; then one email when the sample
 * shows USCIS has reached it, and nothing more.
 *
 * A month already picked on the page (FILED_PARAM) is carried in and named in one line over the email, with the picker
 * folded under it. A month nobody picked stays open.
 *
 * The page passes the forms and, for each, the months it may be followed for (src/lib/monthFollow.ts: months the
 * sample holds that USCIS hasn't reached), so the picker never offers a month that's already answered. On a form's
 * own page there's one form and no form picker. The page renders this only while FILING_MONTH_ALERTS_OPEN is on. Same posture
 * as the other alert forms: a plain POST to the backend's route, double opt-in, the server's own reply shown as it came.
 */

import { useId, useState } from "react";

import { monthYear } from "@convex/lib/months";
import { withIoeNumbers } from "@convex/lib/receiptWords";
import { SelectInput } from "@/components/forms/SelectInput";
import { Label } from "@/components/ui/label";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { replyHeading, replyKind, type ReplyKind } from "@/lib/alertReply";
import { AlertDone, AlertSend } from "@/components/alerts/AlertParts";
import { MonthAnswer } from "@/components/alerts/MonthAnswer";
import { Choices } from "@/components/alerts/Choices";
import { FollowPushAlert } from "@/components/tools/QueueEmployerPushAlerts";
import { SearchParamsBoundary, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { FILED_PARAM } from "@/lib/filedMonths";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { postFollow } from "@/lib/postFollow";
import type { MonthFollowChoice } from "@/lib/monthFollow";

/** The form's words where the month isn't a USCIS form's (a consulate's month). */
export interface MonthFollowWords {
  intro: string;
  /** The first picker's label, and the month picker's. */
  pick: string;
  month: string;
  missing: string;
  button: string;
  /** The line naming a month carried in from the page. */
  picked: string;
}

export function MonthFollowForm(props: Parameters<typeof MonthFollow>[0]) {
  return (
    <SearchParamsBoundary>
      <MonthFollow {...props} />
    </SearchParamsBoundary>
  );
}

function MonthFollow({
  forms,
  source,
  className,
  words,
  intro,
  pageMonth = null,
}: {
  forms: readonly MonthFollowChoice[];
  source: string;
  className?: string;
  words?: MonthFollowWords;
  /** The line over the boxes, where a page has something of its own to say. */
  intro?: string;
  /** The filing month the page is marked at, carried in like one picked on it. */
  pageMonth?: string | null;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("month", source);
  const formId = useId();
  const monthId = useId();
  const emailId = useId();
  const [form, setForm] = useState(forms[0]?.form ?? "");
  const [month, setMonth] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState<ReplyKind>("sent");

  const asked = useUrlSearchParams().get(FILED_PARAM) ?? pageMonth;
  const [followed, setFollowed] = useState<string | null>(null);
  /** The reader picked a month in the page's own boxes, so the form names it and asks only for the email. */
  const [carried, setCarried] = useState(false);

  const endpoint = convexSiteUrl("/month-alert/subscribe");
  const picked = forms.find((c) => c.form === form) ?? forms[0];
  if (asked !== followed) {
    setFollowed(asked);
    // Only where one form is offered: a form the reader never chose is never folded away.
    if (forms.length === 1 && asked && picked?.months.includes(asked)) {
      setMonth(asked);
      setCarried(true);
    }
  }
  if (!endpoint || !picked) return null;
  const listed = picked.months.find((m) => m === month);
  const share = picked.decided?.[month];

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
      const res = await postFollow("/month-alert/subscribe", { email: address, form: picked!.form, month, source });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setReply(replyKind(body));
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
        <p className="font-heading text-lg font-bold">{replyHeading(reply)}</p>{" "}
        <AlertDone message={message} kind={reply} email={email} onFix={() => setStatus("idle")} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} className={cn("print:hidden", className)}>
      <p className="max-w-2xl text-base leading-relaxed">
        {keepWhole(
          intro ?? words?.intro ?? `No receipt number yet, or lost the notice? Pick the month you filed ${forms.length > 1 ? "your form" : `your ${picked.form}`}. We'll email you once, when the cases we check show USCIS has reached that month: at least half its ${withIoeNumbers("cases")} decided.`,
        )}
      </p>{" "}
      <Choices
        shutOn={carried ? "both" : null}
        picked={words?.picked ?? `Your ${picked.form}, filed in ${monthYear(month) ?? ""}`}
        change="Change the month"
      >
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {forms.length > 1 ? (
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
                options={forms.map((c) => ({ value: c.form, label: c.name }))}
                className="mt-2 h-12"
              />
            </div>
          ) : null}{" "}
          <div>
            <Label htmlFor={monthId}>{words?.month ?? "Month you filed"}</Label>{" "}
            <SelectInput
              id={monthId}
              name="month"
              // A required box inside a shut fold can't be shown to the reader, so the button's own check carries it.
              required={!carried}
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              placeholder="Select a month"
              options={picked.months.map((m) => ({ value: m, label: monthYear(m) ?? m }))}
              aria-describedby={words ? undefined : `${monthId}-why`}
              className="mt-2 h-12"
            />{" "}
            {words ? null : (
              <p id={`${monthId}-why`} className="mt-1.5 text-sm text-muted-foreground">
                A month that isn&apos;t listed has been reached already, or we haven&apos;t checked any cases from it.
              </p>
            )}
          </div>
        </div>
      </Choices>{" "}
      <MonthAnswer
        mine={month}
        at={picked.at}
        standing={picked.standing}
        more={share ? `${share} of its ${withIoeNumbers(`${picked.form}s`)} are decided so far.` : null}
        link={share && listed && picked.monthHref ? { href: picked.monthHref.replace("{month}", listed), label: `More on ${picked.form}s from ${monthYear(month)}` } : null}
      />{" "}
      <AlertSend
        id={emailId}
        email={email}
        onEmail={setEmail}
        error={status === "error" ? message : null}
        sending={status === "sending"}
        cta="month-follow"
        button={words?.button ?? "Email me when USCIS gets there"}
      />{" "}
      <FollowPushAlert topic="month" fields={{ form: picked.form, month }} className="mt-3" />
    </form>
  );
}
