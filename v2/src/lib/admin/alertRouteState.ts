/**
 * Each alert kind's latest state for the admin page's list of where every alert goes, from what's already recorded
 * (convex/alertState.ts): the outside watch's row, the newest recorded error of each kind, and the newest morning
 * report's sections. Pure, for the test.
 */
import type { AlertRoute } from "@convex/lib/alertRoutes";
import { dayLabel } from "@convex/lib/dailyReportCompose";
import { stamp } from "@convex/lib/phonePush";
import { routeOfReason } from "@convex/lib/serverWatch";

export interface AlertLatest {
  watch: { down: boolean; since: number; reason: string; blips: number[] } | null;
  /** The followed receipts' own row; absent from an answer read before it was watched. */
  receipts?: AlertLatest["watch"];
  errors: { route: string; at: number; operation: string }[];
  report: { day: string; sections: { key: string; status: string; summary: string }[] } | null;
}

/** "on": it's happening now; "seen": it happened lately; "clear": nothing now. */
export type AlertTone = "on" | "seen" | "clear";

export interface AlertState {
  tone: AlertTone;
  text: string;
}

/** What a section's verdict in the morning report says about the kind it carries. */
const IN_REPORT: Partial<Record<string, { tone: AlertTone; word: string }>> = {
  fail: { tone: "seen", word: "Failing" },
  warn: { tone: "seen", word: "Watch" },
  ok: { tone: "clear", word: "Fine" },
};

/** Null when nothing is recorded about the kind. */
export function alertState(route: AlertRoute, latest: AlertLatest): AlertState | null {
  const watch = route.id === "watch.receipts" ? (latest.receipts ?? null) : latest.watch;
  if (route.id === "watch.blip") {
    if (!watch) return null;
    const n = watch.blips.length;
    return n === 0
      ? { tone: "clear", text: "None in the last day." }
      : { tone: "seen", text: `${n === 1 ? "Once" : `${n} times`} in the last day, the newest ${stamp(Math.max(...watch.blips))}.` };
  }
  if (route.runs === "watch") {
    if (!watch) return null;
    return watch.down && routeOfReason(watch.reason) === route.id
      ? { tone: "on", text: `On since ${stamp(watch.since)}: ${watch.reason}.` }
      : { tone: "clear", text: "Clear at the last check." };
  }
  if (route.runs === "errors") {
    const e = latest.errors.find((x) => x.route === route.id);
    return e
      ? { tone: "seen", text: `Last ${stamp(e.at)}: ${e.operation}.` }
      : { tone: "clear", text: "None among the newest recorded errors." };
  }
  const section = route.section ? latest.report?.sections.find((s) => s.key === route.section) : undefined;
  const said = section && IN_REPORT[section.status];
  if (!said || !latest.report) return null;
  return { tone: said.tone, text: `${said.word} in the ${dayLabel(latest.report.day)} report: ${section.summary}` };
}
