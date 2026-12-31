import countries from "../../scripts/data/dol_countries.json";

const SAME: Readonly<Record<string, string>> = countries.same;
const LABELS: Readonly<Record<string, string>> = countries.labels;

const SMALL_WORDS = new Set(["and", "of", "the", "de", "del", "da", "y"]);

/** An agency's capitals as a country's name: "BOSNIA-HERZEGOVINA" to "Bosnia-Herzegovina", "ISLE OF MAN" to "Isle of Man". */
export function countryTitle(name: string): string {
  return name
    .toLowerCase()
    .split(/(\s+|-|\/|\()/)
    .map((w, i) => (i > 0 && SMALL_WORDS.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join("");
}

/** A country typed in any case or in DOL's other spelling, as our PERM records hold it. */
export const dolCountryKey = (typed: string): string => {
  const key = typed.trim().toUpperCase();
  return SAME[key] ?? key;
};

/** A worker's country as DOL prints it, as a page reads it. */
export const dolCountry = (printed: string): string => {
  const key = dolCountryKey(printed);
  return LABELS[key] ?? countryTitle(key);
};
