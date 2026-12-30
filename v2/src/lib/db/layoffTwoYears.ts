import "server-only";

import { cache } from "react";

import { doc } from "./publicData";
import { beforeFirstLoad } from "./firstLoad";
import { isWithheldQuery, withheldBySlug } from "../privacy/withheld";
import { parseTwoYearDoc, TWO_YEARS_DOC, type TwoYearDoc } from "@/lib/layoffTwoYears";

/**
 * perm_docs['layoff_two_years']. A failed read throws, so the page keeps its
 * last good render; no doc yet is null. A withheld employer's row is left out.
 */
export const getLayoffTwoYears = cache(async (): Promise<TwoYearDoc | null> => {
  const held = parseTwoYearDoc(await doc<unknown>(TWO_YEARS_DOC, { once: true }).catch(beforeFirstLoad(null)));
  if (!held) return null;
  return {
    ...held,
    areas: held.areas.map((a) => ({
      ...a,
      rows: a.rows.filter((r) => !(r[0] ? withheldBySlug("employer", r[0]) : isWithheldQuery("employer", r[1]))),
    })),
  };
});
