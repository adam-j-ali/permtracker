import { DatabaseSync } from "node:sqlite";

import { beforeAll, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ db: null as unknown, sql: [] as string[], args: [] as (string | number)[][], fetchedAt: 0 }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/publicData", () => ({
  getFreshness: async () => ({ "lca-status": { fetchedAt: h.fetchedAt }, "seasonal-status": { fetchedAt: h.fetchedAt } }),
}));
vi.mock("@/lib/db/client", () => ({
  rows: async (sql: string, args: (string | number)[] = []) => {
    h.sql.push(sql);
    h.args.push(args);
    return (h.db as DatabaseSync).prepare(sql).all(...args);
  },
}));

import { clearSettled, settledBefore } from "@/lib/db/heldRows";
import { getLcaBoardReads, getLcaNewestReads, WAIT_DAYS } from "@/lib/db/lcaBoard";
import { getSeasonalBoardReads, getSeasonalNewestReads } from "@/lib/db/seasonalBoard";
import { lcaDays, lcaReadAt, lcaToday } from "@/lib/lcaBoard";
import { h2aShortFrom, seasonalDayOf, seasonalDays, seasonalReading } from "@/lib/seasonalBoard";
import { easternDay, easternDaysBack } from "@convex/lib/time";

type LcaReads = Pick<Awaited<ReturnType<typeof getLcaBoardReads>>, "moves" | "asOf" | "now">;
type SeasonalReads = Pick<Awaited<ReturnType<typeof getSeasonalBoardReads>>, "filed" | "moves" | "asOf" | "now">;

const lcaLast = (r: LcaReads) => {
  const asOf = lcaReadAt(r.asOf, r.moves);
  return lcaToday(lcaDays(r.moves, asOf === null ? null : easternDay(asOf)), asOf, r.now).last;
};
const seasonalLast = (r: SeasonalReads) => {
  const short = h2aShortFrom(r.filed);
  const days = seasonalDays(r.moves, "all", r.asOf === null ? null : seasonalDayOf(r.asOf), short ? [{ code: "H-300", from: short }] : []);
  return seasonalReading(days, r.asOf, r.now).last;
};

/** 11 AM Eastern on a winter day. */
const at = (day: string) => Date.parse(`${day}T16:00:00Z`);

beforeAll(() => {
  const db = new DatabaseSync(":memory:");
  h.db = db;
  for (const t of ["lca", "seasonal"]) {
    db.exec(`CREATE TABLE ${t}_case_status (case_number TEXT PRIMARY KEY, filing_date TEXT, is_final INTEGER);
      CREATE INDEX ${t}_case_status_filed ON ${t}_case_status (filing_date, case_number);
      CREATE TABLE ${t}_case_events (case_number TEXT, changed_at INTEGER, from_status TEXT, to_status TEXT)`);
  }
  let id = 0;
  const add = (t: string, prefix: string, filed: string, moved: string | null, to = "") => {
    const c = `${prefix}-${String(++id).padStart(6, "0")}`;
    db.prepare(`INSERT INTO ${t}_case_status VALUES (?, ?, ?)`).run(c, filed, moved ? 1 : 0);
    if (moved) db.prepare(`INSERT INTO ${t}_case_events VALUES (?, ?, 'IN PROCESS', ?)`).run(c, at(moved), to);
  };
  for (const day of ["2026-11-30", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]) {
    for (let i = 0; i < 3; i++) add("lca", "I-200", "2026-12-10", day, "CERTIFIED");
    add("lca", "I-200", "2026-12-10", day, "DENIED");
    add("seasonal", "H-400", "2026-10-05", day, "FULL CERTIFICATION");
    // One H-2A application filed before the shortfall counts; one filed inside it doesn't.
    add("seasonal", "H-300", "2026-09-15", day, "FULL CERTIFICATION");
    add("seasonal", "H-300", "2026-11-20", day, "FULL CERTIFICATION");
  }
  // Certified months after it was filed, so its filing day is outside the range the board reads ahead.
  add("lca", "I-200", "2026-06-01", "2026-12-22", "CERTIFIED");
  for (let i = 0; i < 120; i++) add("seasonal", "JO-A-300", "2026-11-10", null);
});

