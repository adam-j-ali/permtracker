/** What a person asked to be told about. */
export type AlertKind =
  | "case" | "receipt" | "block" | "employer" | "bulletin" | "queue" | "month" | "posted" | "policy" | "news" | "newsletter" | "telegram" | "browser";
/** Where a visit came from. */
export type VisitFrom = "google" | "direct" | "ai" | "social" | "search" | "other";

/** An alert form's steps, from coming into view to being sent. Confirming comes after, in `alerts.byKind`. */
export type AlertFormSteps = { seen: number; started: number; sent: number };

/** One Eastern day of the admin's Analytics tab. A figure nobody could read that day is null, never 0. */
export interface GrowthDay {
  /** YYYY-MM-DD, Eastern. */
  day: string;
  accounts: { all: number; practice: number; waiting: number; other: number; unsaid: number; byHour: number[] };
  cases: { all: number; people: number; byHour: number[] };
  alerts: { all: number; asked: number; stopped: number; byKind: Partial<Record<AlertKind, number>>; byHour: number[] };
  /** USCIS receipts typed into the lookup for the first time, and receipt blocks somebody asked us to check. */
  receipts: { typed: number; blocks: number } | null;
  visits: { views: number; lookups: number | null; receiptLookups: number | null; from: Partial<Record<VisitFrom, number>>; forms?: Partial<Record<AlertKind, AlertFormSteps>> } | null;
  people: { active7: number; active30: number; quiet30: number; total: number } | null;
}

/** Accounts made in one week (its Monday), and how many were still using the app that many days later; null until that many days have passed for all of them. */
export interface JoinWeek {
  week: string;
  joined: number;
  practice: number;
  back1: number | null;
  back7: number | null;
  back30: number | null;
  withCase: number;
}

export interface Growth {
  now: number;
  /** Oldest first; the last one is today so far. */
  days: GrowthDay[];
  weeks: JoinWeek[];
}
