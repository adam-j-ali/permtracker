/**
 * Which USCIS field offices and asylum offices serve a state, from USCIS's own list of ZIP codes
 * (uscisServiceAreas.json, written by scripts/build_uscis_service_areas.py). Server pages only: the file is too big
 * for a reader's browser.
 */
import AREAS from "./uscisServiceAreas.json";
import { ASYLUM_OFFICES } from "@/lib/asylumOffices";
import { officeByCode } from "@/lib/uscisOffices";

export const SERVICE_AREAS_AS_OF: string = AREAS.asOf;
export const SERVICE_AREAS_SOURCE: string = AREAS.page;

const OFFICES: Readonly<Record<string, { name: string; city: string; state: string }>> = AREAS.offices;
const STATES: Readonly<Record<string, { offices: { code: string; counties: string[]; parts: string[] }[]; asylum: string[] }>> = AREAS.states;

export interface ServingOffice {
  code: string;
  /** As the site names it, or USCIS's name for an office the quarterly file doesn't list. */
  name: string;
  city: string;
  /** The two-letter code of the state the office sits in. */
  in: string;
  /** Counties it serves all of, and counties it shares with another office, by ZIP code. */
  counties: readonly string[];
  parts: readonly string[];
}

/** An office the site has no page for, as USCIS names it: "Casper, WY". */
export function officeHeld(code: string): string {
  const held = OFFICES[code]!;
  return `${held.name}, ${held.state}`;
}

export function servingOffices(state: string): ServingOffice[] {
  return (STATES[state]?.offices ?? []).map(({ code, counties, parts }) => {
    const held = OFFICES[code]!;
    return { code, name: officeByCode(code)?.name ?? held.name, city: held.city, in: held.state, counties, parts };
  });
}

/** The asylum offices whose ZIP codes are in the state, the one covering the most first. */
export function asylumOfficesFor(state: string): (typeof ASYLUM_OFFICES)[number][] {
  return (STATES[state]?.asylum ?? []).flatMap((id) => ASYLUM_OFFICES.find((o) => o.id === id) ?? []);
}

/** What USCIS's county column holds there, as its words go after a number. */
export function countyWords(state: string, n: number): string {
  const [one, many] = COUNTY_WORDS[state] ?? ["county", "counties"];
  return n === 1 ? one : many;
}

const COUNTY_WORDS: Readonly<Record<string, readonly [string, string]>> = {
  LA: ["parish", "parishes"],
  PR: ["municipality", "municipalities"],
  AK: ["borough or census area", "boroughs and census areas"],
  VI: ["island", "islands"],
  VA: ["county or city", "counties and cities"],
};
