"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { CaretRightIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { NOBODY } from "@convex/lib/team";
import { useTeamPeople } from "@/hooks/useTeamPeople";
import { pushWithProgress } from "@/lib/navigationProgress";
import { toast } from "@/lib/toast";
import { WidgetHeader, WIDGET_LIST } from "./widget-primitives";

/**
 * Who has what: each person on the team with their open cases as a bar, what's late and what's due this week. A row opens
 * the case list showing that person's. Nothing until a colleague has joined.
 */
export function TeamLoad() {
  const router = useRouter();
  const load = useQuery(api.teamCases.load, {});
  const me = useTeamPeople()?.me;
  const show = useMutation(api.teamCases.show);
  if (!load) return null;
  const most = Math.max(1, ...load.rows.map((r) => r.open));

  const open = async (who: (typeof load.rows)[number]["id"]) => {
    try {
      await show({ who: who ?? NOBODY });
      pushWithProgress(router, "/cases");
    } catch {
      toast.error("Couldn't open those cases. Try again.");
    }
  };

  return (
    <section aria-labelledby="team-load">
      <WidgetHeader id="team-load" title="Who has what" />
      <ul className={WIDGET_LIST}>
        {load.rows.map((r) => {
          const name = r.id === null ? "Nobody yet" : r.id === me ? "You" : r.name;
          return (
            <li key={r.id ?? NOBODY}>
              <button
                type="button"
                onClick={() => void open(r.id)}
                className="group grid min-h-14 w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:flex sm:gap-x-6"
              >
                <span className="min-w-0 font-semibold [overflow-wrap:anywhere] sm:flex-[1_1_12rem] group-hover:text-primary-text" data-private={r.id !== null || undefined}>
                  {name}
                </span>{" "}
                <span className="order-last col-span-2 flex min-w-0 items-center gap-3 sm:order-none sm:flex-[2_1_14rem]">
                  <span aria-hidden="true" className="h-4 min-w-0 flex-1 bg-tint">
                    <span className="block h-full bg-chart-blue" style={{ width: `${(100 * r.open) / most}%` }} />
                  </span>{" "}
                  <span className="shrink-0 tabular-nums">{`${r.open} open`}</span>
                </span>{" "}
                <span className="flex shrink-0 items-center gap-3 text-sm sm:gap-4 tabular-nums sm:min-w-52 sm:justify-end">
                  {r.late > 0 ? <span className="font-semibold text-destructive">{`${r.late} late`}</span> : null}{" "}
                  {r.thisWeek > 0 ? <span className="font-semibold text-data-warn-ink">{`${r.thisWeek} this week`}</span> : null}{" "}
                  <CaretRightIcon aria-hidden="true" className="size-4 text-muted-foreground" />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
