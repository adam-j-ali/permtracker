/**
 * A naturalization case's one day ahead: the first day the person may file the N-400 (../../naturalization.ts), counted
 * by the public calculator's one rule (../calculators/naturalization.ts n400EarliestFiling, where the statute, the
 * regulation and the Policy Manual are quoted): 90 days before the fifth anniversary of "Resident since" on the green
 * card, or before the third on the three-year rule, where it also waits for three years married to a citizen. 8 CFR
 * 334.2(b): "An application for naturalization may be filed up to 90 days prior to the completion of the required
 * period of residence".
 *
 * It holds on an open naturalization case until the N-400 is filed (its receipt or its filing day saved), and only once
 * the day can be known safely (n400FirstDay). It's a day to act from, never one a person can miss: once it has passed
 * no list shows it as late, but the reminders name it before it comes, since the person files the N-400 themselves (as
 * an I-751 window's opening, ./i751Deadlines.ts).
 *
 * The central deadline list (extractActiveDeadlines) reads this, so the dashboard, the calendars, the reminders and the
 * weekly summary list the day by this name. The reminders and any calendar outside the app wait for their switch
 * (../../naturalization.ts n400RemindersOpen). Personal-only (../greenCard.ts PERSONAL_ONLY_FIELDS): never a second
 * reminder recipient, a firm's client view, the assistant or a public figure.
 *
 * The rule's facts live here, beside the list that reads them; the road, the case page and the Monday email read them
 * through ../../naturalization.ts.
 *
 * @module
 */

import { n400EarliestFiling, type N400EarlyFilingResult, type NaturalizationPath } from "../calculators/naturalization";
import type { GreenCardPath } from "../greenCard";

export const N400_DEADLINE_TYPES = ["n400_filing_opens"] as const;
export type N400DeadlineType = (typeof N400_DEADLINE_TYPES)[number];

/** What the date is called wherever it's listed: the dashboard, the calendars and the reminders. */
export const N400_DEADLINE_LABELS: Record<N400DeadlineType, string> = {
  n400_filing_opens: "N-400 filing opens",
};

/** What the date means, in one plain line: shown in the reminder and beside the date in the calendars. */
export const N400_DEADLINE_NOTES: Record<N400DeadlineType, string> = {
  n400_filing_opens: "This is the first day you can file your N-400. You can file it any day from then on.",
};

/** The opening the reminders name before it comes: the person files the N-400 themselves. */
export const N400_OPENINGS: ReadonlySet<N400DeadlineType> = new Set<N400DeadlineType>(["n400_filing_opens"]);

/** Whether a deadline type is a naturalization case's. */
export function isN400DeadlineType(type: string): type is N400DeadlineType {
  return (N400_DEADLINE_TYPES as readonly string[]).includes(type);
}

/**
 * The case's fields the day is drawn from: the N-400's receipt and filing day, "Resident since", the rule and its two
 * days, and the green card's own day on the case (the I-485's approval, or the entry on the immigrant visa), which
 * stands in for "Resident since" until it's typed.
 */
export const N400_INPUT_FIELDS = [
  "n400ReceiptNumber",
  "n400FilingDate",
  "residentSinceDate",
  "naturalizationPath",
  "n400MarriageDate",
  "n400SpouseCitizenDate",
  "greenCardPath",
  "i485ApprovalDate",
  "usEntryDate",
] as const;
export type N400InputField = (typeof N400_INPUT_FIELDS)[number];

/** Those fields as a list's rules read them: each present only when the case has it. */
export type N400Dates = Partial<Record<Exclude<N400InputField, "greenCardPath">, string>> & { greenCardPath?: GreenCardPath };
/** The same as a page's row holds them: an empty string or a null meaning none. */
export type N400LooseDates = Partial<Record<Exclude<N400InputField, "greenCardPath">, string | null>> & { greenCardPath?: GreenCardPath | null };

/** Each of those fields a naturalization case holds a value in; nothing for any other case, which reads as it did. */
export function n400FieldsOf(c: N400Facts & { caseBasis?: unknown }): N400Dates {
  if (c.caseBasis !== "n400") return {};
  const out: Record<string, unknown> = {};
  for (const field of N400_INPUT_FIELDS) {
    const value = get(c, field);
    if (typeof value === "string" && value !== "") out[field] = value;
  }
  return out as N400Dates;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A case, read for its naturalization facts: any object, its other fields ignored. */
export type N400Facts = object;
const get = (c: N400Facts, field: string): unknown => (c as Record<string, unknown>)[field];
const dayOf = (v: unknown): string | null => (typeof v === "string" && DAY.test(v) ? v : null);

/**
 * The day a green card case's card took effect, as PA-2016-03 says it generally does: its I-485's approval, or for a
 * case at the consulate the day the person entered the United States with the immigrant visa. Null when the case
 * holds neither.
 */
export function greenCardDay(c: N400Facts): string | null {
  return get(c, "greenCardPath") === "consular" ? dayOf(get(c, "usEntryDate")) : dayOf(get(c, "i485ApprovalDate"));
}

/** Where the "Resident since" day came from: the person's own entry from the card, or the green card's day on the case. */
export interface ResidentSince {
  day: string;
  from: "card" | "greenCard";
}

/** The day permanent residence began: the card's "Resident since" when typed, else the green card's day on the case. */
export function residentSinceOf(c: N400Facts): ResidentSince | null {
  const typed = dayOf(get(c, "residentSinceDate"));
  if (typed) return { day: typed, from: "card" };
  const day = greenCardDay(c);
  return day ? { day, from: "greenCard" } : null;
}

/** The N-400 is filed: its receipt or its filing day is saved. */
export function n400Filed(c: N400Facts): boolean {
  const receipt = get(c, "n400ReceiptNumber");
  return (typeof receipt === "string" && receipt.trim() !== "") || !!dayOf(get(c, "n400FilingDate"));
}

export interface N400FirstDay extends N400EarlyFilingResult {
  /** The rule the day is counted under; "five" when the case doesn't say (never earlier than the three-year day). */
  path: NaturalizationPath;
  /** The case didn't say which rule: the day is the five-year rule's. */
  pathAssumed: boolean;
  since: ResidentSince;
}

/**
 * The first day the person can file their N-400 (n400EarliestFiling), or null when it can't be known safely: no
 * "Resident since" day, or the three-year rule without both the wedding and the day the spouse became a citizen.
 */
export function n400FirstDay(c: N400Facts): N400FirstDay | null {
  const since = residentSinceOf(c);
  if (!since) return null;
  const three = get(c, "naturalizationPath") === "three";
  const marriedOn = dayOf(get(c, "n400MarriageDate"));
  const spouseCitizenSince = dayOf(get(c, "n400SpouseCitizenDate"));
  if (three && (!marriedOn || !spouseCitizenSince)) return null;
  try {
    const result = three
      ? n400EarliestFiling({ residentSince: since.day, path: "three", marriedOn: marriedOn!, spouseCitizenSince: spouseCitizenSince! })
      : n400EarliestFiling({ residentSince: since.day, path: "five" });
    return { ...result, path: three ? "three" : "five", pathAssumed: !three && get(c, "naturalizationPath") !== "five", since };
  } catch {
    // A saved day that isn't a real calendar day dates nothing.
    return null;
  }
}

/** The day a kind falls on for the case, or undefined while it can't be known. */
export function n400DeadlineDate(_type: N400DeadlineType, c: N400Facts): string | undefined {
  return n400FirstDay(c)?.earliest;
}
