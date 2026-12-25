/**
 * The presidential proclamation that restricts entry by nationality, as a case finishing abroad reads it: a caution,
 * never advice, when the country of citizenship on the case (else its country of birth) is one the proclamation lists.
 * Pure, with no browser or server import, so Convex can read it too.
 *
 * The source, read from the Federal Register's own text (govinfo's PDF of 2025-23570) on Dec 14 2026:
 * Proclamation 10998 of December 16, 2025, "Restricting and Limiting the Entry of Foreign Nationals To Protect the
 * Security of the United States", 90 FR 59717 (December 19, 2025), in effect from 12:01 a.m. Eastern on January 1, 2026.
 * It continues Proclamation 10949 (June 4, 2025) for the countries in its sections 2 and 3, adds those in sections 4
 * and 5, and narrows the old exceptions (section 6(b): no broad exception for a relative's immigrant visa any more).
 * The Federal Register's list of proclamations published from Dec 19 2025 to Dec 23 2026 holds none that changes the
 * list (its API, searched for "entry nationals" and for "10998": two delegations of authority and refugee
 * determinations only). Section 7 asks for a review every 180 days, so read the Federal Register again before relying
 * on this after a new proclamation.
 *
 * Every country here has its immigrant visas suspended: the full list (sections 2 and 4) suspends immigrants and
 * nonimmigrants; the partial list (sections 3 and 5) suspends immigrants and B, F, M and J visitors, and Turkmenistan's
 * immigrants alone (section 5(n)). Section 6(a) applies it to nationals outside the US without a valid visa on
 * January 1, 2026; section 6(b) names its exceptions, among them a dual national traveling on a passport of a country
 * not listed.
 */

/** The proclamation, as the caution names and links it. */
export const TRAVEL_BAN = {
  name: "Proclamation 10998",
  title: "Restricting and Limiting the Entry of Foreign Nationals To Protect the Security of the United States",
  signed: "2025-12-16",
  published: "2025-12-19",
  effective: "2026-01-01",
  citation: "90 FR 59717",
  url: "https://www.federalregister.gov/documents/2025/12/19/2025-23570/restricting-and-limiting-the-entry-of-foreign-nationals-to-protect-the-security-of-the-united-states",
  /** The day the list was last checked against the Federal Register. */
  checked: "2026-12-23",
} as const;

/** "full": immigrants and every visitor; "partial": immigrants and B, F, M and J visitors (Turkmenistan: immigrants only). */
export type TravelBanScope = "full" | "partial";

export interface TravelBanCountry {
  /** The two-letter code a case stores its countries as (ISO 3166-1). */
  code: string;
  /** The country as the proclamation names it. */
  name: string;
  scope: TravelBanScope;
  /** The proclamation's section that lists it. */
  section: string;
  /** Its people, as a sentence names them: "Afghan nationals", "nationals of Dominica". */
  nationals: string;
}

const full = (code: string, name: string, section: string, nationals: string): TravelBanCountry => ({ code, name, scope: "full", section, nationals });
const partial = (code: string, name: string, section: string, nationals: string): TravelBanCountry => ({ code, name, scope: "partial", section, nationals });

/** Every country the proclamation lists, by its sections, in its own order and spelling. */
export const TRAVEL_BAN_COUNTRIES: readonly TravelBanCountry[] = [
  // Section 2: full, continued from Proclamation 10949.
  full("AF", "Afghanistan", "2(a)", "Afghan nationals"),
  full("MM", "Burma", "2(b)", "Burmese nationals"),
  full("TD", "Chad", "2(c)", "Chadian nationals"),
  full("CG", "the Republic of the Congo", "2(d)", "nationals of the Republic of the Congo"),
  full("GQ", "Equatorial Guinea", "2(e)", "Equatorial Guinean nationals"),
  full("ER", "Eritrea", "2(f)", "Eritrean nationals"),
  full("HT", "Haiti", "2(g)", "Haitian nationals"),
  full("IR", "Iran", "2(h)", "Iranian nationals"),
  full("LY", "Libya", "2(i)", "Libyan nationals"),
  full("SO", "Somalia", "2(j)", "Somali nationals"),
  full("SD", "Sudan", "2(k)", "Sudanese nationals"),
  full("YE", "Yemen", "2(l)", "Yemeni nationals"),
  // Section 3: partial, continued from Proclamation 10949.
  partial("BI", "Burundi", "3(a)", "Burundian nationals"),
  partial("CU", "Cuba", "3(b)", "Cuban nationals"),
  partial("TG", "Togo", "3(c)", "Togolese nationals"),
  partial("VE", "Venezuela", "3(d)", "Venezuelan nationals"),
  // Section 4: full, added.
  full("BF", "Burkina Faso", "4(a)", "Burkinabe nationals"),
  full("LA", "Laos", "4(b)", "Lao nationals"),
  full("ML", "Mali", "4(c)", "Malian nationals"),
  full("NE", "Niger", "4(d)", "Nigerien nationals"),
  full("SL", "Sierra Leone", "4(e)", "Sierra Leonean nationals"),
  full("SS", "South Sudan", "4(f)", "South Sudanese nationals"),
  full("SY", "Syria", "4(g)", "Syrian nationals"),
  // Section 5: partial, added; Turkmenistan's narrowed to its immigrants.
  partial("AO", "Angola", "5(a)", "Angolan nationals"),
  partial("AG", "Antigua and Barbuda", "5(b)", "nationals of Antigua and Barbuda"),
  partial("BJ", "Benin", "5(c)", "Beninese nationals"),
  partial("CI", "Cote d'Ivoire", "5(d)", "Ivorian nationals"),
  partial("DM", "Dominica", "5(e)", "nationals of Dominica"),
  partial("GA", "Gabon", "5(f)", "Gabonese nationals"),
  partial("GM", "The Gambia", "5(g)", "Gambian nationals"),
  partial("MW", "Malawi", "5(h)", "Malawian nationals"),
  partial("MR", "Mauritania", "5(i)", "Mauritanian nationals"),
  partial("NG", "Nigeria", "5(j)", "Nigerian nationals"),
  partial("SN", "Senegal", "5(k)", "Senegalese nationals"),
  partial("TZ", "Tanzania", "5(l)", "Tanzanian nationals"),
  partial("TO", "Tonga", "5(m)", "Tongan nationals"),
  partial("TM", "Turkmenistan", "5(n)", "Turkmen nationals"),
  partial("ZM", "Zambia", "5(o)", "Zambian nationals"),
  partial("ZW", "Zimbabwe", "5(p)", "Zimbabwean nationals"),
];

