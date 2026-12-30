"use client";

/**
 * Follow an employer by email: one tick box and one field.
 *
 * The box above this form says what a follow sends (the days DOL moves the
 * employer's cases as a group). The tick box adds every case's status change,
 * for someone who manages the cases; the confirmation email says in full what
 * was picked. A link may open the form ticked or unticked with `?follow=each`
 * or `?follow=group`, read in the browser so the page stays static.
 *
 * Same posture as the other alert forms: a plain fetch to the `.convex.site`
 * twin, double opt-in, the server's own reply rendered verbatim. It sends the
 * SLUG only; the route looks the employer's name up in our records, so the
 * name in the confirmation email is never the form's.
 *
 * For an employer's open jobs the form also takes a job title and a state to
 * keep to, both optional, and its tick box is how often: once a week at most,
 * or once a day. What it sends is said here, because it follows the tick.
 *
 * A followed search of open jobs is the same fields, filled from the search on the sponsor finder, with what a posting
 * says about sponsorship; it needs a title or a place.
 */

import { useEffect, useId, useState } from "react";
import type { FollowKind } from "@convex/lib/followKinds";
import { JOB_TITLE_MAX, jobsPromise, searchPromise, searchSaysOf } from "@convex/lib/jobsFollow";
import { REMOTE } from "@convex/lib/jobMatch";
import { AlertDone, AlertNote, EmailField, TickRow } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { EVERY_CASE_LABEL, type FollowScope } from "@/lib/employerCaseMoves";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formText } from "@/lib/forms/formText";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { cn } from "@/lib/utils";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { postFollow } from "@/lib/postFollow";
import { replyKind, type ReplyKind } from "@/lib/alertReply";
import { EmployerPushAlert } from "@/components/tools/QueueEmployerPushAlerts";
import { EmployerTelegramAlert } from "@/components/tools/TelegramAlert";

const STATES = Object.entries(US_STATE_NAMES).sort((a, b) => a[1].localeCompare(b[1]));

export function EmployerFollowForm({
  slug,
  source,
  defaultScope = "group",
  kind = "employer",
  search,
}: {
  /** The page's own slug; a followed search has none. */
  slug?: string;
  source: string;
  /** Whether the form opens with "every case" ticked (`defaultFollowScope`). */
  defaultScope?: FollowScope;
  /** A law firm (convex/lib/firmFollow.ts), an employer's H-1B filings (h1bFollow.ts) or open jobs (jobsFollow.ts), a search of them and a court (courtFollow.ts) are followed one way, by email. */
  kind?: FollowKind;
  /** What the person is searching for now, which the form opens with. */
  search?: { title: string; place: string | null; says: string | null };
}) {
  const oneWay = kind !== "employer";
  const searching = kind === "search";
  const jobs = kind === "jobs" || searching;
  const { observe, onFocusCapture } = useAlertFormTelemetry("employer", source);
  const emailId = useId();
  const noteId = useId();
  const everyId = useId();
  const titleId = useId();
  const stateId = useId();
  const saysId = useId();
  const [email, setEmail] = useState("");
  const [scope, setScope] = useState<FollowScope>(defaultScope);
  const [title, setTitle] = useState(search?.title ?? "");
  const [state, setState] = useState(search?.place ?? "");
  const [says, setSays] = useState(searchSaysOf(search?.says ?? "") ?? "");
  // Read after the page has drawn, never on the server: a query string in the render would make every employer
  // page dynamic. Those links mean the PERM follow, on the same page as the others.
  useEffect(() => {
    if (oneWay) return;
    const asked = new URLSearchParams(window.location.search).get("follow");
    if (asked === "each" || asked === "group") setScope(asked);
  }, [oneWay]);
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState<ReplyKind>("sent");

  const endpoint = convexSiteUrl("/employer-alert/subscribe");
  if (!endpoint) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the
    // event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    try {
      const res = await postFollow("/employer-alert/subscribe", { email: address, slug, source, ...(jobs ? { kind, scope, title, state, ...(searching ? { says } : {}) } : oneWay ? { kind } : { scope }) });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setReply(replyKind(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok ? "done" : "error");
      trackAlertSignup("employer", res.ok ? "accepted" : "refused", { source, status: res.status, scope });
    } catch {
      trackAlertSignup("employer", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  if (status === "done") {
    return <AlertDone message={message} kind={reply} email={email} onFix={() => setStatus("idle")} />;
  }

  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={noteId} className="print:hidden">
      {oneWay ? null : (
        <TickRow id={everyId} checked={scope === "each"} onChange={(on) => setScope(on ? "each" : "group")} className="mb-1">
          {EVERY_CASE_LABEL}
        </TickRow>
      )}{" "}
      {jobs ? (
        <>
          <p className="text-base leading-relaxed">
            {searching
              ? searchPromise({ title: title.trim() || undefined, state: state || undefined, says: searchSaysOf(says) ?? undefined }, scope)
              : jobsPromise(scope)}
          </p>{" "}
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
            <div>
              <label htmlFor={titleId} className="block text-base font-semibold">
                {searching ? "Job title" : "Job title (optional)"}
              </label>{" "}
              <input
                id={titleId}
                name="title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={JOB_TITLE_MAX}
                placeholder="Engineer, nurse..."
                autoComplete="off"
                className={cn(FIELD_BOX, "mt-2 h-12 w-full placeholder:text-muted-foreground")}
              />
            </div>{" "}
            <div>
              <label htmlFor={stateId} className="block text-base font-semibold">
                {searching ? "State" : "State (optional)"}
              </label>{" "}
              <select id={stateId} name="state" value={state} onChange={(e) => setState(e.target.value)} className={cn(FIELD_BOX, "mt-2 h-12 w-full")}>
                <option value="">Any state, and remote</option>
                {searching ? <option value={REMOTE}>Remote</option> : null}
                {STATES.map(([code, name]) => (
                  <option key={code} value={code}>
                    {name}
                  </option>
                ))}
              </select>
            </div>{" "}
            {searching ? (
              <div>
                <label htmlFor={saysId} className="block text-base font-semibold">
                  Visa sponsorship
                </label>{" "}
                <select id={saysId} name="says" value={says} onChange={(e) => setSays(e.target.value)} className={cn(FIELD_BOX, "mt-2 h-12 w-full")}>
                  <option value="">Any answer</option>
                  <option value="yes">Says it sponsors</option>
                  <option value="unsaid">Doesn&apos;t say plainly</option>
                </select>
              </div>
            ) : null}
          </div>{" "}
          <TickRow id={everyId} checked={scope === "each"} onChange={(on) => setScope(on ? "each" : "group")} className="mb-1 mt-2">
            Tell me the day one opens
          </TickRow>
        </>
      ) : null}{" "}
      <label htmlFor={emailId} className="block text-base font-semibold">
        Your email address
      </label>{" "}
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="sm:flex-1" />{" "}
        <Button
          type="submit"
          variant="outline"
          size="lg"
          loading={status === "sending"}
          data-ph-capture-attribute-cta="employer-follow"
        >
          Follow
        </Button>
      </div>{" "}
      {status === "error" && message ? (
        <p id={noteId} className="mt-2 text-sm font-semibold text-data-warn-ink" role="alert">
          {message}
        </p>
      ) : (
        <AlertNote id={noteId} className="mt-2" />
      )}{" "}
      {/* The group follow with no email: the days DOL moves the employer's cases as a group, never every case. */}
      {oneWay || !slug ? null : (
        <>
          <EmployerPushAlert slug={slug} className="mt-2" />{" "}
          <EmployerTelegramAlert slug={slug} />
        </>
      )}
    </form>
  );
}
