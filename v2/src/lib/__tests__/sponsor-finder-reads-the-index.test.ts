import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";
import { ANY, SORTS, finderSql, parseFinder } from "../sponsorFinder";

/**
 * The finder reads each sponsor from `sponsor_index_find` (scripts/build_sponsor_index.py), never its own row, which
 * carries two long documents: 2.7 to 3.5 s a search on Dec 22 and 23 2026, and 7.6 s for the count of every job in
 * every state on Dec 25, when it alone still opened those rows. A column the finder starts to use and the
 * index lacks fails here.
 */
const builder = readFileSync(join(process.cwd(), "scripts/build_sponsor_index.py"), "utf8");
const columns = /\{TABLE\}_find ON \{TABLE\} \(([\s\S]*?)\)",/.exec(builder)![1]!.replace(/"\s*\n\s*"/g, "");

const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE sponsor_index (${columns}, parts TEXT, facts TEXT, PRIMARY KEY (slug));
  CREATE INDEX sponsor_index_recent ON sponsor_index (perm_recent DESC);
  CREATE INDEX sponsor_index_state ON sponsor_index (state, perm_recent DESC);
  CREATE INDEX sponsor_index_find ON sponsor_index (${columns});
  CREATE TABLE sponsor_jobs (soc TEXT, state TEXT, slug TEXT, filed INTEGER, certified INTEGER, denied INTEGER, median_wage INTEGER, median_days INTEGER, PRIMARY KEY (soc, state, slug));
  CREATE INDEX sponsor_jobs_filed ON sponsor_jobs (soc, state, filed DESC);
  CREATE TABLE sponsor_cities (soc TEXT, state TEXT, city TEXT, slug TEXT, PRIMARY KEY (soc, state, city, slug));`);
const sponsorReads = (sql: string, args: (string | number)[]) =>
  (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...args) as { detail: string }[]).map((r) => r.detail).filter((d) => / s /.test(`${d} `));

const EVERY = { recent: "25", rate: "0.95", wage: "100000", within: "14", waiting: "1", transfers: "1", senior: "1", cap: "1", sector: "54" };

describe("the sponsor finder's reads", () => {
  for (const sort of Object.keys(SORTS)) {
    it(`opens no sponsor's row: sorted by ${sort}`, () => {
      for (const [params, soc] of [[{ state: "CA" }, ANY], [{}, "15-1252"], [{ state: "CA", ...EVERY }, "15-1252"], [{}, ANY]] as const) {
        const f = parseFinder({ ...params, sort }, new Set(["CA"]));
        if ("rate" in params) expect(f).toMatchObject({ minRecent: 25, minRate: 0.95, minWage: 100000, withinMonths: 14, sector: "54" });
        const q = finderSql(f, soc);
        const reads = [...sponsorReads(q.page, q.pageArgs), ...sponsorReads(q.count, q.args)];
        expect(reads.length).toBeGreaterThan(0);
        for (const r of reads) expect(r).toContain("USING COVERING INDEX sponsor_index_find");
      }
    });
  }
});
