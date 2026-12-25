/**
 * ICE detention figures as scripts/ingest_ice_detention.py stores them (perm_docs['ice_detention']): each month's
 * average daily population (people held on an average day) and average length of stay since October 2018, the people
 * held on the day ICE pulled its newest data, and each detention facility's figures for the newest fiscal year.
 * Totals only: ICE's workbooks name no person.
 */

export const ICE_DETENTION_PATH = "/ice-detention";

export interface IceMonth {
  /** YYYY-MM. */
  month: string;
  /** People held on an average day that month. */
  adp: number;
  /** The month ICE pulled the data in: an average over its first days only. */
  partial: boolean;
  adpIce?: number;
  adpCbp?: number;
  adpConvicted?: number;
  adpPending?: number;
  adpOther?: number;
  /** Average length of a stay that ended in the month, in days. */
  alos?: number;
  alosIce?: number;
  alosCbp?: number;
}

export interface IceHeld {
  ice?: number;
  cbp?: number;
  total?: number;
}

export interface IceFacility {
  name: string;
  city: string;
  state: string;
  /** ICE's field office area (ERO area of responsibility) code. */
  aor: string;
  /** ICE's own type code: IGSA, CDF, USMS IGA, DIGSA, SPC, STAGING and others. */
  type: string;
  holds: string | null;
  /** People held on an average day of the fiscal year. */
  adp: number;
  /** Average length of stay at the facility over the fiscal year, in days. */
  alos: number | null;
}

export interface IceDetentionDoc {
  read_on: string;
  source: string;
  files: { fy: number; url: string; pulled: string | null }[];
  fy: number;
  /** The day ICE pulled the newest data, YYYY-MM-DD. */
  pulled: string | null;
  months: IceMonth[];
  now: { total?: IceHeld; convicted?: IceHeld; pending?: IceHeld; other?: IceHeld } | null;
  facilities: IceFacility[];
}

/** ICE's facility type codes in plain words (ICE's own footnotes). */
export const FACILITY_TYPES: Record<string, string> = {
  IGSA: "Local jail under an agreement with ICE",
  "USMS IGA": "Jail shared with the US Marshals",
  "USMS CDF": "Marshals' contract facility",
  CDF: "Privately run contract facility",
  DIGSA: "Dedicated facility under an agreement with ICE",
  SPC: "ICE's own processing center",
  STAGING: "Staging facility",
  FAMILY: "Family residential center",
  "FAMILY STAGING": "Family staging center",
  BOP: "Federal prison",
  STATE: "State-run facility",
  OTHER: "Other",
};

export const facilityType = (code: string) => FACILITY_TYPES[code.trim().toUpperCase()] ?? code;

/** The newest month whose average covers the whole month. */
export function newestWholeMonth(doc: IceDetentionDoc): IceMonth | null {
  for (let i = doc.months.length - 1; i >= 0; i--) if (!doc.months[i]!.partial) return doc.months[i]!;
  return null;
}

/** The same month a year earlier, when the series has it. */
export function yearEarlier(doc: IceDetentionDoc, month: string): IceMonth | null {
  const [y, m] = month.split("-");
  const key = `${Number(y) - 1}-${m}`;
  return doc.months.find((x) => x.month === key) ?? null;
}

/** The largest month in the series. */
export function peakMonth(doc: IceDetentionDoc): IceMonth | null {
  return doc.months.reduce<IceMonth | null>((best, m) => (best === null || m.adp > best.adp ? m : best), null);
}

/** Letters ICE prints that stay capitals: agencies, facility kinds and roman numerals. */
const KEEP_UPPER = new Set([
  "ICE", "ERO", "CBP", "DHS", "US", "USA", "USMS", "BOP", "CDF", "SPC", "IPC", "CCA", "GEO", "CI", "CF", "CC", "CCF",
  "CDC", "DC", "FCI", "FDC", "MDC", "MCC", "USP", "IAH", "ICDC", "PD", "SO", "JDC", "LLC", "II", "III", "IV", "NW",
  "NE", "SW", "SE", "STSI", "CBDC", "CLIPC", "RGV", "DCJ",
]);
const SMALL = new Set(["of", "and", "the", "at", "in", "for", "on", "de", "la", "del"]);

/**
 * A facility's name as ICE prints it (all capitals) in ordinary title case, for reading: "ADAMS COUNTY CORRECTIONAL
 * CENTER" reads "Adams County Correctional Center", while agencies, facility kinds, initials ("C. I.") and roman
 * numerals keep their capitals. A name already in mixed case is left as it is.
 */
export function facilityName(name: string): string {
  if (/[a-z]/.test(name)) return name;
  let first = true;
  return name.replace(/[A-Z0-9.'’&]+/g, (word) => {
    const bare = word.replace(/[.'’]/g, "");
    let out: string;
    if (KEEP_UPPER.has(bare) || /\d/.test(word) || /^([A-Z]\.)+$/.test(word) || bare.length === 1) out = word;
    else if (!first && SMALL.has(word.toLowerCase())) out = word.toLowerCase();
    else out = word.charAt(0) + word.slice(1).toLowerCase();
    first = false;
    return out;
  });
}
