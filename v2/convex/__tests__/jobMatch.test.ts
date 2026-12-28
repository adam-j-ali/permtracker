/**
 * A search's match in memory (jobMatcher) is the finder's own SQL (titleMatches, placeSql, SAYS_SQL): one answer over
 * the same postings, or a follow would be told of jobs its search doesn't find, or miss ones it does.
 */
import { DatabaseSync } from "node:sqlite";

import { describe, expect, it } from "vitest";

import { SAYS_SQL, UNCLEAR, jobMatcher, matchable, placeSql, titleMatches, type JobPick, type SqlPart } from "../lib/jobMatch";

const TITLES = ["Registered Nurse (ICU)", "Nurse-Practitioner, Days", "NURSERY Attendant", "Secretary / Assistant", "Engineers, R&D", "Senior Engineer II", "Café Manager", "Head Coach, Tennis", "100% Remote Nurse", "Data_Analyst"];
const PLACES = [",TX,", ",TX,remote,", ""];
const SPONSORS = ["yes", "no", null] as const;
const TYPED = ["nurse", "Nurses", "engineering", "secretaries", "coaches", "r&d", "icu nurse", "senior engineer", "%", "data_", "CAFÉ", "café", "-"];
const PICKS: JobPick[] = [
  ...TYPED.map((title) => ({ title })),
  { place: "TX" }, { place: "remote" }, { place: UNCLEAR }, { says: "yes" }, { says: "unsaid" }, { title: "nurse", place: "TX", says: "no" },
];

const db = new DatabaseSync(":memory:");
db.exec("CREATE TABLE j (id INTEGER, title TEXT, states TEXT, sponsor TEXT)");
const rows = TITLES.flatMap((title) => PLACES.flatMap((states) => SPONSORS.map((sponsor) => ({ title, states, sponsor }))));
rows.forEach((r, i) => db.prepare("INSERT INTO j VALUES (?, ?, ?, ?)").run(i, r.title, r.states, r.sponsor));

describe("a search matched in memory", () => {
  it.each(PICKS)("finds what the SQL finds for %j", (pick) => {
    const parts: SqlPart[] = [
      ...(pick.title ? [titleMatches(pick.title)].filter((p) => p !== null) : []),
      ...(pick.place ? [placeSql(pick.place)] : []),
      ...(pick.says ? [{ sql: SAYS_SQL[pick.says], args: [] }] : []),
    ];
    const bySql = db.prepare(`SELECT id FROM j WHERE ${parts.map((p) => p.sql).join(" AND ") || "1"} ORDER BY id`).all(...parts.flatMap((p) => p.args)).map((r) => r.id);
    const matches = jobMatcher(pick);
    expect(rows.flatMap((r, i) => (matches(matchable(r)) ? [i] : []))).toEqual(bySql);
  });

  it("finds a singular title from a typed plural", () => {
    const finds = (title: string, posting: string) => jobMatcher({ title })(matchable({ title: posting, states: "", sponsor: null }));
    expect(finds("coaches", "Head Coach, Tennis")).toBe(true);
    expect(finds("secretaries", "Secretary / Assistant")).toBe(true);
    expect(finds("nurses", "Registered Nurse (ICU)")).toBe(true);
  });
});
