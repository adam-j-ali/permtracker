/**
 * Which shared timeline each kind of road fills, and the link that opens the share form on that road. ONE table: the
 * case page's "Share your timeline" (src/lib/caseTimelinePrefill.ts), the public form a link opens (ShareTimeline reads
 * `?road=`), the PERM case page's form, the alert emails and Telegram (alertNextSteps, telegramSend) all read it. A new
 * road kind is one row in SHARE_ROADS: the Record type fails the typecheck until it has one.
 *
 * A road's boxes follow from its row: the basis picks the petition (the I-140 or the I-130, `stepsFor`), and the path
 * (adjustment or consulate) picks the rest. Every share, from any page or message, is saved by one form
 * (src/components/community/ShareTimeline.tsx) through one route (convex/http.ts "/timeline/save", then
 * communityTimelines.save), so it lands in one table under the same automatic checks.
 *
 * A link carries the road kind alone (its basis and path), never a case number, a receipt number or a name.
 */

import { ASYLUM_TIMELINES_OPEN } from "./asylumTimeline";
import { ROUTES, type Basis, type RouteId } from "./communityTimeline";
import { openForms } from "./formTimeline";
import { caseBasisOf, greenCardPathOf, type CaseBasis, type GreenCardFields } from "./perm/greenCard";
import { isCaseType, type CaseType } from "./perm/workVisa";

/** A kind of road: the case's basis, or a work visa case's kind, which has no green card road. */
export type RoadKind = CaseBasis | Exclude<CaseType, "green-card">;

/** Why a road kind has no shared timeline. */
const PERSONAL = "A saved case of this kind fills no timeline by its road: its dates count only as the account's switch says (convex/lib/countedFacts.ts).";
const WORK_VISA = "A work visa case: the green card timelines hold none of its steps.";

/** Each road kind's shared timeline: the green card timelines on its basis, or none, with why. */
export const SHARE_ROADS: Readonly<Record<RoadKind, { basis: Basis } | { none: string }>> = {
  employment: { basis: "employment" },
  family: { basis: "family" },
  asylum: { none: PERSONAL },
  tps: { none: PERSONAL },
  daca: { none: PERSONAL },
  n400: { none: PERSONAL },
  o1: { none: PERSONAL },
  opt: { none: PERSONAL },
  i751: { none: PERSONAL },
  h4: { none: PERSONAL },
  k1: { none: PERSONAL },
  other: { none: PERSONAL },
  h1b: { none: WORK_VISA },
  h2a: { none: WORK_VISA },
  h2b: { none: WORK_VISA },
  cw1: { none: WORK_VISA },
};

/**
 * The road a shared timeline follows. `basis` sets the categories offered and the petition asked (null: the person
 * picks); `route` takes the place of the path question once known; `perm` marks a case that went through PERM (the
 * PERM case page): only the PERM categories, and every date asked up front.
 */
export interface TimelineRoad {
  route: RouteId | null;
  basis: Basis | null;
  perm?: boolean;
}

/** The road kind of a saved case. */
export function roadKindOf(c: { caseBasis?: CaseBasis | null; caseType?: unknown }): RoadKind {
  return isCaseType(c.caseType) && c.caseType !== "green-card" ? c.caseType : caseBasisOf(c);
}

/** A saved case's road for the shared timelines, or null for a road kind SHARE_ROADS gives none. */
export function timelineRoadOf(c: GreenCardFields & { caseType?: unknown }): TimelineRoad | null {
  const row = SHARE_ROADS[roadKindOf(c)];
  return "basis" in row ? { route: greenCardPathOf(c) ?? null, basis: row.basis } : null;
}

/** The link's address for the share form, which opens it. */
export const SHARE_PAGE = "/green-card-timelines";
export const SHARE_ANCHOR = "share";

/**
 * An asylum timeline, or a form shared on its own, is never filled from a saved case by its road, so SHARE_ROADS gives it none. A
 * person's own asylum case fills the form only with what they tick (src/components/cases/detail/AsylumTimelineShare.tsx).
 */
const bases = (): readonly Basis[] => ["employment", "family", ...(ASYLUM_TIMELINES_OPEN ? (["asylum"] as const) : []), ...openForms().map((f) => f.id)];
const ROUTE_IDS: readonly string[] = ROUTES.map((r) => r.id);

/** A road as the link's `road` value ("employment", "family-consular", "adjustment"), or "" for none. */
export function roadParam(road: TimelineRoad | null | undefined): string {
  return road ? [road.basis, road.route].filter(Boolean).join("-") : "";
}

/** The road a link's `road` value names, or null for a value this table doesn't know (the form then asks). */
export function roadFromParam(value: string | null | undefined): TimelineRoad | null {
  if (!value) return null;
  const road: TimelineRoad = { route: null, basis: null };
  for (const part of value.split("-")) {
    if ((bases() as readonly string[]).includes(part) && road.basis === null) road.basis = part as Basis;
    else if (ROUTE_IDS.includes(part) && road.route === null) road.route = part as RouteId;
    else return null;
  }
  return road;
}

/** The share form's link, on the road when one is known: "/green-card-timelines?road=employment#share". */
export function shareTimelineHref(road: TimelineRoad | null = null): string {
  const p = roadParam(road);
  return `${SHARE_PAGE}${p ? `?road=${p}` : ""}#${SHARE_ANCHOR}`;
}
