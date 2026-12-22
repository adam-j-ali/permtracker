/**
 * The groups of people one USCIS office's page shows figures for, each only when the office's data holds it: the
 * employment-based I-485s and the family-based ones (USCIS's quarterly counts, its posted times, people's reported
 * steps and timelines, kept apart by case basis), and citizenship applications (USCIS's N-400 counts and posted time).
 * The page's switch (src/components/uscis/OfficeGroups.tsx) shows one group's figures at a time.
 */

export type OfficeGroupId = "employment" | "family" | "petition" | "citizenship";

export interface OfficeGroup {
  id: OfficeGroupId;
  label: string;
}

/** Every group in the page's order; a page lists the ones its office holds, in this order. */
export const OFFICE_GROUPS: readonly OfficeGroup[] = [
  { id: "employment", label: "Employment-based I-485" },
  { id: "family", label: "Family-based I-485" },
  { id: "petition", label: "Family petitions (I-130)" },
  { id: "citizenship", label: "Citizenship (N-400)" },
];

/** The address key that names the group a link opens on (`?group=family`). */
export const OFFICE_GROUP_PARAM = "group";

/** Each I-485 group's size by one measure; null or absent where the measure has no number for it. */
export type GroupSizes = Partial<Record<"employment" | "family", number | null | undefined>>;

/**
 * The group a page opens on: of the two I-485 groups the office holds, the one with more people, read from each
 * measure in turn (USCIS's pending count in its newest quarter, then the cases people reported here) until one has a
 * number above zero; a tie, or no number at all, opens on the first group in the page's order. The I-130 and
 * citizenship are never the default: the page answers the I-485 search its title and heading name, and its server-rendered first screen is
 * that answer.
 */
export function defaultOfficeGroup(held: readonly OfficeGroupId[], ...measures: GroupSizes[]): OfficeGroupId {
  const i485 = held.filter((g): g is "employment" | "family" => g === "employment" || g === "family");
  for (const sizes of measures) {
    let best: "employment" | "family" | null = null;
    for (const g of i485) {
      const n = sizes[g];
      if (typeof n === "number" && n > 0 && (best === null || n > (sizes[best] ?? 0))) best = g;
    }
    if (best) return best;
  }
  return i485[0] ?? held[0] ?? "employment";
}
