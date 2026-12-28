"use client";

/**
 * Queue-reached alert signup.
 *
 * Every PERM applicant arrives at this page with the same question, "has DOL
 * got to my month yet", and DOL's own page cannot answer it because it
 * publishes only today's frontier and keeps no history. So the month is asked
 * first and answered at once (MonthAnswer), and the email that tells you when
 * it's reached is offered under the answer.
 *
 * A month the page already knows (its own page's, a looked-up case's, one picked in the page's calculator) is named in
 * one line over the email, with the boxes folded under it; a month nobody picked stays open.
 *
 * Pages render `QueueAlert`, which reads where each queue is and passes it in.
 * The role is optional because it is the only segmentation that would change
 * what gets built next.
 */

import { useId, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";

import { MONTH_NAMES, monthYear } from "@convex/lib/months";
import type { DolQueue } from "@convex/lib/mailKinds";
import { SelectInput } from "@/components/forms/SelectInput";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { AlertDone, AlertSend, OptInBox } from "@/components/alerts/AlertParts";
import { MonthAnswer } from "@/components/alerts/MonthAnswer";
import { Choices } from "@/components/alerts/Choices";
import { usePickedFilingMonth } from "@/components/queue/PickedFilingMonth";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { QueuePushAlert } from "@/components/tools/QueueEmployerPushAlerts";
import { QueueTelegramAlert } from "@/components/tools/TelegramAlert";
import { CARD_TITLE } from "@/lib/pageTitle";
import type { QueueMonths } from "@/lib/queueMonths";

/** The prevailing wage queues a request can wait in, as a reader names theirs. */
const WAGE_QUEUES: readonly { value: DolQueue; label: string }[] = [
  { value: "pwd-oews", label: "PERM job, OEWS (the standard survey)" },
  { value: "pwd-nonoews", label: "PERM job, employer-provided survey" },
  { value: "h1b-oews", label: "H-1B, H-1B1 or E-3 job, OEWS" },
  { value: "h1b-nonoews", label: "H-1B, H-1B1 or E-3 job, employer-provided survey" },
  { value: "h2b-oews", label: "H-2B job" },
  { value: "cw1-oews", label: "CW-1 job" },
];

/**
 * Filing months a live PERM case could plausibly carry: `newest` back to 2020.
 *
 * `newest` is passed in rather than read from `new Date()` here. The parent
 * page sets `revalidate = 21600`, so its HTML is served from cache for six hours;
 * a component that computed "this month" itself would, for up to an hour after
 * a month boundary, render a client list one option longer than the cached
 * server list and hydrate with a mismatched <select>.
 */
function filingMonthOptions(
  newest: string,
  frontier?: string,
): { value: string; label: string }[] {
  const m = /^(\d{4})-(\d{2})$/.exec(newest);
  const newestYear = m ? Number(m[1]) : 2020;
  const newestMonth = m ? Number(m[2]) - 1 : 11;

  // "YYYY-MM" sorts lexicographically, so a string compare is the month
  // compare. Absent a frontier (no readable snapshot) nothing is annotated,
  // which keeps this form working on a day DOL's page cannot be parsed.
  const reached = (value: string) => frontier !== undefined && value <= frontier;

  const options: { value: string; label: string }[] = [];
  for (let year = newestYear; year >= 2020; year--) {
    const startMonth = year === newestYear ? newestMonth : 11;
    for (let mo = startMonth; mo >= 0; mo--) {
      const value = `${year}-${String(mo + 1).padStart(2, "0")}`;
      options.push({
        value,
        label: reached(value)
          ? `${MONTH_NAMES[mo]} ${year} (already reached)`
          : `${MONTH_NAMES[mo]} ${year}`,
      });
    }
  }
  return options;
}

export interface QueueAlertFormProps {
  source: string;
  /** Newest selectable filing month, "YYYY-MM". Supplied by the server render. */
  newestMonth: string;
  /**
   * Where each DOL queue is, by name. A month at or before its queue's is labelled as reached in the list, since an
   * alert on one fires the moment it's confirmed. A queue DOL prints no month for is absent, and the form still works.
   */
  at: QueueMonths;
  /** The filing month to start on, "YYYY-MM": a month's own page passes itself. */
  defaultMonth?: string;
  /** Which DOL queue the alert watches: PERM's analyst review unless a wage page says otherwise. */
  queue?: DolQueue;
  /**
   * Render the wage queue selector. Only the wage request pages want it: DOL
   * works PERM's requests and H-1B's apart, and each survey apart, and a
   * subscriber knows which their request used.
   */
  allowPwdChoice?: boolean;
  /**
   * Inside a section that already names the alert: no card and no heading of
   * its own. Standing alone (the default), it's a card with its heading.
   */
  bare?: boolean;
}

/** The page that says more about a month: its own cases when DOL hasn't reached it, the reader's own case when it has. */
function monthLink(queue: DolQueue, month: string, at: string, newestMonth: string): { href: string; label: string } | null {
  if (month <= at) return { href: "/perm-case-status", label: queue === "perm" ? "Look up your own case" : "Look up your own request" };
  // The newest month's page exists only once DOL has numbered a case in it.
  if (month >= newestMonth) return null;
  const label = `See where ${monthYear(month)} stands`;
  if (queue === "perm") return { href: `/perm-queue/${month}`, label };
  return queue.startsWith("pwd-") ? { href: `/pwd-cases/${month}`, label } : null;
}

export function QueueAlertForm({ source, newestMonth, at, queue = "perm", allowPwdChoice = false, defaultMonth, bare = false }: QueueAlertFormProps) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("queue", source);
  const emailId = useId();
  const monthId = useId();
  const roleId = useId();
  const newsId = useId();
  const queueId = useId();

  const [email, setEmail] = useState("");
  const inPage = usePickedFilingMonth();
  const [filingMonth, setFilingMonth] = useState("");
  /** The month the page already knew, which the line over the email names; "" while the reader has to pick one. */
  const [carried, setCarried] = useState("");
  const [role, setRole] = useState("");
  const [news, setNews] = useState(false);
  const [selectedQueue, setSelectedQueue] = useState(queue);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const now = at[selectedQueue];
  const options = filingMonthOptions(newestMonth, now?.month);
  const known = inPage ?? defaultMonth ?? "";
  if (known !== carried && options.some((o) => o.value === known)) {
    setCarried(known);
    setFilingMonth(known);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the
    // event React listens for (formText).
    const address = formText(event.currentTarget, "email", email).trim();
    setEmail(address);

    setStatus("sending");
    setMessage("");

    try {
      const endpoint = convexSiteUrl("/queue-alert/subscribe");
      if (!endpoint) throw new Error("Convex URL isn’t configured");

      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: address,
          filingMonth,
          role: role || undefined,
          source,
          queue: selectedQueue,
          news: news || undefined,
        }),
      });
      const result = (await response.json()) as { ok: boolean; message: string; queued?: boolean };
      setQueued(isQueued(result));
      setStatus(result.ok ? "done" : "error");
      setMessage(result.message);
      trackAlertSignup("queue", result.ok ? "accepted" : "refused", { source, queue: selectedQueue });
    } catch {
      trackAlertSignup("queue", "error", { source });
      setStatus("error");
      setMessage("Something went wrong on our side. Try again in a moment.");
    }
  }

  const frame = bare ? "" : "object p-5 sm:p-6";
  const what =
    selectedQueue === "perm"
      ? "One email when DOL's analyst-review queue reaches the month your case was filed, and nothing after it."
      : "One email when the prevailing wage queue you pick reaches the month your request was filed, and nothing after it.";

  if (status === "done") {
    return (
      <div className={frame}>
        <p className="font-heading text-lg font-bold">{replyHeading(queued)}</p>{" "}
        <AlertDone message={message} queued={queued} email={email} onFix={() => setStatus("idle")} className="mt-2" />
      </div>
    );
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} className={cn(frame, "print:hidden")}>
      {bare ? null : (
        <h2 className={CARD_TITLE}>Email me when DOL reaches my month</h2>
      )}{" "}
      {/* The queue is named from the prop: on the prevailing wage pages
          "analyst review" is the wrong queue, the PERM stage. */}
      <p className={cn("max-w-2xl text-base leading-relaxed text-soft", !bare && "mt-2")}>{what}</p>{" "}

      <Choices
        shutOn={carried ? "both" : null}
        picked={[
          `Filed ${options.find((o) => o.value === filingMonth)?.label ?? ""}`,
          ...(allowPwdChoice ? [WAGE_QUEUES.find((q) => q.value === selectedQueue)?.label ?? ""] : []),
        ].join(", ")}
        change={allowPwdChoice ? "Change the month or queue" : "Change the month"}
      >
        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
          {allowPwdChoice ? (
            <div>
              <Label htmlFor={queueId}>Which prevailing wage queue</Label>{" "}
              <SelectInput
                id={queueId}
                value={selectedQueue}
                onChange={(e) => setSelectedQueue(e.target.value as DolQueue)}
                options={[...WAGE_QUEUES]}
                className="mt-2 h-12"
              />
            </div>
          ) : null}{" "}
          <div>
            <Label htmlFor={monthId}>Month your {selectedQueue === "perm" ? "case" : "request"} was filed</Label>{" "}
            <SelectInput
              id={monthId}
              required
              value={filingMonth}
              onChange={(e) => setFilingMonth(e.target.value)}
              placeholder="Select a month"
              options={options}
              className="mt-2 h-12"
            />
          </div>
        </div>
      </Choices>{" "}
      {/* A page that starts the form on its own month has answered for it already. */}
      <MonthAnswer
        mine={filingMonth === carried ? "" : filingMonth}
        at={now?.month ?? null}
        standing={now?.standing ?? null}
        link={now ? monthLink(selectedQueue, filingMonth, now.month, newestMonth) : null}
      />{" "}

      <AlertSend
        id={emailId}
        email={email}
        onEmail={setEmail}
        error={status === "error" ? message : null}
        sending={status === "sending"}
        cta="queue-alert"
        button="Email me when it happens"
      />{" "}

      {/* The role is the only segmentation that would change what gets built
          next, so it's asked, but folded: it decides nothing about the email. */}
      <details className="group mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-semibold text-soft hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <CaretDownIcon className="size-3.5 shrink-0 fold-caret" weight="bold" aria-hidden="true" />{" "}
          More options
        </summary>{" "}
        <div className="space-y-4 pb-1 pl-5">
          <div className="sm:max-w-sm">
            <Label htmlFor={roleId}>
              You&apos;re <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>{" "}
            <SelectInput
              id={roleId}
              value={role}
              onChange={(e) => setRole(e.target.value)}
              options={[
                { value: "", label: "Prefer not to say" },
                { value: "attorney", label: "Attorney or paralegal" },
                { value: "applicant", label: "The person the case is for" },
                { value: "employer", label: "The sponsoring employer" },
              ]}
              className="mt-2"
            />
          </div>{" "}
          <OptInBox id={newsId} kind="news" checked={news} onChange={setNews} />{" "}
          <p className="text-sm text-muted-foreground">
            One address watches one filing month per queue. A new month replaces the old one.
          </p>
        </div>
      </details>{" "}
      {/* The same one alert with no email: a browser notification or a Telegram message for the month picked above. */}
      <QueuePushAlert queue={selectedQueue} filingMonth={filingMonth} />{" "}
      <QueueTelegramAlert queue={selectedQueue} filingMonth={filingMonth} />
    </form>
  );
}
