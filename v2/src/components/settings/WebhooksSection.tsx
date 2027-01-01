"use client";

// `convex/react` is a CLIENT-ONLY module; declared here rather than inherited.

/**
 * Settings > API keys > Webhooks: the account's endpoints, what they watch,
 * and the last 30 deliveries, with a resend button on each.
 *
 * An endpoint's signing secret is shown once, in this panel, when it's made;
 * it's stored encrypted and nothing can show it again. A new one can take its
 * place, and the old one works for 24 hours more. A paused endpoint
 * (24 hours of failed deliveries) keeps its events until it's resumed.
 */

import { useState } from "react";
import { useAction, useMutation, useQuery } from "convex/react";
import { CopyIcon } from "@phosphor-icons/react/ssr";

import { api } from "@convex/_generated/api";
import { NO_WEBHOOKS_MESSAGE } from "@convex/lib/apiPlans";
import { WEBHOOK_EVENTS, WEBHOOK_EVENT_LABELS, type WebhookEvent } from "@convex/lib/webhookSign";
import { checkedLabel } from "@/lib/time";
import { ListPages } from "@/components/ui/list-pages";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { ChoiceRow } from "@/components/ui/choice-row";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/lib/toast";
import { SettingsCard } from "./SettingsCard";
import { FoldCaret } from "@/components/data/Fold";

const WATCH_KINDS = [
  { value: "case", label: "A case" },
  { value: "employer", label: "An employer" },
] as const;

const STATUS_WORDS: Record<string, string> = {
  pending: "Waiting to send",
  delivered: "Delivered",
  failed: "Failed for 24 hours",
  held: "Held while paused",
};

function errorText(e: unknown, fallback: string): string {
  const data = (e as { data?: unknown })?.data;
  return typeof data === "string" ? data : fallback;
}

interface ShownSecret {
  url: string;
  secret: string;
  oldUntil?: number;
}

/** The button that made a secret goes away with it, so focus moves to the box, which also brings it into view. */
const focusBox = (el: HTMLDivElement | null) => el?.focus();

