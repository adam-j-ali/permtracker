import { DatabaseSync } from "node:sqlite";
import { describe, expect, it } from "vitest";

import {
  BLOCK_NUMBER_SORTS,
  blockNumbersFacets,
  blockGroupHref,
  blockNumbersHref,
  blockNumbersStatement,
  readBlockNumbersAsk,
  type BlockCount,
} from "../blockNumbers";

// Safe numbers only (the repository is public): the IOE00000000 family, and service-center numbers from a fiscal
// year never issued.
const BLOCK = "IOE00000";
const GROUPS = ["approved", "waiting", "rfe", "denied"];
const FORMS = ["I-765", "I-131", null, "I-485"];

function sampleDb() {
  const db = new DatabaseSync(":memory:");
  db.exec(`CREATE TABLE uscis_sample_cases (receipt TEXT PRIMARY KEY, form TEXT, grp TEXT NOT NULL, status TEXT NOT NULL,
    checked_on TEXT NOT NULL, since_on TEXT NOT NULL)`);
  const put = db.prepare("INSERT INTO uscis_sample_cases VALUES (?, ?, ?, ?, ?, ?)");
  // 40 numbers in the block, with repeated groups, forms and days so every order has ties to break.
  for (let i = 0; i < 40; i++) {
    const grp = GROUPS[i % 4]!;
    put.run(`${BLOCK}${String(i).padStart(5, "0")}`, FORMS[Math.floor(i / 3) % 4]!, grp, `Status ${i % 2}`, `2026-12-0${1 + (i % 3)}`, `2026-11-0${1 + (i % 5)}`);
  }
  // Numbers either side of the block's range must never be listed.
  put.run("EAC3000000000", "I-765", "approved", "Status 0", "2026-12-01", "2026-11-01");
  put.run("LIN3000000000", "I-765", "approved", "Status 0", "2026-12-01", "2026-11-01");
  return db;
}

function every(db: DatabaseSync, ask: Parameters<typeof blockNumbersStatement>[1]): string[] {
  const out: string[] = [];
  for (let page = 1; page < 50; page++) {
    const { sql, args } = blockNumbersStatement(BLOCK, { ...ask, page });
    const got = db.prepare(sql).all(...args) as { receipt: string }[];
    if (!got.length) break;
    out.push(...got.map((r) => r.receipt));
  }
  return out;
}

describe("the block's numbers, filtered and ordered by the database", () => {
  const db = sampleDb();
  const counts = (db.prepare(
    "SELECT grp, form, COUNT(*) AS n FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ? GROUP BY grp, form",
  ).all(BLOCK, `${BLOCK}~`) as unknown as BlockCount[]).map((c) => ({ ...c, n: Number(c.n) }));

  it("pages through every order and filter listing each matching number exactly once", () => {
    for (const group of [null, "approved", "rfe"]) {
      for (const form of [null, "I-765", "I-485"]) {
        const want = (db.prepare(
          `SELECT receipt FROM uscis_sample_cases WHERE receipt >= ? AND receipt < ?${group ? " AND grp = ?" : ""}${form ? " AND form = ?" : ""} ORDER BY receipt`,
        ).all(BLOCK, `${BLOCK}~`, ...(group ? [group] : []), ...(form ? [form] : [])) as { receipt: string }[]).map((r) => r.receipt);
        for (const sort of BLOCK_NUMBER_SORTS) {
          for (const desc of [false, true]) {
            const got = every(db, { group, form, sort, desc, page: 1, per: 3 });
            expect([...got].sort(), `${group} ${form} ${sort} ${desc}`).toEqual(want);
            expect(blockNumbersFacets(counts, { group, form }).total).toBe(want.length);
          }
        }
      }
    }
  });

  it("orders by the column asked, a number with no form last either way", () => {
    const since = every(db, { group: null, form: null, sort: "since", desc: true, page: 1, per: 7 });
    const days = since.map((r) => (db.prepare("SELECT since_on FROM uscis_sample_cases WHERE receipt = ?").get(r) as { since_on: string }).since_on);
    expect(days).toEqual([...days].sort().reverse());
    for (const desc of [false, true]) {
      const byForm = every(db, { group: null, form: null, sort: "form", desc, page: 1, per: 5 });
      const forms = byForm.map((r) => (db.prepare("SELECT form FROM uscis_sample_cases WHERE receipt = ?").get(r) as { form: string | null }).form);
      expect(forms.slice(forms.indexOf(null))).toEqual(forms.filter((f) => f === null));
    }
  });

  it("counts each filter's choices with the other filter applied", () => {
    const f = blockNumbersFacets(counts, { group: "approved", form: null });
    expect(f.all).toBe(40);
    expect(f.total).toBe(10);
    // The groups keep the site's status order, whatever the form filter.
    expect(f.groups.map((g) => g.grp)).toEqual(["approved", "denied", "rfe", "waiting"]);
    expect(f.forms.reduce((n, x) => n + x.n, 0)).toBeLessThanOrEqual(10);
  });
});

describe("the block list's address", () => {
  it("opens a link written before the filters as it did", () => {
    expect(readBlockNumbersAsk({ page: "4", per: "100" })).toEqual({
      group: null, form: null, sort: "receipt", desc: false, page: 4, per: 100, at: null,
    });
    const ask = readBlockNumbersAsk({ page: "2", per: "50", at: "IOE0000000012" });
    expect(blockNumbersHref(BLOCK, ask, { page: 3 })).toBe(`/uscis-receipt-blocks/${BLOCK}/numbers?page=3&per=50&at=IOE0000000012`);
  });

  it("reads a group in the site's status code and a form whatever its case, and refuses the rest", () => {
    const ask = readBlockNumbersAsk({ group: "Approved", form: "i-129cw", sort: "since", dir: "asc" });
    expect(ask).toMatchObject({ group: "approved", form: "I-129CW", sort: "since", desc: false });
    expect(readBlockNumbersAsk({ group: "nope", form: "<script>", sort: "drop table", per: "9999" })).toMatchObject({
      group: null, form: null, sort: "receipt", per: 25,
    });
  });

  it("writes only what differs from the defaults, and a new choice starts at page 1", () => {
    const base = readBlockNumbersAsk({});
    expect(blockNumbersHref(BLOCK, base, {})).toBe(`/uscis-receipt-blocks/${BLOCK}/numbers`);
    const deep = { ...base, page: 5 };
    expect(blockNumbersHref(BLOCK, deep, { group: "rfe" })).toBe(`/uscis-receipt-blocks/${BLOCK}/numbers?group=rfe`);
    const sorted = blockNumbersHref(BLOCK, base, { sort: "checked", desc: true });
    expect(readBlockNumbersAsk(Object.fromEntries(new URL(sorted, "https://x.test").searchParams))).toMatchObject({ sort: "checked", desc: true, page: 1 });
  });
});

describe("a status bar's group opens its numbers", () => {
  it("names the status and the form, and leaves out a group no one list holds", () => {
    expect(blockGroupHref("IOE09500", "approved", "I-765")).toBe("/uscis-receipt-blocks/IOE09500/numbers?group=approved&form=I-765");
    expect(blockGroupHref("IOE09500", "waiting")).toBe("/uscis-receipt-blocks/IOE09500/numbers?group=waiting");
    expect(blockGroupHref("IOE09500", "other")).toBeUndefined();
  });
});
