/**
 * The person's numbers kept together by the case each is on: the case the home answers for first, then the others in
 * the order they come, then the receipts only followed. An account with one case has one group and nothing to name.
 */
import type { CaseName } from "@/lib/myCase/whose";
import type { HomeNumber } from "./home";

export interface NumberGroup {
  key: string;
  /** The case's name; null for receipts on no case, and for an account whose numbers name none. */
  whose: CaseName | null;
  numbers: HomeNumber[];
}

export function numberGroups(numbers: readonly HomeNumber[], mainId: string | null): NumberGroup[] {
  // Only an account holding more than one case names them (caseNameOf); with one, everything is one list.
  if (!numbers.some((n) => n.whose)) return numbers.length > 0 ? [{ key: "all", whose: null, numbers: [...numbers] }] : [];
  const groups = new Map<string, NumberGroup>();
  for (const n of numbers) {
    const key = n.whose ? (n.caseId ?? n.whose.title) : "followed";
    const group = groups.get(key) ?? { key, whose: n.whose ?? null, numbers: [] };
    group.numbers.push(n);
    groups.set(key, group);
  }
  const rank = (g: NumberGroup) => (g.key === mainId ? 0 : g.whose ? 1 : 2);
  return [...groups.values()].sort((a, b) => rank(a) - rank(b));
}
