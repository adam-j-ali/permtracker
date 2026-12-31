/**
 * Every step, place by place, as the hourly build stores it (scripts/lib_reported_summary.py step_places), and the
 * packed shape the picker's table takes: a place is named once and each row points at it, since a step's rows repeat
 * the same hundred places.
 */
import { postNameFromSlug } from "@convex/lib/consularReport";

import reported from "../../scripts/data/reported_steps.json";
import { SEARCH_PATH } from "./search/paths";
import { officeByCode, officeHref } from "./uscisOffices";

export interface PlaceRow {
  kind: "office" | "center" | "post";
  code: string;
  /** Cases behind the figure, or, under the floor, in the last 12 months. */
  n: number;
  /** The middle wait and the days nine in ten took or less; null under the floor. */
  median: number | null;
  /** The average, from the build's floor for it; absent in a figure stored before. */
  mean?: number | null;
  p90: number | null;
  /** The days the figure was counted over; null under the floor. */
  windowDays?: number | null;
  /** Began the step and report no end; absent under 5. */
  open?: number;
}

export interface PlacedStep {
  id: string;
  label: string;
  places: PlaceRow[];
}

/** A step no place could be listed for, with how many finished it anywhere in the last 12 months. */
export interface ThinStep {
  id: string;
  label: string;
  n: number;
}

export interface StepPlaces {
  today: string;
  employment: PlacedStep[];
  family: PlacedStep[];
  /** Absent in a figure stored before the build named them. */
  thin?: { employment: ThinStep[]; family: ThinStep[] };
}

export function parseStepPlaces(body: string | null | undefined): StepPlaces | null {
  if (!body) return null;
  try {
    const d = JSON.parse(body) as StepPlaces;
    return typeof d?.today === "string" && Array.isArray(d.employment) && Array.isArray(d.family) ? d : null;
  } catch {
    return null;
  }
}

/** One step's stored figure at one place, as a case's card and the assistant read it. */
export interface StepAt {
  id: string;
  label: string;
  n: number;
  median: number | null;
  p90: number | null;
  windowDays: number | null;
  /** Began the step and report no end; absent under 5. */
  open?: number;
}

/**
 * Every step people reported at one place, from the stored figures. A consulate's are kept over every visa category, so
 * they're read from the one list whatever the case's basis.
 */
export function stepsAt(data: StepPlaces, place: { kind: PlaceRow["kind"]; code: string }, basis: "employment" | "family"): StepAt[] {
  return data[place.kind === "post" ? "employment" : basis].flatMap(({ id, label, places }) =>
    places
      .filter((p) => p.kind === place.kind && p.code === place.code)
      .map((p) => ({ id, label, n: p.n, median: p.median, p90: p.p90, windowDays: p.windowDays ?? null, open: p.open })),
  );
}

/** What /api/place-steps answers with no time frame picked: one place's stored figures. */
export interface PlaceStanding {
  today: string;
  steps: StepAt[];
}

/** A place as an address names it: "office:SFR", "center:NSC", "post:mumbai"; null for anything else. */
export function placeFromKey(key: string): { kind: PlaceRow["kind"]; code: string } | null {
  const [kind, code = "", ...rest] = key.slice(0, 130).split(":");
  if (rest.length) return null;
  if (kind === "office" || kind === "center") return /^[A-Z]{3}$/.test(code) ? { kind, code } : null;
  return kind === "post" && /^[a-z0-9][a-z0-9-]{0,119}$/.test(code) ? { kind, code } : null;
}

export interface PlaceName {
  name: string;
  href: string | null;
  kind: PlaceRow["kind"];
}

const ALSO_CALLED: Readonly<Record<string, Readonly<Record<string, string>>>> = reported.alsoCalled;

/** The same step in the master search, by place, where it also takes a category, a country, a month and the rest. */
export function stepSearchHref(key: string, kind: PlaceRow["kind"]): string {
  const [basis, id] = key.split(":") as [string, string];
  const set = "reported-steps";
  const q = new URLSearchParams({ programs: set, [`${set}.by`]: kind === "post" ? "consulate" : kind });
  for (const [field, v] of Object.entries(ALSO_CALLED[id] ?? { step: id })) q.set(`${set}.${field}`, v);
  if (kind !== "post") q.set(`${set}.kind`, basis);
  return `${SEARCH_PATH}?${q}`;
}

/** One step's choice: its rows as [place index, people, middle wait, 9 in 10, average, still waiting]. */
export interface PickedStep {
  key: string;
  label: string;
  rows: [number, number, number | null, number | null, (number | null)?, (number | null)?][];
  /** The same step in the master search. */
  search: string;
}

export interface PackedStepPlaces {
  places: PlaceName[];
  steps: PickedStep[];
  thin: { label: string; n: number }[];
}

/** The centers reports can name; USCIS's own list calls Texas "SSC", so these carry their names here. */
const CENTER_NAMES: Readonly<Record<string, string>> = { NSC: "Nebraska Service Center", TSC: "Texas Service Center" };

export function placeName(kind: PlaceRow["kind"], code: string): PlaceName {
  if (kind === "post") return { name: postNameFromSlug(code), href: `/consular-posts/${code}`, kind };
  if (kind === "center") return { name: CENTER_NAMES[code] ?? code, href: "/uscis-processing-times/i-140#service-centers", kind };
  const office = officeByCode(code);
  if (!office) return { name: code, href: null, kind };
  return { name: office.state ? `${office.name}, ${office.state}` : office.name, href: officeHref(code), kind };
}

/**
 * The steps to offer and their rows, packed. `ids` keeps a form's page to its own steps (in that order); `basis` to one
 * of the two, which are never set against each other. A step where no place has a middle wait isn't offered. Null when
 * no step is left.
 */
export function packStepPlaces(data: StepPlaces, ids?: readonly string[], basis?: "employment" | "family"): PackedStepPlaces | null {
  const places: PlaceName[] = [];
  const at = new Map<string, number>();
  const steps: PickedStep[] = [];
  const thin: PackedStepPlaces["thin"] = [];
  const named = (b: string, label: string) => (b === "family" && !basis ? `${label} (family-based)` : label);
  for (const b of basis ? [basis] : (["employment", "family"] as const)) {
    const listed = ids ? ids.flatMap((id) => data[b].find((s) => s.id === id) ?? []) : data[b];
    const found = listed.filter((s) => s.places.some((p) => p.median !== null));
    for (const s of found) {
      const rows: PickedStep["rows"] = s.places.map((p) => {
        const key = `${p.kind}:${p.code}`;
        let i = at.get(key);
        if (i === undefined) {
          i = places.push(placeName(p.kind, p.code)) - 1;
          at.set(key, i);
        }
        return [i, p.n, p.median, p.p90, p.mean ?? null, p.open ?? null];
      });
      steps.push({ key: `${b}:${s.id}`, label: named(b, s.label), rows, search: stepSearchHref(`${b}:${s.id}`, s.places[0]?.kind ?? "office") });
    }
    const unplaced = data.thin?.[b] ?? [];
    for (const s of ids ? ids.flatMap((id) => unplaced.find((t) => t.id === id) ?? []) : unplaced) {
      thin.push({ label: named(b, s.label), n: s.n });
    }
  }
  return steps.length ? { places, steps, thin } : null;
}
