"use client";

/**
 * The growth signals, split by what the admin is looking for: every alert subscription (searchable, one fold per
 * kind), the latest signups and cases added in the app, and the weekly digest. The counts come from
 * `adminSignals.getSignals`, read once by the dashboard; each list is read whole, a page after another
 * (`useWhole`), so its pager's total is the real one and any page size is a true choice.
 *
 * What people searched for is not here on purpose: public lookups keep case numbers out of analytics.
 */

import { useEffect, useMemo, useState } from "react";
import { usePaginatedQuery, type PaginatedQueryArgs, type PaginatedQueryReference } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@convex/_generated/api";
import { between, sourceWords } from "./elapsed";
import { likelySoon, type TrackedCase } from "@/lib/likelySoon";
import { formatDay, formatMonth } from "@/lib/dolFormat";
import { EASTERN_TIMEZONE } from "@/lib/time";
import { hasEveryWord } from "@/lib/fuzzy";
import { upperFirst } from "@convex/lib/format";
import { PagedList } from "@/components/ui/paged-list";
import { FoldCaret } from "@/components/data/Fold";
import { CARD_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";
import { SEARCH_TEXT_MAX } from "@/lib/search/limits";

export type Signals = FunctionReturnType<typeof api.adminSignals.getSignals>;
type Sub = FunctionReturnType<typeof api.adminSignals.getSubscriptions>["page"][number];

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: EASTERN_TIMEZONE, timeZoneName: "short" });

const STATUS_CLASS: Record<string, string> = {
  confirmed: "bg-primary text-primary-foreground",
  pending: "bg-muted text-foreground",
  unsubscribed: "bg-destructive/15 text-destructive",
};

/** Rows read per page. Each page is its own query, so no one read grows with its table. */
const READ_PAGE = 500;
/** Cases read per page: each one also reads its owner and their side. */
const CASE_PAGE = 100;

/** A list whole: its pages load one after another until there are no more. */
function useWhole<Q extends PaginatedQueryReference>(query: Q, args: PaginatedQueryArgs<Q>, size = READ_PAGE) {
  const { results: rows, status, loadMore } = usePaginatedQuery(query, args, { initialNumItems: size });
  useEffect(() => {
    if (status === "CanLoadMore") loadMore(size);
  }, [status, loadMore, size]);
  return { rows, done: status === "Exhausted" };
}

const useAllCases = () => useWhole(api.adminSignals.getCaseAdditions, {}, CASE_PAGE);

/** How many rows a list holds, or how many are in so far. */
const heldWords = (n: number, done: boolean, noun: string) =>
  done ? `${n.toLocaleString("en-US")} ${noun}` : `Counting, ${n.toLocaleString("en-US")} read so far`;

/**
 * A subscription's own clock, labelled: when the person signed up, when they
 * confirmed, and how long after signing up each alert reached them. The row
 * used to print one unlabelled date and "alerted" beside it (Oct 7 2026).
 */
function SubClock({ r }: { r: Sub }) {
  const parts = [`Signed up ${when(r.createdAt)}`];
  if (r.confirmedAt) parts.push(`confirmed ${between(r.createdAt, r.confirmedAt)} later`);
  if (r.lastNotifiedAt) {
    const n = r.alertCount ?? 1;
    parts.push(
      `${n > 1 ? `${n} alerts, last` : "alerted"} ${when(r.lastNotifiedAt)}, ${between(r.createdAt, r.lastNotifiedAt)} after signing up`,
    );
  } else if (r.status === "confirmed" && r.alertCount !== null) {
    parts.push("no alert yet");
  }
  if (r.lastSeen) parts.push(`last seen ${r.lastSeen}`);
  if (r.unsubscribedAt) parts.push(`stopped ${when(r.unsubscribedAt)}`);
  if (r.source) parts.push(`from ${sourceWords(r.source)}`);
  return <span className="basis-full text-sm tabular-nums text-muted-foreground">{parts.join(", ")}</span>;
}

