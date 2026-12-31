"use client";

/**
 * Follow one consulate's visa interview wait by email (convex/postedAlerts.ts, the rules in
 * convex/lib/visaWaitFollows.ts): a country, a consulate and one of State's columns, picked and never typed. One email
 * when State's newest table prints a different figure, until the follow is stopped. The same posture as the other
 * alert forms: a plain POST, double opt-in, the server's own reply shown as it came. A row of the full table picks
 * its consulate here (`pickWaitFollow`); a country's own page passes that country alone.
 */

import { useEffect, useId, useRef, useState } from "react";

import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { replyHeading, replyKind, type ReplyKind } from "@/lib/alertReply";
import { convexSiteUrl } from "@/lib/convexSite";
import { postFollow } from "@/lib/postFollow";
import { FIELD_BOX } from "@/lib/fieldBox";
import { formText } from "@/lib/forms/formText";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { WAIT_COLUMNS, WORK_WAIT } from "@/lib/visaWaitColumns";

export interface WaitCountry {
  country: string;
  posts: ReadonlyArray<{ slug: string; name: string }>;
}

const PICK_EVENT = "visa-wait-follow";

/** Picks a consulate in the form and brings it into view; the full table's rows call it. */
export function pickWaitFollow(slug: string): void {
  window.dispatchEvent(new CustomEvent<string>(PICK_EVENT, { detail: slug }));
}

export function VisaWaitFollow({ countries, source, className }: { countries: readonly WaitCountry[]; source: string; className?: string }) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("posted", source);
  const ids = { country: useId(), post: useId(), column: useId(), email: useId(), note: useId() };
  const box = useRef<HTMLDivElement>(null);
  // One country's own page names it already, and its one consulate when it has one.
  const only = countries.length === 1 ? countries[0]! : null;
  const [country, setCountry] = useState(only?.country ?? "");
  const [post, setPost] = useState(only?.posts.length === 1 ? only.posts[0]!.slug : "");
  const [column, setColumn] = useState<string>(WORK_WAIT);
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [reply, setReply] = useState<ReplyKind>("sent");

  useEffect(() => {
    const onPick = (e: Event) => {
      const slug = (e as CustomEvent<string>).detail;
      const found = countries.find((c) => c.posts.some((p) => p.slug === slug));
      if (!found) return;
      setCountry(found.country);
      setPost(slug);
      setStatus((s) => (s === "done" ? "idle" : s));
      // The form can sit in a closed part of the page.
      box.current?.closest("details")?.setAttribute("open", "");
      box.current?.scrollIntoView({ block: "start" });
      box.current?.querySelector<HTMLInputElement>('input[type="email"]')?.focus({ preventScroll: true });
    };
    window.addEventListener(PICK_EVENT, onPick);
    return () => window.removeEventListener(PICK_EVENT, onPick);
  }, [countries]);

  const endpoint = convexSiteUrl("/posted-alert/subscribe");
  if (!endpoint) return null;
  const posts = countries.find((c) => c.country === country)?.posts ?? [];

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The box itself, not only React's copy: an autofilled address can skip the event React listens for (formText).
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    setMessage("");
    try {
      const res = await postFollow("/posted-alert/subscribe", { email: address, column, post, source });
      const body = (await res.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      setReply(replyKind(body));
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok && body?.ok ? "done" : "error");
      trackAlertSignup("posted", res.ok && body?.ok ? "accepted" : "refused", { source, status: res.status, form: column });
    } catch {
      trackAlertSignup("posted", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  // The visa's names are long, so it takes a row of its own.
  const select = (id: string, label: string, value: string, onChange: (v: string) => void, options: React.ReactNode, wrap?: string) => (
    <div className={wrap}>
      <Label htmlFor={id}>{label}</Label>{" "}
      <select id={id} required value={value} onChange={(e) => onChange(e.target.value)} className={`mt-2 w-full ${FIELD_BOX}`}>
        {options}
      </select>
    </div>
  );

  return (
    <div id="follow" ref={box} className={`scroll-mt-24 ${className ?? ""}`}>
      {status === "done" ? (
        <>
          <p className="font-heading text-lg font-bold">{replyHeading(reply)}</p>{" "}
          <AlertDone message={message} kind={reply} email={email} onFix={() => setStatus("idle")} className="mt-2" />
        </>
      ) : (
        <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={ids.note} className="print:hidden">
          <p className="font-heading text-lg font-bold">Email me when a consulate&apos;s wait changes</p>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed">
            The State Department updates its Global Visa Wait Times table about once a month. We&apos;ll email you when it prints a
            different figure for the consulate and visa you pick, until you stop.
          </p>{" "}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            {only ? null : select(
              ids.country,
              "Country",
              country,
              (v) => {
                setCountry(v);
                setPost("");
              },
              <>
                <option value="">Pick a country</option>
                {countries.map((c) => (
                  <option key={c.country} value={c.country}>
                    {c.country}
                  </option>
                ))}
              </>,
            )}{" "}
            {select(
              ids.post,
              "Consulate",
              post,
              setPost,
              <>
                <option value="">{country ? "Pick a consulate" : "Pick a country first"}</option>
                {posts.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.name}
                  </option>
                ))}
              </>,
              only ? "sm:col-span-2" : undefined,
            )}{" "}
            {select(
              ids.column,
              "Visa",
              column,
              setColumn,
              WAIT_COLUMNS.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              )),
              "sm:col-span-2",
            )}
          </div>{" "}
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
            <div>
              <Label htmlFor={ids.email}>Your email address</Label>{" "}
              <EmailField id={ids.email} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
            </div>{" "}
            <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="visa-wait-follow">
              Email me
            </Button>
          </div>{" "}
          {status === "error" && message ? (
            <p id={ids.note} className="mt-3 text-sm font-semibold text-data-warn-ink" role="alert">
              {message}
            </p>
          ) : (
            <AlertNote id={ids.note} className="mt-3" />
          )}
        </form>
      )}
    </div>
  );
}
