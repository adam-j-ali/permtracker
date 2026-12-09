import "server-only";

import { listByKind } from "./entities";
import { softFail } from "@/lib/softRead";

/** How many occupation names a page's search carries: the busiest, which is where nearly every case is. */
export const OCCUPATION_NAMES = 300;

/**
 * The busiest occupations' names by their job code's first seven characters ("15-1252"), so a page's search reads its
 * occupation filter, chips and rows as words. A page can live without them (the codes stand in), so a failed read is
 * an empty map, logged as `label`.
 */
export async function getSocNames(label: string): Promise<Record<string, string>> {
  const occupations = await listByKind("occupation", OCCUPATION_NAMES).catch(softFail(label, []));
  const names: Record<string, string> = {};
  for (const o of occupations) if (o.code) names[o.code.slice(0, 7)] ??= o.name;
  return names;
}
