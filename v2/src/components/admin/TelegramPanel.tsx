"use client";

/**
 * The Telegram bot at a glance (convex/adminTelegram.ts): how many people use it now, what they follow, the
 * messages it sent against its daily budget, what failed, and the newest follows. A chat is named by its order of
 * arrival, never its Telegram ID; a receipt by its block.
 *
 * SECURITY: admin page only.
 */

import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { Skeleton } from "@/components/ui/skeleton";
import { formatInt } from "@/lib/format";
import { PagedList } from "@/components/ui/paged-list";
import { PagedTable } from "@/components/ui/paged-table";
import { SECTION_TITLE } from "@/lib/pageTitle";

export type TelegramData = FunctionReturnType<typeof api.adminTelegram.getTelegram>;

const KIND_LABEL: Record<TelegramData["follows"][number]["kind"], string> = {
  case: "DOL case",
  receipt: "USCIS receipt",
  block: "Receipt block",
  bulletin: "Bulletin line",
  queue: "DOL's queue",
  month: "USCIS filing month",
  employer: "Employer",
};

function when(ms: number | null): string {
  if (!ms) return "";
  return new Date(ms).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/New_York",
  });
}

const count = (n: number, one: string, many: string) => `${formatInt(n)} ${n === 1 ? one : many}`;

function Figure({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-2 border-border bg-card p-4">
      <dt className="text-sm font-bold">{label}</dt>{" "}
      <dd className="mt-1 font-mono text-3xl font-bold tabular-nums">{value}</dd>{" "}
      {note ? <dd className="mt-1 text-sm text-muted-foreground">{note}</dd> : null}
    </div>
  );
}

export function TelegramPanel({ data }: { data: TelegramData | undefined }) {
  if (!data) return <Skeleton className="h-64" />;
  const openTotal = data.open.case + data.open.receipt + data.open.block + data.open.bulletin + data.open.queue + data.open.month + data.open.employer;
  const status = !data.botReady
    ? { tone: "border-data-bad", text: "The bot's token isn't set on this deployment: nothing is sent." }
    : data.failedLast24h > 0
      ? { tone: "border-data-warn", text: `${formatInt(data.failedLast24h)} failed in the last 24 hours. The newest are listed below.` }
      : { tone: "border-data-good", text: "Working: nothing failed in the last 24 hours." };
  return (
    <section aria-labelledby="telegram-h" className="space-y-5">
      <h2 id="telegram-h" className={SECTION_TITLE}>
        Telegram bot
      </h2>{" "}
      <p className={`border-l-4 ${status.tone} bg-card px-4 py-3 text-base`}>{status.text}</p>{" "}
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 [&>*]:min-w-0">
        <Figure label="People using it now" value={formatInt(data.people)} note={`${formatInt(data.chatsEver)} chats ever`} />{" "}
        <Figure label="Evening message on" value={formatInt(data.daily)} note="chats that sent /daily" />
        <Figure
          label="Open follows"
          value={formatInt(openTotal)}
          note={[
            count(data.open.case, "case", "cases"),
            count(data.open.receipt, "receipt", "receipts"),
            count(data.open.block, "block", "blocks"),
            count(data.open.bulletin, "bulletin line", "bulletin lines"),
            count(data.open.queue, "queue month", "queue months"),
            count(data.open.month, "USCIS month", "USCIS months"),
            count(data.open.employer, "employer", "employers"),
          ].join(", ")}
        />
        <Figure
          label="Messages, last 24 hours"
          value={formatInt(data.sentLast24h)}
          note={`of ${formatInt(data.sendLimit)} a day; ${formatInt(data.linksLast24h)} new links made`}
        />
        <Figure
          label="Failed"
          value={formatInt(data.failedLast24h)}
          note={`${formatInt(data.failedLast7d)} in 7 days; ${count(data.stoppedLast7d, "follow", "follows")} stopped in 7 days`}
        />
      </dl>{" "}
      {data.capped ? (
        <p className="text-sm text-muted-foreground">More follows than the panel reads: the counts above are a floor.</p>
      ) : null}{" "}
      <div>
        <h3 className="font-heading text-lg font-bold">Newest follows</h3>{" "}
        {data.follows.length === 0 ? (
          <p className="mt-2 text-base text-muted-foreground">Nobody has followed anything on Telegram yet.</p>
        ) : (
          <PagedTable label="Newest Telegram follows" noun="follows" tableClassName="pin-first w-full min-w-[40rem] border-2 border-border text-left text-sm" className="mt-2" head={<thead className="bg-muted">
                <tr>
                  <th scope="col" className="p-2">
                    Chat
                  </th>
                  <th scope="col" className="p-2">
                    Follows
                  </th>
                  <th scope="col" className="p-2">
                    Last status
                  </th>
                  <th scope="col" className="p-2">
                    Started
                  </th>
                  <th scope="col" className="p-2">
                    State
                  </th>
                </tr>
              </thead>} rows={data.follows.map((f, i) => (
                  <tr key={`${f.chat}-${f.createdAt}-${i}`} className="border-t-2 border-border align-top">
                    <td className="p-2 font-bold">{f.chat}</td>
                    <td className="p-2">
                      <span className="block min-w-[14rem] [overflow-wrap:anywhere]">
                        {KIND_LABEL[f.kind]}: <span className="font-mono">{f.target}</span>
                      </span>
                    </td>
                    <td className="p-2">{f.status ?? (f.open ? "Not checked yet" : "Never checked")}</td>
                    <td className="p-2 whitespace-nowrap">{when(f.createdAt)}</td>
                    <td className="p-2">
                      {f.open
                        ? `Open${f.lastCheckedAt ? `, checked ${when(f.lastCheckedAt)}` : ""}`
                        : `Stopped ${when(f.closedAt)}${f.failures > 0 ? ` after ${count(f.failures, "failed send", "failed sends")}` : ""}`}
                    </td>
                  </tr>
                ))} />
        )}
      </div>{" "}
      {data.recentFailures.length > 0 ? (
        <div>
          <h3 className="font-heading text-lg font-bold">Newest failures</h3>{" "}
          <PagedList listClassName="mt-2 space-y-2" items={data.recentFailures} noun="failures" label="Newest failures" render={(e) => (
              <li key={`${e.at}-${e.operation}`} className="border-2 border-border bg-card p-3 text-sm">
                <span className="font-bold">{when(e.at)}</span> <span className="font-mono">{e.operation}</span>{" "}
                <span className="[overflow-wrap:anywhere]">{e.message}</span>
              </li>
            )} />
        </div>
      ) : null}
    </section>
  );
}
