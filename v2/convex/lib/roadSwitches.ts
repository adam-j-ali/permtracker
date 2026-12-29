/**
 * The roads that stay closed until their Privacy Policy line is approved and live (a line ships with its feature, never
 * after it): Temporary Protected Status (TPS_ROAD), DACA (DACA_ROAD), naturalization (N400_ROAD), the person's own
 * O-1 (O1_ROAD), OPT (OPT_ROAD) and H-4 work permit (H4_ROAD), removing the conditions on a two-year green card (I751_ROAD), a K-1 fiancé(e)'s road (K1_ROAD) and any other USCIS form tracked alone (OTHER_ROAD). Each switch is a
 * Convex env var, set with `npx convex env set I751_ROAD on`; anything but "on" is off. While a road is off, nothing
 * offers it, and every save, pick and number refuses it (convex/myRoad.ts, convex/cases.ts); the pages ask
 * myRoad.openRoads.
 */
import {
  DACA_TEXT_FIELDS,
  H4_TEXT_FIELDS,
  I751_TEXT_FIELDS,
  K1_TEXT_FIELDS,
  N400_TEXT_FIELDS,
  OTHER_TEXT_FIELDS,
  O1_TEXT_FIELDS,
  OPT_TEXT_FIELDS,
  TPS_TEXT_FIELDS,
  type CaseBasis,
} from "./perm/greenCard";

export const SWITCHED_ROADS = {
  tps: { fields: TPS_TEXT_FIELDS, code: "TPS", closed: "Temporary Protected Status cases aren't open yet." },
  daca: { fields: DACA_TEXT_FIELDS, code: "DACA", closed: "DACA cases aren't open yet." },
  n400: { fields: N400_TEXT_FIELDS, code: "N400", closed: "Naturalization cases aren't open yet." },
  o1: { fields: O1_TEXT_FIELDS, code: "O1", closed: "O-1 cases aren't open yet." },
  opt: { fields: OPT_TEXT_FIELDS, code: "OPT", closed: "OPT cases aren't open yet." },
  i751: { fields: I751_TEXT_FIELDS, code: "I751", closed: "I-751 cases aren't open yet." },
  h4: { fields: H4_TEXT_FIELDS, code: "H4", closed: "H-4 work permit cases aren't open yet." },
  k1: { fields: K1_TEXT_FIELDS, code: "K1", closed: "K-1 cases aren't open yet." },
  other: { fields: OTHER_TEXT_FIELDS, code: "OTHER", closed: "Cases on another USCIS form aren't open yet." },
} as const satisfies Partial<Record<CaseBasis, { fields: readonly string[]; code: string; closed: string }>>;

export type SwitchedRoad = keyof typeof SWITCHED_ROADS;
export const SWITCHED: readonly SwitchedRoad[] = Object.keys(SWITCHED_ROADS) as SwitchedRoad[];

/** Every switched road, closed: what the pages assume until the server answers. */
export const ALL_CLOSED: Readonly<Record<SwitchedRoad, boolean>> = { tps: false, daca: false, n400: false, o1: false, opt: false, i751: false, h4: false, k1: false, other: false };

export function isSwitchedRoad(value: unknown): value is SwitchedRoad {
  return typeof value === "string" && value in SWITCHED_ROADS;
}

/** One switch's value: only "on" opens it. */
export function switchOn(value: string | undefined): boolean {
  return value === "on";
}

/** Which switched roads are open on this deployment. Read from its env vars; each named, never looked up by a string. */
export function openRoads(): Record<SwitchedRoad, boolean> {
  return {
    tps: switchOn(process.env.TPS_ROAD),
    daca: switchOn(process.env.DACA_ROAD),
    n400: switchOn(process.env.N400_ROAD),
    o1: switchOn(process.env.O1_ROAD),
    opt: switchOn(process.env.OPT_ROAD),
    i751: switchOn(process.env.I751_ROAD),
    h4: switchOn(process.env.H4_ROAD),
    k1: switchOn(process.env.K1_ROAD),
    other: switchOn(process.env.OTHER_ROAD),
  };
}

/** The words a pick, a start or a number of a closed road gets; null for an open road or one with no switch. */
export function closedRoadMessage(basis: unknown, open: Record<SwitchedRoad, boolean>): string | null {
  return isSwitchedRoad(basis) && !open[basis] ? SWITCHED_ROADS[basis].closed : null;
}

/**
 * Why a save can't keep what it sends, one line per closed road it touches: that road's kind, or any of its fields
 * with a value ("[V-DACA-01] daca: ..."). A clear (null or empty) or an absent field is always taken, so a save that
 * leaves them alone never fails on them.
 */
export function switchedDetailsRefused(sent: Record<string, unknown>, open: Record<SwitchedRoad, boolean>): string[] {
  return SWITCHED.flatMap((road) => {
    if (open[road]) return [];
    const { fields, code, closed } = SWITCHED_ROADS[road];
    const held = sent.caseBasis === road || fields.some((f) => typeof sent[f] === "string" && (sent[f] as string) !== "");
    return held ? [`[V-${code}-01] ${road}: ${closed}`] : [];
  });
}
