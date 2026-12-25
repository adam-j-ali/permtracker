"use client";

/**
 * The growth signals, split by what the admin is looking for: every alert
 * subscription (searchable, one collapsible list per kind), the latest
 * signups and in-app cases, and the weekly digest. Data from
 * `adminSignals.getSignals`, read once by the dashboard and handed down, and every case added
 * from `adminSignals.getCaseAdditions`, a page at a time.
 *
 * Growth signal belongs on the admin page, not in a database query. What
 * "searched" data is NOT here is deliberate: public lookups redact case
 * numbers from analytics, so there is no per-visitor search log to display -
 * see adminSignals.ts.
 *
 * The lists collapse, show ten rows until asked for more, and one search box
 * filters all of them, so the panel does not grow with every subscriber.
 */

import { useEffect, useMemo, useState } from "react";
import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@convex/_generated/api";
import { between, sourceWords } from "./elapsed";
import { likelySoon, type TrackedCase } from "@/lib/likelySoon";
import { formatDay, formatMonth } from "@/lib/dolFormat";
import { EASTERN_TIMEZONE } from "@/lib/time";
import { hasEveryWord } from "@/lib/fuzzy";
import { PagedList } from "@/components/ui/paged-list";
import { FoldCaret } from "@/components/data/Fold";

export type Signals = FunctionReturnType<typeof api.adminSignals.getSignals>;
type Sub = Signals["subscriptions"]["caseAlerts"][number];

const when = (ms: number) =>
  new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: EASTERN_TIMEZONE, timeZoneName: "short" });

const STATUS_CLASS: Record<string, string> = {
  confirmed: "bg-primary text-primary-foreground",
  pending: "bg-muted text-foreground",
  unsubscribed: "bg-destructive/15 text-destructive",
};

/** Rows adminSignals reads per list (`take(500)`), newest first. */
const SUB_READ_CAP = 500;

/** Cases read per page. Each page is its own query, so no one read grows with the table. */
const CASE_PAGE = 100;

/** Every case added in the app: the pages load one after another until there are no more. */
function useAllCases() {
  const { results, status, loadMore } = usePaginatedQuery(api.adminSignals.getCaseAdditions, {}, { initialNumItems: CASE_PAGE });
  useEffect(() => {
    if (status === "CanLoadMore") loadMore(CASE_PAGE);
  }, [status, loadMore]);
  return { results, status };
}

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

