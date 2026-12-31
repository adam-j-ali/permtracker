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
  return SAME[key] ?? SAME[key.normalize("NFD").replace(/\p{M}/gu, "")] ?? key;
};

/** A country's other names, as our records' own key lists them ("ESWATINI": "SWAZILAND"). */
export const dolCountryAliases = (key: string): string[] => Object.keys(SAME).filter((from) => SAME[from] === key);

/** Every word a reader may find a country by: the name shown, the record's key and its other names. */
export const dolCountryWords = (key: string): string[] => [dolCountry(key), key, ...dolCountryAliases(key)];

/** A worker's country as DOL prints it, as a page reads it. */
export const dolCountry = (printed: string): string => {
  const key = dolCountryKey(printed);
  return LABELS[key] ?? countryTitle(key);
};
