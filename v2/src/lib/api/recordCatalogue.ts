/**
 * The master search's record lists as the API describes them: every list and its fields, read from the declarations
 * alone (src/lib/search/recordSets.ts), so a new list appears here by itself. No database: the sandbox and the
 * OpenAPI example read it too.
 */
import { SITE_URL } from "@/lib/constants/site";
import { columnsOf, GROUP_MAX, groupable, type RecordField, type RecordSet } from "@/lib/search/records";
import { RECORD_SETS } from "@/lib/search/recordSets";

/** A choice with more values than this is counted, not listed. */
const CHOICES_LISTED = 60;

function choiceWords(f: RecordField): Record<string, unknown> {
  if (f.firstYear) return { note: `Fiscal years from ${f.firstYear} to the current one, as four digits.` };
  const all = Object.entries(f.choices ?? {});
  if (!all.length) return { note: "Any value the list holds works." };
  if (all.length > CHOICES_LISTED) return { choiceCount: all.length, note: "Any one of them works, by its code." };
  return { choices: all.map(([value, label]) => ({ value, label })) };
}

/** The name a field is sent by: its key, but a page's own filter is prefixed, since `page` alone is the page of results. */
const paramOf = (set: RecordSet, f: RecordField): string => (f.kind === "page" ? `${set.key}.${f.key}` : f.key);

function listOf(set: RecordSet) {
  const shown = new Set(columnsOf(set).map((f) => f.key));
  return {
    list: set.key,
    name: set.label,
    one: set.one,
    many: set.many,
    shelf: set.shelf,
    source: set.source,
    groupsAtMost: GROUP_MAX,
    fields: set.fields.map((f) => ({
      key: paramOf(set, f),
      label: f.label,
      kind: f.kind,
      ...(f.unit ? { unit: f.unit } : {}),
      ...(f.kind === "choice" ? choiceWords(f) : {}),
      groups: groupable(f),
      column: shown.has(f.key),
    })),
  };
}

export function recordCatalogue() {
  return { lists: RECORD_SETS.map(listOf) };
}

/** The meta of an answer about the lists themselves. */
export const catalogueMeta = () => ({ source: "PERM Tracker", asOf: null, url: `${SITE_URL}/case-search` });
