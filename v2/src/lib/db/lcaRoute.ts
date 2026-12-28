/**
 * Which database a statement goes to.
 *
 * THE H-1B LCA FILINGS LIVE IN A DATABASE FILE OF THEIR OWN (Oct 19 2026). The
 * main file was held in memory whole (`permtracker-dbcache`, retired Oct 29 2026), and its lock stopped
 * at 6 GB; the LCA table and its indexes were 2.75 GB of 6.69. A statement that
 * names `lca_cases` goes to DATABASE_LCA_URL, every other statement to
 * DATABASE_URL, with the same tokens (both servers trust one signing key). Left
 * unset, everything goes to the main file, as before the move.
 *
 * A statement can't join `lca_cases` to a table in the main file once they are
 * two servers; `lcaJoins` finds one so the client can refuse it by name.
 *
 * The same rule is in scripts/lib_db.py; both are held to
 * scripts/fixtures/lca_routing.json.
 */

export type DatabaseHome = "lca" | "main" | "search";

// The LCA database holds FY2020 on (`lca_cases`), DOL's FY2008 to FY2019 files (`lca_cases_history`) and
// each employer's counts by fiscal year from both (`lca_cases_years`, scripts/build_lca_years.py), and each
// spelling's LCA profile (`lca_cases_profile`, scripts/build_lca_profile.py).
const LCA_TABLES = new Set(["lca_cases", "lca_cases_history", "lca_cases_years", "lca_cases_profile"]);
const LCA_TABLE_RE = /\blca_cases(?:_history|_years|_profile)?\b/;

// THE CASE INDEX HAS A DATABASE OF ITS OWN (Dec 2 2026): `case_search` and `lca_search` with their words tables
// (scripts/build_case_index.py) go to DATABASE_SEARCH_URL, so a heavy search or a rebuild never holds the lock the
// pages read behind, and the index can be built elsewhere and put in place whole. Left unset, each goes where it
// went before (`searchFallback`). The USCIS receipts our sample checked have a table of their own in the same file
// (scripts/lib_packed_receipts.py), which falls back to the main database.
const SEARCH_TABLES = new Set([
  "case_search",
  "case_search_text",
  "case_search_counts",
  "case_search_moves",
  "case_search_daily",
  "case_search_slim",
  "case_search_statuses",
  "lca_search",
  "lca_search_text",
  "lca_search_counts",
  "lca_search_moves",
  "lca_search_daily",
  "lca_search_slim",
  "lca_search_statuses",
  "uscis_receipts",
  "uscis_receipts_packed",
  "uscis_receipts_words",
  "uscis_receipts_counts",
  "uscis_receipts_daily",
]);
const SEARCH_TABLE_RE = /\b(?:(?:case|lca)_search(?:_text|_counts|_moves|_daily|_slim|_statuses)?|uscis_receipts(?:_packed|_words|_counts|_daily)?)\b/;
const LCA_SEARCH_RE = /\blca_search(?:_text|_counts|_moves|_daily|_slim|_statuses)?\b/;
const TXN_CONTROL = /^\s*(BEGIN|COMMIT|END|ROLLBACK|SAVEPOINT|RELEASE)\b/i;
// A DROP of an index or trigger names no table: one named for the case index goes to its database (Dec 2 2026).
// eslint-disable-next-line security/detect-unsafe-regex -- each optional part starts with a fixed word, so no two runs can claim the same text
const DROP_NAMED_RE = /^\s*DROP\s+(?:INDEX|TRIGGER|TABLE)\s+(?:IF\s+EXISTS\s+)?"?((?:(?:case|lca)_search|uscis_receipts)_\w+)/i;
// A table a statement reads or writes: the name after FROM, JOIN, INTO or
// UPDATE, unless a parenthesis follows (a table-valued function like json_each).
const TABLE_REF = /\b(?:FROM|JOIN|INTO|UPDATE)\s+([A-Za-z_]\w*)\b(?!\s*\()/gi;
// A name the statement defines for itself: `WITH f AS (` or `, f AS (`.
// eslint-disable-next-line security/detect-unsafe-regex -- each optional part starts with a fixed word, so no two runs can claim the same text
const CTE_NAME = /(?:\bWITH(?:\s+RECURSIVE)?|,)\s*([A-Za-z_]\w*)\s+AS\s*(?:NOT\s+)?(?:MATERIALIZED\s*)?\(/gi;
// Words that can follow those four and aren't tables (`ON CONFLICT DO UPDATE SET`, a trigger's `AFTER UPDATE ON`).
const NOT_TABLES = new Set(["set", "select", "values", "where", "default", "or", "ignore", "replace", "on", "of"]);

/** "search" for a statement on the case index, "lca" for one on the LCA tables, "main" for any other, null for
 *  transaction control, which goes wherever the rest of its request goes. */
export function statementHome(sql: string): DatabaseHome | null {
  if (TXN_CONTROL.test(sql)) return null;
  if (SEARCH_TABLE_RE.test(sql) || DROP_NAMED_RE.test(sql)) return "search";
  return LCA_TABLE_RE.test(sql) ? "lca" : "main";
}

/** Where a statement on the case index goes while DATABASE_SEARCH_URL is unset: the LCAs' half to the LCA database,
 *  the rest to the main one, as before the index had a database of its own. */
export function searchFallback(sql: string): "lca" | "main" {
  const dropped = DROP_NAMED_RE.exec(sql);
  if (dropped) return dropped[1]!.toLowerCase().startsWith("lca_") ? "lca" : "main";
  return LCA_SEARCH_RE.test(sql) ? "lca" : "main";
}

/** The tables outside its own database that a statement on the LCA tables or the case index also names. Empty means
 *  the statement can run on its own database alone; a statement on the main file always can. */
export function lcaJoins(sql: string): string[] {
  const home = statementHome(sql);
  if (home !== "lca" && home !== "search") return [];
  const ownTables = home === "search" ? SEARCH_TABLES : LCA_TABLES;
  const own = new Set(Array.from(sql.matchAll(CTE_NAME), (m) => m[1]!.toLowerCase()));
  const found = new Set<string>();
  for (const m of sql.matchAll(TABLE_REF)) {
    const t = m[1]!;
    const lower = t.toLowerCase();
    if (!ownTables.has(lower) && !own.has(lower) && !NOT_TABLES.has(lower)) found.add(t);
  }
  return [...found].sort();
}