export default function WebhooksSection() {
  const mine = useQuery(api.webhooks.mine);
  const createEndpoint = useAction(api.webhooks.createEndpoint);
  const addWatch = useAction(api.webhooks.addWatch);
  const removeWatch = useMutation(api.webhooks.removeWatch);
  const deleteEndpoint = useMutation(api.webhooks.deleteEndpoint);
  const resumeEndpoint = useMutation(api.webhooks.resumeEndpoint);
  const rotateSecret = useAction(api.webhooks.rotateSecret);
  const sendTest = useMutation(api.webhooks.sendTest);
  const resend = useMutation(api.webhooks.resend);

  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<WebhookEvent[]>(["case.status_changed"]);
  const [making, setMaking] = useState(false);
  // Newest first. A second one never takes the place of one still being copied: neither can be shown again.
  const [secrets, setSecrets] = useState<readonly ShownSecret[]>([]);
  const [watchKind, setWatchKind] = useState<"case" | "employer">("case");
  const [watchTarget, setWatchTarget] = useState("");
  const [watching, setWatching] = useState(false);
  // The row buttons with a call on its way, by action and row.
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());

  if (mine === undefined) return <Skeleton className="h-64 w-full" />;
  if (mine === null) return null;

  const noWebhooks = mine.endpointsAllowed === 0;
  const atEndpointLimit = mine.endpoints.length >= mine.endpointsAllowed;
  const atWatchLimit = mine.watches.length >= mine.watchesAllowed;
  const urlById = new Map(mine.endpoints.map((e) => [e.id, e.url]));

  const run = async (key: string, what: () => Promise<unknown>, done: string | null, failed: string) => {
    setBusy((b) => new Set(b).add(key));
    try {
      await what();
      if (done) toast.success(done);
    } catch (e) {
      toast.error(errorText(e, failed));
    } finally {
      setBusy((b) => new Set([...b].filter((k) => k !== key)));
    }
  };

  const make = async () => {
    setMaking(true);
    try {
      const r = await createEndpoint({ url, events });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      setSecrets((all) => [{ url, secret: r.secret }, ...all]);
      setUrl("");
    } catch {
      toast.error("The endpoint wasn't added. Try again in a moment.");
    } finally {
      setMaking(false);
    }
  };

  const rotate = async (e: { id: string; url: string }) => {
    const r = await rotateSecret({ endpointId: e.id });
    if (!r.ok) {
      toast.error(r.message);
      return;
    }
    setSecrets((all) => [{ url: e.url, secret: r.secret, oldUntil: r.previousSecretUntil }, ...all]);
  };

  const watch = async () => {
    setWatching(true);
    try {
      const r = await addWatch({ kind: watchKind, target: watchTarget });
      if (!r.ok) {
        toast.error(r.message);
        return;
      }
      toast.success(r.already ? "That's already watched." : "Now watching.");
      setWatchTarget("");
    } catch {
      toast.error("That wasn't added. Try again in a moment.");
    } finally {
      setWatching(false);
    }
  };

  const copy = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Secret copied.");
    } catch {
      toast.error("Couldn't copy. Select and copy the text yourself.");
    }
  };

  return (
    <div className="mt-6 space-y-6">
      <SettingsCard
        title="Webhooks"
        description={
          noWebhooks
            ? `Signed calls to your server when something changes. ${NO_WEBHOOKS_MESSAGE}`
            : `Signed calls to your server when something changes. ${mine.planLabel} plan: ${mine.endpointsAllowed} endpoints.`
        }
      >
        {secrets.map((secret, i) => (
          <div
            key={secret.secret}
            ref={i === 0 ? focusBox : undefined}
            tabIndex={-1}
            role="group"
            aria-label={`The signing secret for ${secret.url}`}
            className="object mb-6 scroll-mt-24 p-4"
          >
            <p className="mb-2 text-sm font-bold">
              The signing secret for {secret.url}. Copy the secret now: this is the only time you&apos;ll see the whole secret.
              {secret.oldUntil ? ` The old one works until ${checkedLabel(secret.oldUntil)}, so change the secret on your server before then.` : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 break-all bg-tint px-3 py-2 font-mono text-sm border-2 border-border">
                {secret.secret}
              </code>{" "}
              <Button variant="outline" className="min-h-[44px]" onClick={() => copy(secret.secret)}>
                <CopyIcon aria-hidden="true" className="size-4" /> Copy
              </Button>
            </div>
            <Button variant="ghost" size="sm" className="mt-3 min-h-[44px]" onClick={() => setSecrets((all) => all.filter((s) => s !== secret))}>
              I&apos;ve saved the secret
            </Button>
          </div>
        ))}

        {mine.endpoints.length > 0 && (
          <ul className="mb-6 divide-y divide-border border-y-2 border-border">
            {mine.endpoints.map((e) => (
              <li key={e.id} className="space-y-2 py-3">
                <p className="[overflow-wrap:anywhere] font-mono text-sm font-semibold">{e.url}</p>{" "}
                <p className="text-sm text-muted-foreground">
                  {e.events.map((x) => (x in WEBHOOK_EVENT_LABELS ? WEBHOOK_EVENT_LABELS[x as WebhookEvent] : x)).join("; ")}.{" "}
                  Secret ends {e.secretHint}.
                  {e.previousSecretUntil ? ` The old secret works until ${checkedLabel(e.previousSecretUntil)}.` : ""}
                  {e.lastDeliveryAt ? ` Last delivered ${checkedLabel(e.lastDeliveryAt)}.` : ""}
                </p>{" "}
                {e.pausedAt !== null && (
                  <p className="bg-tint px-3 py-2 text-sm border-2 border-border">
                    Paused {checkedLabel(e.pausedAt)}. {e.pauseReason ?? ""} Events from the last 30 days wait, and go out when you resume.
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {e.pausedAt !== null && (
                    <Button
                      size="sm"
                      className="min-h-[44px]"
                      loading={busy.has(`resume:${e.id}`)}
                      onClick={() => void run(`resume:${e.id}`, () => resumeEndpoint({ endpointId: e.id }), "Resumed. The waiting events are going out now.", "That didn't resume.")}
                    >
                      Resume
                    </Button>
                  )}{" "}
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    loading={busy.has(`test:${e.id}`)}
                    onClick={() => void run(`test:${e.id}`, () => sendTest({ endpointId: e.id }), "A test event is going out now.", "That test wasn't sent.")}
                  >
                    Send a test event
                  </Button>{" "}
                  {noWebhooks || e.previousSecretUntil ? null : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="min-h-[44px]"
                      loading={busy.has(`rotate:${e.id}`)}
                      onClick={() => void run(`rotate:${e.id}`, () => rotate(e), null, "The secret wasn't replaced. Try again in a moment.")}
                    >
                      Replace the secret
                    </Button>
                  )}{" "}
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    loading={busy.has(`delete:${e.id}`)}
                    onClick={() => void run(`delete:${e.id}`, () => deleteEndpoint({ endpointId: e.id }), "Endpoint deleted.", "That didn't delete.")}
                  >
                    Delete
                  </Button>
                </div>{" "}
                <EndpointEvents endpointId={e.id} current={e.events} />
              </li>
            ))}
          </ul>
        )}

        {noWebhooks ? (
          <p className="text-sm text-muted-foreground">
            {NO_WEBHOOKS_MESSAGE} Endpoints you already have stay here, and receive nothing until then.
          </p>
        ) : atEndpointLimit ? (
          <p className="text-sm text-muted-foreground">
            The {mine.planLabel} plan has {mine.endpointsAllowed} endpoints. Delete one to add another.
          </p>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(ev) => {
              ev.preventDefault();
              void make();
            }}
          >
            <label className="block text-sm font-semibold">
              Your endpoint&apos;s address (https)
              <Input
                className="mt-1"
                type="url"
                value={url}
                maxLength={2048}
                placeholder="https://example.com/hooks/perm"
                onChange={(ev) => setUrl(ev.target.value)}
              />
            </label>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Events to send</legend>
              <div className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
                {WEBHOOK_EVENTS.map((x) => (
                  <label key={x} className="flex min-h-[44px] items-center gap-3 text-sm">
                    <Checkbox
                      checked={events.includes(x)}
                      onCheckedChange={(on) => setEvents((cur) => (on === true ? [...new Set([...cur, x])] : cur.filter((y) => y !== x)))}
                    />{" "}
                    <span>
                      {WEBHOOK_EVENT_LABELS[x]} <span className="font-mono text-muted-foreground">({x})</span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Button type="submit" className="min-h-[44px]" loading={making} disabled={events.length === 0 || url.trim() === ""}>
              Add the endpoint
            </Button>
          </form>
        )}
      </SettingsCard>

      <SettingsCard
        title="What your webhooks watch"
        description={
          noWebhooks
            ? "Case numbers and employers for case.status_changed and employer.moved."
            : `Case numbers and employers for case.status_changed and employer.moved. You can watch up to ${mine.watchesAllowed}.`
        }
      >
        {mine.watches.length > 0 && (
          <div className="mb-6">
          <ul id="webhook-watches" className="divide-y divide-border border-y-2 border-border">
            {mine.watches.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-mono text-sm font-semibold">{w.target}</p>{" "}
                  <p className="text-sm text-muted-foreground">
                    {w.kind === "case" ? (w.lastSeenStatus ? `Now ${w.lastSeenStatus}.` : "No status yet.") : "An employer."}
                  </p>
                </div>{" "}
                <Button
                  variant="outline"
                  size="sm"
                  className="min-h-[44px]"
                  loading={busy.has(`unwatch:${w.id}`)}
                  onClick={() => void run(`unwatch:${w.id}`, () => removeWatch({ watchId: w.id }), "No longer watched.", "That didn't remove.")}
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>{" "}
          <ListPages listId="webhook-watches" total={mine.watches.length} perPage={25} phonePerPage={10} paramKey="watches" noun="watches" />
          </div>
        )}
        {noWebhooks ? (
          <p className="text-sm text-muted-foreground">{NO_WEBHOOKS_MESSAGE}</p>
        ) : atWatchLimit ? (
          <p className="text-sm text-muted-foreground">
            You can watch up to {mine.watchesAllowed}. Remove one to add another.
          </p>
        ) : (
          <form
            className="grid grid-cols-1 gap-3 sm:grid-cols-[auto_1fr_auto] sm:items-end [&>*]:min-w-0"
            onSubmit={(ev) => {
              ev.preventDefault();
              void watch();
            }}
          >
            {/* A case or an employer: two choices, one tap each. */}
            <ChoiceRow
              label="Watch"
              labelClassName="block text-sm font-semibold"
              rowClassName="mt-1 flex-nowrap gap-1"
              options={WATCH_KINDS}
              value={watchKind}
              onChange={setWatchKind}
            />{" "}
            <label className="block text-sm font-semibold">
              {watchKind === "case" ? "Case number" : "Employer page (the end of the address)"}
              <Input
                className="mt-1"
                value={watchTarget}
                maxLength={130}
                placeholder={watchKind === "case" ? "G-100-26045-123456" : "google-llc"}
                onChange={(ev) => setWatchTarget(ev.target.value)}
              />
            </label>{" "}
            <Button type="submit" className="min-h-[44px]" loading={watching} disabled={watchTarget.trim() === ""}>
              Watch
            </Button>
          </form>
        )}
      </SettingsCard>

      {mine.deliveries.length > 0 && (
        <SettingsCard title="Recent deliveries" description="The last 30, newest first. Kept for 30 days.">
          <ul className="divide-y divide-border border-y-2 border-border">
            {mine.deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">
                    <span className="font-mono">{d.type}</span>
                    {" to "}
                    <span className="[overflow-wrap:anywhere]">{urlById.get(d.endpointId) ?? "a deleted endpoint"}</span>
                  </p>{" "}
                  <p className="text-muted-foreground">
                    {STATUS_WORDS[d.status] ?? d.status}
                    {d.lastStatusCode !== null ? `, answered ${d.lastStatusCode}` : ""}
                    {d.status !== "delivered" && d.lastError ? ` (${d.lastError})` : ""}. {d.attempts}{" "}
                    {d.attempts === 1 ? "attempt" : "attempts"}, queued {checkedLabel(d.createdAt)}
                    {d.status === "pending" && d.attempts > 0 ? `, next try ${checkedLabel(d.nextAttemptAt)}` : ""}.
                  </p>
                </div>{" "}
                {(d.status === "delivered" || d.status === "failed") && urlById.has(d.endpointId) && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="min-h-[44px]"
                    loading={busy.has(`resend:${d.id}`)}
                    onClick={() => void run(`resend:${d.id}`, () => resend({ deliveryId: d.id }), "Sent again.", "That wasn't resent.")}
                  >
                    Resend
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </SettingsCard>
      )}
    </div>
  );
}

/** One endpoint's events, changed in place (webhooks.setEvents): the same choices as a new endpoint's. */
function EndpointEvents({ endpointId, current }: { endpointId: string; current: readonly string[] }) {
  const save = useMutation(api.webhooks.setEvents);
  const [picked, setPicked] = useState<WebhookEvent[]>(() => WEBHOOK_EVENTS.filter((x) => current.includes(x)));
  const [saving, setSaving] = useState(false);
  const same = picked.length === current.length && picked.every((x) => current.includes(x));

  const submit = async () => {
    setSaving(true);
    try {
      const r = await save({ endpointId, events: picked });
      if (r.ok) toast.success("The events are changed.");
      else toast.error(r.message);
    } catch (e) {
      toast.error(errorText(e, "The events weren't changed."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <details className="group/fold text-sm">
      <summary className="min-h-[44px] cursor-pointer py-2 font-semibold flex items-center gap-1.5">Change events{" "}<FoldCaret /></summary>
      <fieldset className="mt-2">
        <legend className="sr-only">Events this endpoint receives</legend>
        <div className="grid grid-cols-1 gap-2 [&>*]:min-w-0">
          {WEBHOOK_EVENTS.map((x) => (
            <label key={x} className="flex min-h-[44px] items-center gap-3">
              <Checkbox
                checked={picked.includes(x)}
                onCheckedChange={(on) => setPicked((cur) => (on === true ? [...new Set([...cur, x])] : cur.filter((y) => y !== x)))}
              />{" "}
              <span>
                {WEBHOOK_EVENT_LABELS[x]} <span className="font-mono text-muted-foreground">({x})</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>{" "}
      <Button size="sm" className="mt-2 min-h-[44px]" loading={saving} disabled={picked.length === 0 || same} onClick={() => void submit()}>
        Save events
      </Button>
    </details>
  );
}