function SubList({ title, rows, open, capped }: { title: string; rows: Sub[]; open: boolean; capped: boolean }) {
  const confirmed = rows.filter((r) => r.status === "confirmed").length;
  return (
    <details open={open} className="group/fold border-border bg-card border">
      <summary className="flex min-h-[48px] cursor-pointer flex-wrap items-center gap-x-3 px-4 py-2">
        <span className="font-bold">{title}</span>{" "}
        <span className="text-sm tabular-nums text-muted-foreground">
          {`${confirmed} confirmed of ${rows.length}${capped ? `, from the newest ${SUB_READ_CAP} only` : ""}`}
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
function LikelySoon({ alerts, dolMonth, capped }: { alerts: Sub[]; dolMonth: string | null; capped: boolean }) {
  const { results, status } = useAllCases();
  const rows = useMemo(() => {
    if (!dolMonth) return [];
    const tracked: TrackedCase[] = [
      ...alerts.filter((a) => a.status === "confirmed").map((a) => ({ email: a.email, caseNumber: a.subject, status: a.lastSeen, source: "alert" as const })),
      ...results.map((c) => ({ email: c.email, caseNumber: c.caseNumber, status: c.liveStatus, source: "saved case" as const })),
    ];
    return likelySoon(tracked, dolMonth);
  }, [alerts, results, dolMonth]);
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
          : `${rows.length.toLocaleString("en-US")} waiting, filed in ${month} or earlier; DOL is deciding ${month}.${status === "Exhausted" ? "" : " Still reading saved cases."}${capped ? ` Alerts from the newest ${SUB_READ_CAP} only.` : ""}`}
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

export function SubscriptionsPanel({ signals, dolMonth = null }: { signals: Signals; dolMonth?: string | null }) {
  const [q, setQ] = useState("");
  const lists = useMemo(() => {
    const f = (rows: Sub[]) => (q.trim() ? rows.filter((r) => hasEveryWord(q, [r.email, r.subject])) : rows);
    const s = signals.subscriptions;
    return [
      { title: "Case status alerts", rows: f(s.caseAlerts), capped: s.caseAlerts.length >= SUB_READ_CAP },
      { title: "Employer follows", rows: f(s.employerAlerts), capped: s.employerAlerts.length >= SUB_READ_CAP },
      { title: "Queue month alerts", rows: f(s.queueAlerts), capped: s.queueAlerts.length >= SUB_READ_CAP },
      { title: "Visa bulletin alerts", rows: f(s.bulletinAlerts), capped: s.bulletinAlerts.length >= SUB_READ_CAP },
      { title: "Product news", rows: f(s.news), capped: s.news.length >= SUB_READ_CAP },
    ];
  }, [q, signals]);
  return (
    <section aria-labelledby="subs-h" className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 id="subs-h" className="font-heading text-xl font-bold">
          Subscriptions
        </h2>{" "}
        <label className="flex w-full flex-col gap-1 text-sm font-bold sm:w-80">
          Search by address, case, employer or series
          <input
            type="search"
            autoComplete="off"
            placeholder="An address, case number, employer or series…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="min-h-[44px] border-2 border-input bg-background px-3 text-base font-normal focus:outline-none focus:ring-2 focus:ring-primary"
          />
        </label>
      </div>
      <LikelySoon
        alerts={signals.subscriptions.caseAlerts}
        dolMonth={dolMonth}
        capped={signals.subscriptions.caseAlerts.length >= SUB_READ_CAP}
      />{" "}
      {lists.map((l) => (
        <SubList key={l.title} title={l.title} rows={l.rows} capped={l.capped} open={q.trim().length > 0 && l.rows.length > 0} />
      ))}
    </section>
  );
}

/** Every case added in the app: the pages load one after another, then the pager's total is the whole count. */
function CaseAdditions() {
  const { results, status } = useAllCases();
  const done = status === "Exhausted";
  return (
    <div>
      <h3 className="text-base font-bold">Cases added in the app</h3>{" "}
      <p className="text-sm tabular-nums text-muted-foreground" aria-live="polite">
        {done ? `${results.length.toLocaleString("en-US")} cases` : `Counting, ${results.length.toLocaleString("en-US")} read so far`}
      </p>
      {results.length === 0 ? (
        done ? <p className="mt-1 text-sm text-muted-foreground">None yet.</p> : null
      ) : (
        <PagedList listClassName="mt-1 divide-y divide-border" items={results} noun="cases" label="Cases added" render={(c, i) => (
                <li key={`${c.email}-${i}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-1.5 text-sm">
                  <span className="min-w-0 font-medium [overflow-wrap:anywhere]" data-private>
                    {c.email}
                  </span>{" "}
                  <span className="text-muted-foreground">{c.side === "waiting" ? "waiting side" : "managing side"}</span>{" "}
                  <span className="min-w-0">
                    {c.kind}
                    {c.step ? `, ${c.step.replace(/^Now: /, "now at ")}` : ""}
                    {c.own ? ` (${c.own})` : c.household ? ` (household: ${c.household})` : ""}
                  </span>{" "}
                  {c.employerName ? (
                    <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]" data-private>
                      {c.employerName}
                    </span>
                  ) : null}{" "}
                  {c.number ? (
                    <span className="text-muted-foreground">
                      {c.numberLabel}{" "}
                      <span className="font-mono text-sm" data-private>
                        {c.number}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">{c.missing}</span>
                  )}{" "}
                  <span className="ml-auto text-sm tabular-nums text-muted-foreground">{when(c.createdAt)}</span>
                </li>
              )} />
      )}
    </div>
  );
}

export function ActivityPanel({ signals }: { signals: Signals }) {
  const { totals, policy, recentUsers } = signals;
  return (
    <section aria-labelledby="activity-h" className="border-2 border-border bg-card p-5 sm:p-6 shadow-hard">
      <h2 id="activity-h" className="font-heading text-xl font-bold">
        Recent activity
      </h2>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {`${totals.users ?? "200+"} accounts, ${totals.signupsLast14d} new in 14 days, ${totals.activeLast7d} signed in this week.`}
      </p>{" "}
      {policy && (
        <p className="mt-1 text-sm text-muted-foreground">
          {`Privacy Policy change of ${formatDay(policy.version)}: ${policy.accepted.toLocaleString("en-US")} of ${policy.accounts.toLocaleString("en-US")} accounts have accepted it${policy.partial ? " (the oldest 5,000 only)" : ""}, ${policy.acceptedWhenAsked.toLocaleString("en-US")} when the banner asked and ${(policy.accepted - policy.acceptedWhenAsked).toLocaleString("en-US")} by signing up since.`}
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
        <div>
          <h3 className="text-base font-bold">Latest signups</h3>
          <PagedList listClassName="mt-1 divide-y divide-border" items={recentUsers} noun="sign-ups" label="Latest signups" render={(u) => (
              <li key={`${u.email}-${u.createdAt}`} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{u.email}</span>{" "}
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
      <h2 id="digest-h" className="font-heading text-xl font-bold">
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
