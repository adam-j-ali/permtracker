import { describe, expect, it } from "vitest";
import { EMPTY_QUERY } from "../search/query";
import { searchShape } from "../search/searchMiss";

describe("searchShape", () => {
  it("names the programs and the filters used, and carries nothing typed or picked", () => {
    const q = {
      ...EMPTY_QUERY,
      text: "acme widgets",
      numbers: ["G-100-30001-000001"],
      programs: ["pwd", "perm"] as (typeof EMPTY_QUERY)["programs"],
      employers: ["acme-inc"],
      wageMin: 91234,
      page: 3,
      court: { ...EMPTY_QUERY.court, on: true, filters: { ...EMPTY_QUERY.court.filters, judge: ["ABC"] } },
      records: { ...EMPTY_QUERY.records, set: "firms", filters: { name: ["acme"] } },
    } as unknown as typeof EMPTY_QUERY;
    expect(searchShape(q, "cases")).toEqual({ programs: "perm,pwd", filters: "employers,numbers,wageMin,words" });
    expect(searchShape(q, "records")).toEqual({ programs: "firms", filters: "name,numbers,words" });
    const sent = JSON.stringify((["cases", "courts", "records"] as const).map((p) => searchShape(q, p)));
    for (const value of ["acme", "G-100", "91234", "ABC"]) expect(sent).not.toContain(value);
  });

  it("says a bare search used no filter", () => {
    expect(searchShape(EMPTY_QUERY, "cases")).toEqual({ programs: "all", filters: "" });
  });
});
