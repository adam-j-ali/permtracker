import type { AlertKind, GrowthDay, VisitFrom } from "@convex/lib/growthShape";
import type { ChartMetric, Compared, Grain, SpanChange } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { formatMonth, formatMonthDay } from "@/lib/dolFormat";

export const METRIC: Record<ChartMetric, { label: string; unit: string }> = {
  accounts: { label: "Accounts", unit: "accounts" },
  cases: { label: "Cases", unit: "cases" },
  alerts: { label: "Alerts", unit: "alerts confirmed" },
  views: { label: "Page views", unit: "page views" },
  lookups: { label: "Case lookups", unit: "case lookups" },
  receipts: { label: "Receipt lookups", unit: "receipt lookups" },
  typed: { label: "New receipts", unit: "receipts typed for the first time" },
  blocks: { label: "Blocks asked for", unit: "receipt blocks somebody asked us to check" },
};

export const ALERT_KIND: Record<AlertKind, string> = {
  case: "Case status",
  receipt: "Receipt",
  block: "Receipt block",
  employer: "Employer",
  bulletin: "Visa bulletin",
  queue: "DOL reaches your month",
  month: "USCIS reaches your month",
  posted: "USCIS's posted time",
  policy: "Policy changes",
  news: "Product news",
  newsletter: "Weekly digest",
  telegram: "Telegram",
  browser: "Phone or browser",
};

export const VISIT_FROM: Record<VisitFrom, string> = {
  google: "Google",
  direct: "Typed or bookmarked",
  ai: "AI assistants",
  social: "Social",
  search: "Other search",
  other: "Other sites",
};

/** "12 of every 100", or "for every 100" when this step is bigger than the one it follows. */
export function perHundred(n: number, of: number): string {
  const share = Math.round((n / of) * 100);
  return `${share === 0 && n > 0 ? "under 1" : formatInt(share)} ${n > of ? "for" : "of"} every 100`;
}

export type Direction = "up" | "down" | "same" | "none";

/** "4 more than yesterday by this time", and which way that points. */
export function changeWords(c: Compared, than: string, unit: string): { words: string; direction: Direction } {
  if (c.before === null) return { words: `Nothing to compare with ${than} yet`, direction: "none" };
  const d = c.now - c.before;
  if (d === 0) return { words: `The same as ${than} ${unit}`, direction: "same" };
  return { words: `${formatInt(Math.abs(d))} ${d > 0 ? "more" : "fewer"} than ${than} ${unit}`, direction: d > 0 ? "up" : "down" };
}

/** "591 in these 30 days, 8 more than the 30 days before", and which way that points; null when nothing was counted. */
export function spanWords(span: SpanChange, grain: Grain): { words: string; direction: Direction } | null {
  if (span.total === null) return null;
  const one = span.length === 1;
  const here = one ? `this ${grain}` : `these ${span.length} ${grain}s`;
  const there = one ? `the ${grain} before` : `the ${span.length} ${grain}s before`;
  const lead = `${formatInt(span.total)} ${span.whole ? "" : "counted "}in ${here}${span.toYesterday ? " to yesterday" : ""}`;
  if (!span.compared) return { words: lead, direction: "none" };
  const d = span.compared.now - span.compared.before;
  if (d === 0) return { words: `${lead}, the same as ${there}`, direction: "same" };
  return { words: `${lead}, ${formatInt(Math.abs(d))} ${d > 0 ? "more" : "fewer"} than ${there}`, direction: d > 0 ? "up" : "down" };
}

/** A column's name: a day, the week that starts on a day, or a month. */
export function periodName(start: string, grain: Grain): string {
  if (grain === "month") return formatMonth(start.slice(0, 7)) ?? start;
  const day = formatMonthDay(start) ?? start;
  return grain === "week" ? `Week of ${day}` : day;
}

/** A kind's name inside a sentence: "case status", but "DOL reaches your month" and "Telegram" as they are. */
const inLine = (label: string) => (label === "Telegram" || !/^[A-Z][a-z]/.test(label) ? label : label[0]!.toLowerCase() + label.slice(1));

/** Who or what today's figure is made of, in one line; empty when today has none. */
export function todayMadeOf(key: "accounts" | "cases" | "alerts", row: GrowthDay | undefined): string {
  if (!row || row[key].all === 0) return "";
  if (key === "accounts") {
    const { practice, waiting, other, unsaid } = row.accounts;
    return [
      [practice, "attorney side"],
      [waiting, "waiting"],
      [other + unsaid, "other"],
    ]
      .filter(([n]) => (n as number) > 0)
      .map(([n, name]) => `${formatInt(n as number)} ${name}`)
      .join(", ");
  }
  if (key === "cases") return `from ${formatInt(row.cases.people)} ${row.cases.people === 1 ? "person" : "people"}`;
  const top = (Object.entries(row.alerts.byKind) as Array<[AlertKind, number]>).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).slice(0, 2);
  const named = top.map(([kind, n]) => `${formatInt(n)} ${inLine(ALERT_KIND[kind])}`).join(", ");
  const more = row.alerts.all - top.reduce((sum, [, n]) => sum + n, 0);
  return more > 0 ? `${named} + ${formatInt(more)} more` : named;
}
