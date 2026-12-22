import { describe, expect, it } from "vitest";

import { coverNote, coversFrom, uncovered } from "../covers";

const month = (program: string, lens: string, m: string, n: number) => ({ program, lens, month: m, first: `${m}-02`, last: `${m}-28`, n: String(n) });
const covers = coversFrom([
  month("pwd", "filed", "2021-01", 9000),
  month("pwd", "filed", "2021-02", 9000),
  month("pwd", "filed", "2019-12", 1),
  month("perm", "filed", "2005-09", 1),
  month("perm", "filed", "2014-01", 5000),
  month("perm", "filed", "2014-02", 5000),
  month("pwd", "decided", "2022-10", 9000),
]);
const none = { filedFrom: null, filedTo: null, decidedFrom: null, decidedTo: null };

describe("which days a record covers", () => {
  it("rules a program out only when the whole range is before its first day", () => {
    expect([...uncovered(covers, { ...none, filedFrom: "2018-01-01", filedTo: "2018-12-31" })]).toEqual(["pwd"]);
    expect([...uncovered(covers, { ...none, filedFrom: "2018-01-01", filedTo: "2019-12-02" })]).toEqual([]);
    expect([...uncovered(covers, { ...none, filedFrom: "2018-01-01" })]).toEqual([]);
    expect([...uncovered(covers, { ...none, decidedTo: "2022-09-30" })]).toEqual(["pwd"]);
  });

  it("names the month each record begins in full, leaving the odd early case out", () => {
    expect(coverNote(covers, { ...none, filedFrom: "2018-01-01" }, [])).toContain("from January 2021");
    expect(coverNote(covers, { ...none, filedFrom: "2018-01-01" }, ["perm"])).toBeNull();
    expect(coverNote(covers, { ...none, filedFrom: "2022-01-01" }, [])).toBeNull();
    expect(coverNote(covers, none, [])).toBeNull();
  });
});