/** One change to the list: the proclamation that made it, and the countries it added or took off. */
export interface TravelBanChange {
  name: string;
  /** The day it was published. */
  published: string;
  /** The day the list above took it: people are told from this day (convex/lib/caseNotices.ts). */
  recorded: string;
  /** Its page on the Federal Register, or the White House's until that prints it. */
  url: string;
  /** Two-letter codes. A country moved between the full and the partial list is neither. */
  added: readonly string[];
  removed: readonly string[];
}

/**
 * Every change to the list since Proclamation 10998, oldest first. A person whose own case holds a country named here is
 * told once, so a new proclamation is added here in the same edit as the list; travelBanChanges.test.ts fails otherwise.
 */
export const TRAVEL_BAN_CHANGES: readonly TravelBanChange[] = [];

/**
 * Section 4(h) restricts travel documents the Palestinian Authority issued or endorsed, not a nationality: a birth in
 * the Palestinian territories (PS) says only that it may apply.
 */
export const PALESTINIAN_AUTHORITY_DOCUMENTS = { code: "PS", section: "4(h)" } as const;

const BY_CODE: ReadonlyMap<string, TravelBanCountry> = new Map(TRAVEL_BAN_COUNTRIES.map((c) => [c.code, c]));

/** The listed country for a two-letter code, or null for one the proclamation doesn't list. */
export function travelBanCountry(code: string | null | undefined): TravelBanCountry | null {
  if (typeof code !== "string") return null;
  return BY_CODE.get(code.trim().toUpperCase()) ?? null;
}

/** A country's name without its article or accents, for matching two lists that spell it their own way. */
const plainName = (name: string) => name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/^the /i, "").trim().toLowerCase();
const BY_NAME: ReadonlyMap<string, TravelBanCountry> = new Map(TRAVEL_BAN_COUNTRIES.map((c) => [plainName(c.name), c]));

/** The listed country for a name, or for several names of one country with commas between ("Burma, Myanmar"); else null. */
export function travelBanCountryNamed(names: string): TravelBanCountry | null {
  return names.split(",").map((n) => BY_NAME.get(plainName(n))).find((c) => c !== undefined) ?? null;
}

/** Which of the case's countries the caution read: the country of citizenship, or the country of birth. */
export type TravelBanSource = "citizenship" | "birth";

/** What the caution says, from a country on a case finishing abroad; null when nothing listed applies. */
export interface TravelBanCaution {
  /** The sentence that opens the caution, after "This may apply to <who>: ". */
  listed: string;
  code: string;
  from: TravelBanSource;
}

const codeOf = (value: string | null | undefined): string => (typeof value === "string" ? value.trim().toUpperCase() : "");

/**
 * The caution for a case finishing abroad (an immigrant visa at a consulate) whose country the proclamation lists, or
 * null. Only the consular path: the proclamation restricts entry and visas abroad, and says nothing of an adjustment
 * in the US. The proclamation turns on nationality, so the country of citizenship is read first when the case holds
 * one (convex/lib/citizenship.ts); else the country of birth stands in. The caution says which it read.
 */
export function travelBanCaution(c: {
  countryOfBirth?: string | null;
  citizenshipCountry?: string | null;
  consular: boolean;
}): TravelBanCaution | null {
  if (!c.consular) return null;
  const citizenship = codeOf(c.citizenshipCountry);
  const from: TravelBanSource = citizenship ? "citizenship" : "birth";
  const code = citizenship || codeOf(c.countryOfBirth);
  if (code === PALESTINIAN_AUTHORITY_DOCUMENTS.code) {
    return {
      code,
      from,
      listed: `${TRAVEL_BAN.name} restricts immigrant visas for people traveling on documents the Palestinian Authority issued or endorsed.`,
    };
  }
  const country = travelBanCountry(code);
  if (!country) return null;
  return { code, from, listed: `${country.name} is listed in ${TRAVEL_BAN.name}, which restricts immigrant visas for ${country.nationals}.` };
}
