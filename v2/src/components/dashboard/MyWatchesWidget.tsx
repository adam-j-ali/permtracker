"use client";

/**
 * The email alerts sent to the account's own address, on the dashboard: the case status alerts, the receipt alerts,
 * the bulletin alerts (a case's own bulletin line among them), the queue alerts and the employer follows a person set
 * up, each with its own stop. Someone waiting on their own case keeps their watches here rather than in a list
 * they'd have to find in Settings.
 *
 * The rows come from emailPrefs.mine, which reads the account's proved address and nothing a page names, and a stop
 * goes through emailPrefs.turnOffMine, which never touches a row of another address. The rows and their wording are
 * the ones Settings and the emailed preferences page use (subscriptionRows), so an alert reads the same everywhere.
 * The digests and product news stay in Settings, which the heading links.
 *
 * Nothing shows while it loads, for an unproved address, or when the address has no live alert: most accounts that
 * file cases have none, and an empty box would sit on every one of their dashboards.
 */

import { useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import { BoldPicture } from "@/components/ui/bold-picture";
import { Button } from "@/components/ui/button";
import { alertPicture } from "@/lib/dayPictures";
import { toast } from "@/lib/toast";
import { MAIL_KINDS, NOTIFICATION_SETTINGS_PATH, subscriptionRows, type SubscriptionRow } from "@/lib/mailKinds";
import { WIDGET_CONTAINER_CLASSES, WidgetHeader, WidgetLink } from "./widget-primitives";
import { PagedList } from "@/components/ui/paged-list";
import { SavedFactAsk } from "@/components/cases/detail/SavedFactAsk";

const rowKey = (row: SubscriptionRow) => `${row.kind}:${row.id ?? ""}`;

/** The list itself, given its rows: what the dashboard draws, and what a preview draws from sample rows. */
export function MyWatchesView({
  rows,
  busy,
  onStop,
  children,
}: {
  rows: readonly SubscriptionRow[];
  /** The row whose stop is saving, by rowKey. */
  busy: string | null;
  onStop: (row: SubscriptionRow) => void;
  /** Under the list. */
  children?: ReactNode;
}): ReactNode {
  return (
    <section id="my-alerts" aria-labelledby="my-alerts-title" className={WIDGET_CONTAINER_CLASSES}>
      <WidgetHeader
        id="my-alerts-title"
        title="Your email alerts"
        count={rows.length}
        action={<WidgetLink href={NOTIFICATION_SETTINGS_PATH}>All your email</WidgetLink>}
      />
      <PagedList listClassName="divide-y divide-border px-5" items={rows} noun="follows" label="Your follows" render={(row) => {
          const key = rowKey(row);
          const one = MAIL_KINDS[row.kind].one;
          return (
            <li key={key} className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-3">
              <BoldPicture name={alertPicture(row.kind)} framed className="w-12 shrink-0 p-0.5 sm:w-14" />{" "}
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{one}</p>{" "}
                <p
                  className={`break-words text-sm text-muted-foreground ${row.isCaseNumber ? "font-mono" : ""}`}
                  // A case or receipt number, or an employer followed: the privacy mask blurs it.
                  data-private={row.isCaseNumber || row.kind === "employer" || undefined}
                >
                  {row.detail}
                </p>
                {row.note ? <p className="text-sm text-muted-foreground">{row.note}</p> : null}
              </div>{" "}
              <Button
                variant="outline"
                size="sm"
                className="min-h-11"
                loading={busy === key}
                disabled={busy !== null}
                aria-label={`Stop the ${one.toLowerCase()} for ${row.detail}`}
                onClick={() => onStop(row)}
              >
                Stop
              </Button>
            </li>
          );
        }} />
      {children}
    </section>
  );
}

export default function MyWatchesWidget(): ReactNode {
  const state = useQuery(api.emailPrefs.mine);
  const turnOff = useMutation(api.emailPrefs.turnOffMine);
  const [busy, setBusy] = useState<string | null>(null);

  if (!state) return null;
  const rows = subscriptionRows(state).alerts;
  if (rows.length === 0) return null;

  const stop = async (row: SubscriptionRow) => {
    setBusy(rowKey(row));
    try {
      await turnOff({ kind: row.kind, id: row.id });
      toast(`${MAIL_KINDS[row.kind].one} stopped`, { description: row.detail });
    } catch {
      toast.error("That didn't save. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <MyWatchesView rows={rows} busy={busy} onStop={stop}>
      {/* Asked only where the answer would show: someone who follows an employer and takes the Monday email. */}
      {state.weeklyDigest && rows.some((r) => r.kind === "employer") ? <SavedFactAsk uses={["employerWeek"]} className="mx-5 mb-5" /> : null}
    </MyWatchesView>
  );
}
