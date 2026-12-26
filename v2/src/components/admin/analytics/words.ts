import type { AlertKind, VisitFrom } from "@convex/lib/growthShape";
import type { ChartMetric, Compared, Grain } from "@/lib/admin/growth";
import { formatInt } from "@/lib/format";
import { formatMonth, formatMonthDay } from "@/lib/dolFormat";

export const METRIC: Record<ChartMetric, { label: string; unit: string }> = {
  accounts: { label: "Accounts", unit: "accounts" },
  cases: { label: "Cases", unit: "cases" },
  alerts: { label: "Alerts", unit: "alerts confirmed" },
  views: { label: "Page views", unit: "page views" },
  lookups: { label: "Case lookups", unit: "case lookups" },
  receipts: { label: "Receipt lookups", unit: "receipt lookups" },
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

export type Direction = "up" | "down" | "same" | "none";

/** "4 more than yesterday by this time", and which way that points. */
export function changeWords(c: Compared, than: string, unit: string): { words: string; direction: Direction } {
  if (c.before === null) return { words: `Nothing to compare with ${than} yet`, direction: "none" };
  const d = c.now - c.before;
  if (d === 0) return { words: `The same as ${than} ${unit}`, direction: "same" };
  return { words: `${formatInt(Math.abs(d))} ${d > 0 ? "more" : "fewer"} than ${than} ${unit}`, direction: d > 0 ? "up" : "down" };
}

/** A column's name: a day, the week that starts on a day, or a month. */
export function periodName(start: string, grain: Grain): string {
  if (grain === "month") return formatMonth(start.slice(0, 7)) ?? start;
  const day = formatMonthDay(start) ?? start;
  return grain === "week" ? `Week of ${day}` : day;
}
