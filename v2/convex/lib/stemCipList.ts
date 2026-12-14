/**
 * Is a degree's CIP code on DHS's STEM Designated Degree Program List, the list a STEM OPT extension's degree must be
 * on (8 CFR 214.2(f)(10)(ii)(C)(2)(iii): at the DSO's recommendation, the degree "must be contained within a category
 * on the STEM Designated Degree Program List")?
 *
 * The list is DHS's own, stored in scripts/data/stem_cip_list.json by scripts/ingest_stem_cip_list.py from the PDF
 * ICE's schools page (https://www.ice.gov/sevis/schools) links as the current list. Read Monday, December 14 2026: the
 * 2024 list, "Last Updated: July 22, 2024", 540 codes in 2020 CIP. It designates four series "at the 2-digit CIP code
 * level" (14, 26, 27, 40) and says "Any new additions to those areas will automatically be included", so any code in
 * those series is on it, printed or not.
 *
 * Pure: the cap-gap and OPT page asks it in the reader's browser; nothing is stored or sent.
 */
import list from "../../scripts/data/stem_cip_list.json";

/** The list's own date, as it prints it, and where it was read. */
export const STEM_LIST = {
  lastUpdated: list.lastUpdated,
  read: list.read,
  file: list.file,
  page: list.page,
  wholeSeries: list.wholeSeries as readonly string[],
  size: Object.keys(list.codes).length,
} as const;

const CODES: Readonly<Record<string, string>> = list.codes;

export type StemCipCheck =
  | { kind: "incomplete" }
  | { kind: "invalid" }
  | { kind: "listed"; code: string; title: string | null; wholeSeries: boolean }
  | { kind: "not-listed"; code: string };

/**
 * A typed code, read as a 2020 CIP code: six digits with a dot after the second ("11.0701"). Spaces are dropped and six
 * bare digits get their dot. Fewer digits is still being typed; anything else isn't a six-digit CIP code.
 */
export function readCipCode(typed: string): string | "incomplete" | null {
  const t = typed.replace(/\s+/g, "");
  if (t === "") return "incomplete";
  const dotted = /^(\d{2})\.(\d{4})$/.exec(t);
  if (dotted) return `${dotted[1]}.${dotted[2]}`;
  const bare = /^(\d{2})(\d{4})$/.exec(t);
  if (bare) return `${bare[1]}.${bare[2]}`;
  const partial = /^\d{1,5}$/.test(t) || /^\d{2}\.\d{0,3}$/.test(t);
  return partial ? "incomplete" : null;
}

export function checkStemCip(typed: string): StemCipCheck {
  const code = readCipCode(typed);
  if (code === "incomplete") return { kind: "incomplete" };
  if (code === null) return { kind: "invalid" };
  const title = CODES[code] ?? null;
  const wholeSeries = STEM_LIST.wholeSeries.includes(code.slice(0, 2));
  if (title !== null || wholeSeries) return { kind: "listed", code, title, wholeSeries };
  return { kind: "not-listed", code };
}
