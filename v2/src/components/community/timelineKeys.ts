/**
 * Where this browser keeps the edit key of each timeline it saved (timelineClient.ts says how the keys work), apart from
 * the calls that use one, so a page can tell whether to open the form without loading it.
 */
import { FORM_TIMELINES, isFormTimeline, type FormTimelineId } from "@convex/lib/formTimeline";

export const OWN = "pt-timeline-key";

/** What a timeline is: a green card one, or one of the kinds kept apart from them. */
export type TimelineKind = "green-card" | "asylum" | FormTimelineId;
export const kindOf = (category: string | null | undefined): TimelineKind => (category === "asylum" || isFormTimeline(category) ? category : "green-card");
export const APART_KINDS: readonly Exclude<TimelineKind, "green-card">[] = ["asylum", ...FORM_TIMELINES.map((f) => f.id)];

export const nameFor = (kind: TimelineKind): string => (kind === "green-card" ? OWN : `pt-${kind}-timeline-key`);
export const APART_NAMES: readonly string[] = APART_KINDS.map(nameFor);
export const forCase = (c: string) => `${OWN}:${c}`;

export const isEditKey = (k: unknown): k is string => typeof k === "string" && /^[0-9a-f]{64}$/.test(k);

export function read(name: string): string | null {
  try {
    const k = window.localStorage.getItem(name);
    return isEditKey(k) ? k : null;
  } catch {
    return null;
  }
}

/** The key kept for one case's page, if this browser saved a timeline there. */
export function caseKey(caseNumber: string): string | null {
  return read(forCase(caseNumber));
}

/**
 * This browser's own timeline key. A browser that saved one on a case's page before Nov 11 2026 holds it only
 * under that case, so the first such key is taken as its own.
 */
export function ownKey(): string | null {
  const own = read(OWN);
  if (own) return own;
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const name = window.localStorage.key(i);
      if (name?.startsWith(`${OWN}:`)) {
        const k = read(name);
        if (k) return k;
      }
    }
  } catch {
    // No storage: no saved key.
  }
  return null;
}

/** This browser's own key for one kind of timeline. */
export const kindKey = (kind: TimelineKind): string | null => (kind === "green-card" ? ownKey() : read(nameFor(kind)));
