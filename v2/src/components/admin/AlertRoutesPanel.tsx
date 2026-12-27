"use client";

/**
 * The admin page's list of where every alert goes, from the one routing list (scripts/data/alert_routes.json): what's
 * on now or happened lately first (convex/alertState.ts), then every kind under its channel, loudest first.
 */

import { useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { ALERT_ROUTES, CHANNEL_ORDER, CHANNEL_WORDS, RUNS_WORDS, type AlertRoute } from "@convex/lib/alertRoutes";
import { type AlertState, type AlertTone, alertState } from "@/lib/admin/alertRouteState";
import { FoldCaret } from "@/components/data/Fold";
import { Skeleton } from "@/components/ui/skeleton";
import { CARD_TITLE } from "@/lib/pageTitle";

const TONE: Record<AlertTone, string> = { on: "font-bold text-data-bad-ink", seen: "text-data-warn-ink", clear: "text-foreground" };

type Row = { route: AlertRoute; state: AlertState | null };

function RouteRow({ route, state }: Row) {
  return (
    <li className="px-4 py-3">
      <p className="text-base font-bold [overflow-wrap:anywhere]">{route.what}</p>{" "}
      {state ? <p className={`text-sm [overflow-wrap:anywhere] ${TONE[state.tone]}`}>{state.text}</p> : null}{" "}
      <p className="text-sm text-muted-foreground">{`${RUNS_WORDS[route.runs] ?? route.runs}. ${route.repeat}`}</p>
    </li>
  );
}

export function AlertRoutesPanel() {
  const latest = useQuery(api.alertState.latest);
  if (latest === undefined) return <Skeleton className="h-96" />;
  const rows: Row[] = ALERT_ROUTES.map((route) => ({ route, state: alertState(route, latest) }));
  // A kind the morning report carries is already told above, in the report itself.
  const lately = rows.filter(({ route, state }) => !route.section && (state?.tone === "on" || state?.tone === "seen"));

  return (
    <section aria-labelledby="alert-routes-h" className="border-2 border-border bg-card shadow-hard">
      <div className="p-5 sm:p-6">
        <h2 id="alert-routes-h" className={CARD_TITLE}>
          Where each alert goes
        </h2>{" "}
        <p className="mt-2 text-base text-muted-foreground">
          One list decides it for the server, Convex, the morning report, the ingest check and the site audit. Change a
          kind&apos;s channel in scripts/data/alert_routes.json.
        </p>
      </div>{" "}
      {lately.length > 0 ? (
        <div className="border-t-2 border-border">
          <h3 className="px-4 pt-4 font-heading text-lg font-bold">On now or lately</h3>{" "}
          <ul className="divide-y divide-border">
            {lately.map((row) => (
              <RouteRow key={row.route.id} {...row} />
            ))}
          </ul>
        </div>
      ) : null}{" "}
      {CHANNEL_ORDER.map((channel) => {
        const kinds = rows.filter((r) => r.route.channel === channel);
        return kinds.length === 0 ? null : (
          <details key={channel} className="group/fold border-t-2 border-border">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
              <h3 className="min-w-0 font-heading text-lg font-bold">
                {CHANNEL_WORDS[channel]} <span className="font-normal tabular-nums text-muted-foreground">{kinds.length}</span>
              </h3>{" "}
              <FoldCaret />
            </summary>{" "}
            <ul className="divide-y divide-border border-t border-border">
              {kinds.map((row) => (
                <RouteRow key={row.route.id} {...row} />
              ))}
            </ul>
          </details>
        );
      })}
    </section>
  );
}
