/** A group of account updates in words, and as the search's filters over the list of them ("reported-updates"). */
import type { RowFilters } from "@/lib/search/rowsHref";
import { officeByCode, officePlace } from "@/lib/uscisOffices";
import type { UpdatesGroup } from "@/lib/updateFigures";
import reported from "../../scripts/data/reported_steps.json";

export const CATEGORY_WORDS: Record<string, string> = reported.categories;
export const KIND_WORDS = (kind: string): string => (kind === "silent" ? "Silent update" : kind);
export const CENTER_WORDS: Record<string, string> = { NSC: "Nebraska", TSC: "Texas" };
export const officeWords = (code: string): string => {
  const office = officeByCode(code);
  return office ? officePlace(office) : code;
};

/** "at Boston, Massachusetts", "on EB-2 NIW cases", ""; read after a noun. */
export function groupWords(group: UpdatesGroup): string {
  if (group === "all") return "";
  if ("office" in group) {
    const where = `at ${officeWords(group.office)}`;
    return group.category ? `${where}, ${CATEGORY_WORDS[group.category] ?? group.category}` : where;
  }
  if ("category" in group) return `on ${CATEGORY_WORDS[group.category] ?? group.category} cases`;
  if ("country" in group) return `for ${group.country}`;
  if ("center" in group) return `for I-140s at ${CENTER_WORDS[group.center] ?? group.center}`;
  if ("form" in group) return `on the ${group.form}`;
  return group.code === "silent" ? "with no code" : `with the code ${group.code}`;
}

/** The same group over the list of updates, so the list under the figures holds what they're counted from. */
export function groupFilters(group: UpdatesGroup): RowFilters {
  if (group === "all") return {};
  if ("office" in group) return { office: officeWords(group.office), ...(group.category ? { category: group.category } : {}) };
  if ("code" in group) return group.code === "silent" ? { update_kind: "silent" } : { code: group.code };
  return group;
}
