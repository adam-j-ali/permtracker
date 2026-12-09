/**
 * USCIS's asylum offices, as its Refugee, Asylum and International Operations Directorate page lists them
 * (https://www.uscis.gov/about-us/organization/directorates-and-program-offices/refugee-asylum-and-international-operations-directorate-raio,
 * read Dec 9 2026; the page's modified date Sep 9 2026). Three are named for a city other than the one they sit in.
 * A case stores the office's `id`.
 */
export const ASYLUM_OFFICES = [
  { id: "arlington", name: "Arlington", place: "Arlington, VA" },
  { id: "atlanta", name: "Atlanta", place: "Atlanta, GA" },
  { id: "boston", name: "Boston", place: "Boston, MA" },
  { id: "chicago", name: "Chicago", place: "Chicago, IL" },
  { id: "houston", name: "Houston", place: "Houston, TX" },
  { id: "los-angeles", name: "Los Angeles", place: "Tustin, CA" },
  { id: "miami", name: "Miami", place: "Miami, FL" },
  { id: "newark", name: "Newark", place: "Newark, NJ" },
  { id: "newark-manhattan", name: "Newark, Manhattan Branch", place: "New York, NY" },
  { id: "new-orleans", name: "New Orleans", place: "Metairie, LA" },
  { id: "new-york", name: "New York", place: "Bethpage, NY" },
  { id: "san-francisco", name: "San Francisco", place: "San Francisco, CA" },
  { id: "tampa", name: "Tampa", place: "Tampa, FL" },
] as const;

/** "Newark, NJ" where the office sits in its own city; "Los Angeles (Tustin, CA)" where it doesn't. */
export function asylumOfficeLabel(o: { name: string; place: string }): string {
  return o.place.startsWith(`${o.name},`) ? o.place : `${o.name} (${o.place})`;
}
