"use client";

/**
 * The assistant's tools over the last 30 days: how often each was called, how many calls failed and how many the
 * person turned down (convex/chatToolCounts.ts). Counts only, never whose chat or what was asked.
 */

import type { FunctionReturnType } from "convex/server";

import type { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { formatShareOf } from "@convex/lib/format";
import { formatInt } from "@/lib/format";
import { ScrollBox } from "@/components/ui/scroll-box";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD_TITLE } from "@/lib/pageTitle";

export type ChatToolCounts = FunctionReturnType<typeof api.chatToolCounts.forAdmin>;

/** "lookupDolCase" to "Lookup dol case": the tool's own name, so it can be found in the code. */
const label = (tool: string) => {
  const words = tool.replace(/([A-Z])/g, " $1").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function ChatToolsPanel({ data }: { data: ChatToolCounts | undefined }) {
  if (data === undefined) return <Skeleton className="h-48" />;
  const called = data.rows.reduce((n, r) => n + r.called, 0);
  const failed = data.rows.reduce((n, r) => n + r.failed, 0);
  return (
    <section aria-labelledby="chat-tools-h" className="space-y-3">
      <h2 id="chat-tools-h" className={CARD_TITLE}>
        Assistant tools
      </h2>{" "}
      <p className="text-base text-muted-foreground">
        {`${formatInt(called)} ${called === 1 ? "call" : "calls"} since ${longDate(data.since) ?? data.since}, ${formatInt(failed)} failed. Counts only, never whose chat or what was asked.`}
      </p>{" "}
      {data.rows.length > 0 ? (
        <ScrollBox label="Assistant tools">
          <table className="pin-first w-full min-w-[32rem] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b-2 border-border">
                <th scope="col" className="py-2 pr-3 font-bold">{"Tool "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold">{"Called "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold">{"Failed "}</th>
                <th scope="col" className="py-2 pr-3 text-right font-bold">{"Share failed "}</th>
                <th scope="col" className="py-2 text-right font-bold">{"Turned down "}</th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={r.tool} className="border-b border-border/40">
                  <th scope="row" className="py-2 pr-3 font-normal">{`${label(r.tool)} `}</th>
                  <td className="py-2 pr-3 text-right tabular-nums">{`${formatInt(r.called)} `}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{`${formatInt(r.failed)} `}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{`${r.called > 0 ? formatShareOf(r.failed, r.called) : ""} `}</td>
                  <td className="py-2 text-right tabular-nums">{`${formatInt(r.declined)} `}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollBox>
      ) : null}
    </section>
  );
}
