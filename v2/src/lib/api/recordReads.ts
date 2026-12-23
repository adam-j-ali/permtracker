/**
 * The API's and the assistant's read of the master search's record lists. It turns a call's arguments into the site
 * search's own address and hands that to the same parser and reader (parseSearch, readRecords), so a filter, a group,
 * an order, a page cap, a withheld name and a statement's deadline are the site's. Nothing here plans or writes SQL.
 */
import "server-only";

import { SITE_URL } from "@/lib/constants/site";
import { readRecords, recordsMissing } from "@/lib/db/records";
import { PAGE_MAX, parseSearch, searchToParams } from "@/lib/search/query";
import { recordSet, RECORD_SET_KEYS, type RecordSet } from "@/lib/search/records";

import { catalogueMeta, recordCatalogue } from "./recordCatalogue";
import type { ReadResult } from "./reads";

/** The most unknown arguments named back to a caller. */
const UNKNOWN_SAID = 10;

export async function readRecordLists(): Promise<ReadResult<ReturnType<typeof recordCatalogue>>> {
  return { ok: true, data: recordCatalogue(), meta: catalogueMeta() };
}

/** The call's arguments as the site's search address for one list; what names nothing is said in `refused`. */
function searchAddress(set: RecordSet, given: URLSearchParams, refused: string[]): URLSearchParams {
  // `filters` holds more arguments, written as a query string (the assistant tool's way of sending them).
  const pairs = [...given].flatMap(([k, v]) => (k === "filters" ? [...new URLSearchParams(v)] : [[k, v] as [string, string]]));
  const out = new URLSearchParams({ programs: set.key });
  const filterable = new Set(set.fields.filter((f) => f.kind !== "page").map((f) => f.key));
  const prefixed = new Set([...set.fields.map((f) => f.key), "by", "sort"].map((k) => `${set.key}.${k}`));
  let unknown = 0;
  for (const [k, v] of pairs) {
    if (k === "q" || k === "page" || k === "per") out.set(k, v);
    else if (k === "by" || k === "sort" || filterable.has(k)) out.append(`${set.key}.${k}`, v);
    else if (prefixed.has(k)) out.append(k, v);
    else if (++unknown <= UNKNOWN_SAID) refused.push(`"${k.slice(0, 40)}" isn't a filter of ${set.label}, so it was left out`);
  }
  return out;
}

export async function searchRecordList(list: string, given: URLSearchParams): Promise<ReadResult<Record<string, unknown>>> {
  const set = recordSet(list);
  if (!set) {
    return {
      ok: false,
      status: 404,
      code: "not_found",
      message: `No list is called "${list.slice(0, 40)}". The lists: ${RECORD_SET_KEYS.join(", ")}.`,
      url: `${SITE_URL}/case-search`,
    };
  }
  const refused: string[] = [];
  const parsed = parseSearch(searchAddress(set, given, refused));
  const query = parsed.query;
  refused.push(...parsed.refused);
  if (query.text && !set.fields.some((f) => f.words)) refused.push(`${set.label} have no names to search by words, so q was left out`);
  if (Number(given.get("page")) > PAGE_MAX) refused.push(`Pages go up to ${PAGE_MAX}, so this is page ${PAGE_MAX}`);

  let answer;
  try {
    answer = await readRecords(query.records, query.text, query.page, query.per);
  } catch (err) {
    const missing = recordsMissing(err);
    if (!missing) throw err;
    return { ok: false, status: 503, code: "not_loaded", message: `"${missing.label}" is being added: it'll be here once its figures are next loaded.` };
  }

  const hidden = set.link?.linked ? "linked" : null;
  return {
    ok: true,
    data: {
      list: set.key,
      name: set.label,
      by: answer.group,
      sort: `${answer.sort.key}-${answer.sort.dir}`,
      page: answer.page,
      perPage: answer.per,
      pages: Math.min(PAGE_MAX, Math.ceil(answer.groups / answer.per)),
      matches: answer.groups,
      total: { records: answer.total.n, sums: answer.total.sums, ...(answer.total.wait !== undefined ? { wait: answer.total.wait } : {}) },
      rows: answer.rows.map((r) => ({
        ...Object.fromEntries(Object.entries(r.values).filter(([k]) => k !== hidden)),
        ...(r.href ? { url: `${SITE_URL}${r.href}` } : {}),
      })),
      refused: [...refused, ...answer.refused],
    },
    meta: { source: set.source, asOf: null, url: `${SITE_URL}/case-search?${searchToParams(query)}` },
  };
}
