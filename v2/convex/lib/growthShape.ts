/** One Eastern day of the admin's Analytics tab. A figure nobody could read that day is null, never 0. */
export interface GrowthDay {
  day: string; // YYYY-MM-DD, Eastern
  accounts: { all: number; practice: number; waiting: number; other: number; unsaid: number; byHour: number[] };
  cases: { all: number; people: number; byHour: number[] };
  alerts: { all: number; asked: number; stopped: number; byKind: Partial<Record<AlertKind, number>>; byHour: number[] };
  visits: { views: number; people: number | null; lookups: number; receiptLookups: number; googleClicks: number | null; googleShown: number | null; from: Partial<Record<VisitFrom, number>> } | null;
  people: { active7: number; active30: number; quiet30: number; total: number } | null;
}
export type AlertKind = "case" | "receipt" | "block" | "employer" | "bulletin" | "queue" | "month" | "posted" | "policy" | "news" | "newsletter" | "telegram" | "browser";
export type VisitFrom = "google" | "direct" | "ai" | "social" | "search" | "other";
/** Accounts made in one week, and how many were still using the app that many days later. `null` = that many days haven't passed for the whole week. */
export interface JoinWeek { week: string; joined: number; practice: number; back1: number | null; back7: number | null; back30: number | null; withCase: number }
export interface Growth { now: number; days: GrowthDay[]; weeks: JoinWeek[] }
