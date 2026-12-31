/**
 * The field office and asylum office of every ZIP code, one first-three-digits group at a time, with what USCIS posts
 * for each office. uscisZipOffices.json comes from USCIS's own list (scripts/build_uscis_service_areas.py, the same run
 * as the state pages' areas). Server only: the list never travels whole to a browser.
 */
import ZIPS from "./uscisZipOffices.json";
import { ASYLUM_BY_OFFICE_ID } from "@/components/uscis/AsylumByOffice";
import { ASYLUM_OFFICES, asylumOfficeServing } from "@/lib/asylumOffices";
import { N400_CIVILIAN } from "@/lib/n400Offices";
import { postedWords } from "@/lib/postedOffices";
import { officeHeld } from "@/lib/stateOffices";
import { n400OfficeHref, officeByCode, officeHref, officeKey, officePlace } from "@/lib/uscisOffices";
import { FAMILY_I485, type UscisPosted } from "@/lib/uscisPosted";
import type { ZipFact, ZipGroup } from "@/lib/zipAnswer";

const PREFIXES = ZIPS.prefixes as unknown as Record<string, [[string, string][], string] | undefined>;

export const ZIP_AREAS_AS_OF: string = ZIPS.asOf;

/** The office's posted time for one form, in USCIS's words. */
export function postedTimeAt(posted: UscisPosted | null, code: string, form: string, subtype: string): string | null {
  const row = posted?.newest.find((r) => r.form === form && r.subtype === subtype && officeKey(r.office) === code);
  return row && row.posted !== null ? postedWords(row.postedText, row.posted) : null;
}

export function zipGroup(prefix: string, posted: UscisPosted | null): ZipGroup {
  const [pairs, row] = PREFIXES[prefix] ?? [[], ""];
  return {
    asOf: ZIPS.asOf,
    source: ZIPS.page,
    postedAsOf: posted?.published ?? null,
    row,
    answers: pairs.map(([code, asylumId]) => {
      const office = officeByCode(code);
      const asylum = ASYLUM_OFFICES.find((a) => a.id === asylumId)!;
      const fact = (href: string | null, form: string, subtype: string): ZipFact => ({
        href,
        time: postedTimeAt(posted, code, form, subtype),
      });
      return {
        code,
        office: office ? officePlace(office) : officeHeld(code),
        n400: fact(n400OfficeHref(code), "N-400", N400_CIVILIAN),
        family: fact(officeHref(code), "I-485", FAMILY_I485),
        asylum: { label: asylumOfficeServing(asylum), href: `/uscis-processing-times/i-589#${ASYLUM_BY_OFFICE_ID}` },
      };
    }),
  };
}
