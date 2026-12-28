/**
 * Where a reported case is handled and whether it was premium, as filters over people's reports (Dec 22 2026): a place
 * is the USCIS office or the consulate the report names, found by any part of its name. No other case has them. On since
 * the server's table holds the columns (Dec 23 2026: `scripts/build_case_index.py --report-places`, then
 * `--family report`); a search naming a column that isn't there fails whole, so a rebuilt table needs them too.
 */
export const REPORT_PLACES_ON: boolean = true;

/** The service center a report names for its I-140. */
export const I140_CENTERS = { NSC: "Nebraska", TSC: "Texas" } as const;
export type I140Center = keyof typeof I140_CENTERS;
export const I140_CENTER_IDS = Object.keys(I140_CENTERS) as I140Center[];

export const PREMIUM_LABEL = { yes: "Premium processing", no: "No premium processing" } as const;
export type Premium = keyof typeof PREMIUM_LABEL;
export const PREMIUM_IDS = Object.keys(PREMIUM_LABEL) as Premium[];

/** A typed place: letters and the marks an office's or a consulate's name holds. */
export const PLACE_TEXT_MAX = 60;
export const PLACE_RE = new RegExp(`^[\\p{L} .,'()&-]{2,${PLACE_TEXT_MAX}}$`, "u");