function SubList({ title, rows, open, done }: { title: string; rows: Sub[]; open: boolean; done: boolean }) {
  const confirmed = rows.filter((r) => r.status === "confirmed").length;
  return (
    <details open={open} className="group/fold border-border bg-card border">
      <summary className="flex min-h-[48px] cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2">
        <span className="font-bold">{title}</span>{" "}
        <span className="text-sm tabular-nums text-muted-foreground">
          {done ? `${confirmed.toLocaleString("en-US")} confirmed of ${rows.length.toLocaleString("en-US")}` : heldWords(rows.length, done, title)}
        </span>
        {" "}
        <FoldCaret />
      </summary>
      {rows.length === 0 ? (
        <p className="border-t-2 border-border px-4 py-3 text-sm text-muted-foreground">None match.</p>
      ) : (
        <PagedList
          className="pb-4"
          listClassName="divide-y divide-border border-t-2 border-border"
          items={rows}
          noun="subscriptions"
          label={title}
          render={(r, i) => (
            <li key={`${r.email}-${r.subject}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{r.email}</span>{" "}
              <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">{r.subject}</span>{" "}
              <span className={`px-1.5 py-0.5 text-sm font-bold ${STATUS_CLASS[r.status] ?? ""}`}>{r.status}</span>{" "}
              <SubClock r={r} />
            </li>
          )}
        />
      )}
    </details>
  );
}

/**
 * The tracked PERM cases DOL is likely to reach soon (lib/likelySoon.ts), from the confirmed case alerts and the cases
 * saved in the app.
 */
function LikelySoon({ alerts, alertsRead, dolMonth }: { alerts: Sub[]; alertsRead: boolean; dolMonth: string | null }) {
  const cases = useAllCases();
  const rows = useMemo(() => {
    if (!dolMonth) return [];
    const tracked: TrackedCase[] = [
      ...alerts.filter((a) => a.status === "confirmed").map((a) => ({ email: a.email, caseNumber: a.subject, status: a.lastSeen, source: "alert" as const })),
      ...cases.rows.map((c) => ({ email: c.email, caseNumber: c.caseNumber, status: c.liveStatus, source: "saved case" as const })),
    ];
    return likelySoon(tracked, dolMonth);
  }, [alerts, cases.rows, dolMonth]);
  const month = formatMonth(dolMonth) ?? dolMonth;
  return (
    <details open className="group/fold border-border bg-card border">
      <summary className="flex min-h-[48px] cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2">
        <span className="font-bold">Likely to hear soon</span>{" "}
        <FoldCaret />
      </summary>
      <p className="border-t-2 border-border px-4 py-2 text-sm tabular-nums text-muted-foreground" aria-live="polite">
        {!dolMonth
          ? "The month DOL is deciding couldn't be read."
          : `${rows.length.toLocaleString("en-US")} waiting, filed in ${month} or earlier; DOL is deciding ${month}.${cases.done && alertsRead ? "" : " Still reading the alerts and saved cases."}`}
      </p>
      {rows.length > 0 ? (
        <PagedList
          className="pb-4"
          listClassName="divide-y divide-border border-t-2 border-border"
          items={rows}
          noun="cases"
          label="Likely to hear soon"
          render={(r) => (
            <li key={`${r.email}-${r.caseNumber}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2 text-sm">
              <span className="min-w-0 font-medium [overflow-wrap:anywhere]" data-private>
                {r.email}
              </span>{" "}
              <span className="font-mono text-sm" data-private>
                {r.caseNumber}
              </span>{" "}
              <span className="text-muted-foreground">{`Filed ${formatDay(r.filed)}`}</span>{" "}
              <span className="ml-auto text-muted-foreground">{r.source}</span>
            </li>
          )}
        />
      ) : null}
    </details>
  );
}

export function SubscriptionsPanel({ dolMonth = null }: { dolMonth?: string | null }) {
  const [q, setQ] = useState("");
  const caseAlerts = useWhole(api.adminSignals.getSubscriptions, { list: "caseAlerts" });
  const lists = [
    { title: "Case status alerts", ...caseAlerts },
    { title: "Employer follows", ...useWhole(api.adminSignals.getSubscriptions, { list: "employerAlerts" }) },
    { title: "Queue month alerts", ...useWhole(api.adminSignals.getSubscriptions, { list: "queueAlerts" }) },
    { title: "Visa bulletin alerts", ...useWhole(api.adminSignals.getSubscriptions, { list: "bulletinAlerts" }) },
    { title: "Product news", ...useWhole(api.adminSignals.getSubscriptions, { list: "news" }) },
  ].map((l) => (q.trim() ? { ...l, rows: l.rows.filter((r) => hasEveryWord(q, [r.email, r.subject])) } : l));
  return (
    <section aria-labelledby="subs-h" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="subs-h" className={CARD_TITLE}>
          Subscriptions
        </h2>{" "}
        <label className="flex w-full flex-col gap-1 text-sm font-bold sm:w-80">
          Search by address, case, employer or series
          <input
            maxLength={SEARCH_TEXT_MAX}
            type="search"
            autoComplete="off"
            placeholder="An address, case number, employer or series…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className={FIELD_BOX}
          />
        </label>
      </div>
      <LikelySoon alerts={caseAlerts.rows} alertsRead={caseAlerts.done} dolMonth={dolMonth} />{" "}
      {lists.map((l) => (
        <SubList key={l.title} title={l.title} rows={l.rows} done={l.done} open={q.trim().length > 0 && l.rows.length > 0} />
      ))}
    </section>
  );
}

/** Every case added in the app: the pages load one after another, then the pager's total is the whole count. */
function CaseAdditions() {
  const { rows, done } = useAllCases();
  return (
    <div>
      <h3 className="text-base font-bold">Cases added in the app</h3>{" "}
      <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
        {heldWords(rows.length, done, "cases")}
      </p>
      {rows.length === 0 ? (
        done ? <p className="mt-1 text-sm text-muted-foreground">None yet.</p> : null
      ) : (
        <PagedList listClassName="mt-1 divide-y divide-border" items={rows} noun="cases" label="Cases added" render={(c, i) => (
                <li key={`${c.email}-${i}`} className="py-2.5 text-sm">
                  <p className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="min-w-0 font-medium [overflow-wrap:anywhere]" data-private>
                      {c.email}
                    </span>{" "}
                    <span className="tabular-nums text-muted-foreground">{when(c.createdAt)}</span>
                  </p>{" "}
                  <p>
                    {c.kind}
                    {c.step ? `, ${c.step.replace(/^Now: /, "now at ")}` : ""}
                  </p>{" "}
                  <p className="flex flex-wrap gap-x-3 text-muted-foreground">
                    <span>{`${c.side === "waiting" ? "Waiting side" : "Managing side"}${c.own ? `, ${c.own}` : c.household ? `, household: ${c.household}` : ""}`}</span>{" "}
                    {c.employerName ? (
                      <span className="min-w-0 [overflow-wrap:anywhere]" data-private>
                        {c.employerName}
                      </span>
                    ) : null}{" "}
                    {c.number ? (
                      <span>
                        {c.numberLabel}{" "}
                        <span className="font-mono" data-private>
                          {c.number}
                        </span>
                      </span>
                    ) : (
                      <span>{upperFirst(c.missing ?? "")}</span>
                    )}
                  </p>
                </li>
              )} />
      )}
    </div>
  );
}

export function ActivityPanel({ signals }: { signals: Signals }) {
  const { totals, policy } = signals;
  const signups = useWhole(api.adminSignals.getSignups, {});
  return (
    <section aria-labelledby="activity-h" className="border-2 border-border bg-card p-5 sm:p-6 shadow-hard">
      <h2 id="activity-h" className={CARD_TITLE}>
        Recent activity
      </h2>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {`${totals.users.toLocaleString("en-US")} accounts, ${totals.signupsLast14d} new in 14 days, ${totals.activeLast7d} signed in this week.`}
      </p>{" "}
      {policy && (
        <p className="mt-1 text-sm text-muted-foreground">
          {`Privacy Policy change of ${formatDay(policy.version)}: ${policy.accepted.toLocaleString("en-US")} of ${policy.accounts.toLocaleString("en-US")} accounts have accepted it${policy.partial ? " (the oldest 5,000 only)" : ""}, ${policy.acceptedWhenAsked.toLocaleString("en-US")} when the banner asked and ${(policy.accepted - policy.acceptedWhenAsked).toLocaleString("en-US")} by signing up since.`}
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
        <div>
          <h3 className="text-base font-bold">Latest signups</h3>
          <PagedList listClassName="mt-1 divide-y divide-border" items={signups.rows} noun="sign-ups" label="Latest signups" render={(u) => (
              <li key={`${u.email}-${u.createdAt}`} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span data-private className="min-w-0 font-medium [overflow-wrap:anywhere]">{u.email}</span>{" "}
                <span className="text-sm tabular-nums text-muted-foreground">{when(u.createdAt)}</span>
              </li>
            )} />
        </div>
        <CaseAdditions />{" "}
      </div>
    </section>
  );
}

export function DigestPanel({ signals }: { signals: Signals }) {
  const { newsletter } = signals;
  return (
    <section aria-labelledby="digest-h" className="border-2 border-border bg-card p-5 sm:p-6 shadow-hard">
      <h2 id="digest-h" className={CARD_TITLE}>
        Weekly digest
      </h2>{" "}
      <p className="mt-2 text-base">
        Sending is{" "}
        <span className={`px-1.5 py-0.5 text-sm font-bold ${newsletter.enabled ? "bg-primary text-primary-foreground" : "bg-muted text-foreground"}`}>
          {newsletter.enabled ? `on, ${newsletter.dailyCap} a day` : "off"}
        </span>
        {`. ${newsletter.confirmed} confirmed of ${newsletter.staged} who ticked the box.`}
      </p>{" "}
      <p className={`mt-1 text-sm ${newsletter.health.level === "warn" ? "font-bold text-destructive" : "text-muted-foreground"}`}>
        {newsletter.health.message}
      </p>{" "}
      {newsletter.latest ? (
        <details className="group/fold mt-3 border-border bg-background border">
          <summary className="min-h-[44px] cursor-pointer px-3 py-2 text-sm flex flex-wrap items-center gap-1.5">
            <span className="font-bold">{newsletter.latest.subject}</span>{" "}
            <span className="text-sm text-muted-foreground">
              {`${newsletter.latest.status}${newsletter.latest.sentCount > 0 ? `, ${newsletter.latest.sentCount} sent` : ""}, built ${when(newsletter.latest.builtAt)}`}
            </span>
            {" "}
            <FoldCaret />
          </summary>{" "}
          <pre className="max-h-96 overflow-auto whitespace-pre-wrap border-t-2 border-border p-3 font-mono text-sm leading-relaxed">
            {newsletter.latest.text}
          </pre>
        </details>
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">No issue composed yet. The cron builds one every Monday morning, for the Monday summaries and the Tuesday send.</p>
      )}
    </section>
  );
}