describe("the newest day read on its own", () => {
  // Christmas Eve, the Monday after a holiday weekend, and a check that has been down for a week and a half.
  it.each([
    ["2026-12-24", "2026-12-24"],
    ["2026-12-28", "2026-12-28"],
    ["2027-01-04", "2026-12-24"],
  ])("agrees with the whole board on %s, read last on %s", async (today, read) => {
    const now = at(today);
    h.fetchedAt = at(read);
    expect(lcaLast(await getLcaNewestReads(now))).toEqual(lcaLast(await getLcaBoardReads(null, now)));
    expect(seasonalLast(await getSeasonalNewestReads(now))).toEqual(seasonalLast(await getSeasonalBoardReads(now)));
  });

  it("finds the day and leaves the short H-2A applications out", async () => {
    h.fetchedAt = at("2026-12-24");
    expect(lcaLast(await getLcaNewestReads(at("2026-12-24") + 1))).toMatchObject({ date: "2026-12-23", certified: 3, denied: 1 });
    // H-2B and the earlier H-2A application, not the one filed in the short month.
    expect(seasonalLast(await getSeasonalNewestReads(at("2026-12-24") + 1))).toMatchObject({ certified: 2 });
  });

  it("never runs the boards' heavier reads", async () => {
    h.fetchedAt = at("2026-12-24");
    h.sql.length = 0;
    await getLcaNewestReads(at("2026-12-24") + 2);
    await getSeasonalNewestReads(at("2026-12-24") + 2);
    expect(h.sql).toHaveLength(3);
    expect(h.sql.join(" ")).not.toMatch(/lca_case_status|is_final = 0/);
  });
});

describe("the boards' own reads", () => {
  const now = at("2026-12-24") + 3;
  const plain = (sql: string, ...args: (string | number)[]) => (h.db as DatabaseSync).prepare(sql).all(...args).map((r) => ({ ...r }));

  it("dates every certification by its filing day, one filed long before it included", async () => {
    const got = (await getLcaBoardReads(null, now)).waits;
    const want = plain(
      `SELECT e.changed_at AS t, s.filing_date AS f, COUNT(*) AS n FROM lca_case_events e JOIN lca_case_status s ON s.case_number = e.case_number
        WHERE e.to_status = 'CERTIFIED' AND e.changed_at >= ? GROUP BY t, f ORDER BY t, f`,
      easternDaysBack(now, WAIT_DAYS),
    );
    expect(want.some((w) => w.f === "2026-06-01")).toBe(true);
    expect([...got].sort((a, b) => a.t - b.t || a.f.localeCompare(b.f))).toEqual(want);
  });

  it("asks for the same moves all day, and for a whole oldest day", async () => {
    const windows = async (clock: number) => {
      h.args.length = 0;
      await getLcaBoardReads(null, clock);
      await getLcaNewestReads(clock);
      const { movesFrom } = await getSeasonalBoardReads(clock);
      expect(movesFrom).toBe(Date.parse("2026-11-18T05:00:00Z"));
      return h.args.filter((a) => a.some((x) => typeof x === "number"));
    };
    const early = await windows(Date.parse("2026-12-24T05:00:01Z"));
    expect(early.length).toBeGreaterThan(3);
    // 11:59 PM Eastern, already the next day by UTC.
    expect(await windows(Date.parse("2026-12-25T04:59:00Z"))).toEqual(early);
  });

  it("counts the same filings with the settled months held, and reads those months once", async () => {
    clearSettled();
    h.sql.length = 0;
    const want = plain("SELECT filing_date AS d, COUNT(*) AS n FROM lca_case_status GROUP BY d ORDER BY d").map((r) => [r.d, r.n]);
    expect((await getLcaBoardReads("2026-01-01", now)).filedByDay).toEqual(want);
    expect((await getLcaBoardReads("2026-01-01", now + 60_000)).filedByDay).toEqual(want);
    expect(h.sql.filter((q) => /filing_date < \?/.test(q))).toHaveLength(1);
    expect(settledBefore(now)).toBe("2026-10-01");
    expect(settledBefore(at("2027-01-15"))).toBe("2026-11-01");
  });
});
