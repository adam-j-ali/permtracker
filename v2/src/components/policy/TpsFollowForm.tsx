"use client";

/**
 * Follow one country's TPS by email, on /tps: a notice that names it, recorded in the policy feed (convex/policyAlerts.ts,
 * the same follow, confirmation and stop links as /policy-changes). Drawn only while the Convex setting
 * TPS_FOLLOW_OPEN is on.
 */
import Link from "next/link";
import { useId, useState } from "react";

import { tpsFollow } from "@convex/lib/policyGroups";
import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { isQueued, replyHeading } from "@/lib/alertReply";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { convexSiteUrl } from "@/lib/convexSite";
import { formText } from "@/lib/forms/formText";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { cn } from "@/lib/utils";

const SOURCE = "tps";

export function TpsFollowForm({ countries, className }: { countries: readonly { value: string; label: string }[]; className?: string }) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("policy", SOURCE);
  const id = useId();
  const [country, setCountry] = useState(countries[0]?.value ?? "");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [queued, setQueued] = useState(false);

  const endpoint = convexSiteUrl("/policy-alert/subscribe");
  if (!endpoint || !country) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    // The boxes themselves, not only React's copies: an autofilled address can skip the event React listens for.
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    setStatus("sending");
    setMessage("");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, groups: [tpsFollow(country)], source: SOURCE }),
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
        <h2 className="font-heading text-xl font-bold">{replyHeading(queued)}</h2>{" "}
        <AlertDone message={message} queued={queued} email={email} className="mt-2" />
      </div>
    );
  }

  return (
    <form ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={`${id}-note`} className={box}>
      <h2 className="font-heading text-xl font-bold">Email me about one country&apos;s TPS</h2>{" "}
      <p className="mt-2 text-base">When a new notice names it: a re-registration window, an extension or an end. At most one email a day.</p>{" "}
      <p className="mt-2 text-sm text-muted-foreground">
        A court case can change TPS after its end day, and its title seldom names a country. To hear about those too,{" "}
        <Link href="/policy-changes" className="link">
          follow court decisions
        </Link>
        .
      </p>{" "}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[14rem_minmax(0,1fr)_auto] sm:items-end [&>*]:min-w-0">
        <div>
          <Label htmlFor={`${id}-country`}>Country</Label>{" "}
          <select
            id={`${id}-country`}
            name="country"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="mt-2 h-12 w-full min-w-0 border-2 border-foreground bg-card px-3 text-base focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            {countries.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <Label htmlFor={`${id}-email`}>Your email address</Label>{" "}
          <EmailField id={`${id}-email`} value={email} onChange={setEmail} invalid={status === "error"} className="mt-2" />
        </div>{" "}
        <Button type="submit" size="lg" loading={status === "sending"} data-ph-capture-attribute-cta="tps-follow">
          Email me
        </Button>
      </div>{" "}
      {status === "error" && message ? (
        <p id={`${id}-note`} className="mt-3 text-sm font-semibold text-data-warn-ink" role="alert">
          {message}
        </p>
      ) : (
        <AlertNote id={`${id}-note`} className="mt-3" />
      )}
    </form>
  );
}
