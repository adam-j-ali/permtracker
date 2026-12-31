import { beforeEach, describe, expect, it, vi } from "vitest";

const asked: Request[] = [];
let answer: Record<string, unknown> = {};
vi.mock("@/app/api/search/route", () => ({
  GET: async (request: Request) => {
    asked.push(request);
    return Response.json(answer);
  },
}));

const firm = { name: "Example, Smith & Lee LLP", slug: "example-smith-lee-llp" };
vi.mock("@/lib/db/nameSuggest", () => ({ nameCandidates: async (_kind: string, words: string) => (/^example/i.test(words) ? [firm] : []) }));

import { fileOnlyNote } from "@/lib/search/fileOnly";
import { EMPTY_QUERY } from "@/lib/search/query";

import { addressFor, listsFor, masterSearch, MasterSearchInputSchema } from "../masterSearch";

beforeEach(() => {
  asked.length = 0;
  answer = { total: 1, rows: [] };
});

describe("the assistant's search of every record", () => {
  it("finds a list from plain words", () => {
    expect(listsFor("wage requests").some((l) => l === "pwd")).toBe(true);
    expect(listsFor("zzqx").length).toBe(0);
  });

  it("answers USCIS receipts in counts alone, whatever rows the search sends", async () => {
    answer = { total: 2, rows: [{ receipt: "LIN3590000001", form: "I-140" }, { receipt: "LIN3590000002", form: "I-140" }] };
    const said = JSON.stringify(await masterSearch({ list: "uscis", filters: "form=I-140" }, null));
    expect(said).not.toContain("LIN35");
  });

  it("lets no filter set the view, the file format or the page's size", () => {
    expect(addressFor({ list: "warn-notices", sort: "-employees" }).params.toString()).toContain("employees-desc");
    const { params } = addressFor({ list: "uscis", filters: "form=I-140&view=records&format=csv&per=500&page=9999" });
    expect(params.get("format")).toBeNull();
    expect(params.get("view")).toBe("list");
    expect(params.get("page")).toBeNull();
    expect(Number(params.get("per"))).toBeLessThanOrEqual(10);
    expect(params.get("form")).toBe("I-140");
  });

  it("asks for a court by its name, and by its code as it is", () => {
    expect(addressFor({ list: "courts", filters: "court=miami" }).params.get("court")).toBe("~miami");
    expect(addressFor({ list: "courts", filters: "court=MIA" }).params.get("court")).toBe("MIA");
  });

  it("counts each search against the visitor's own address", async () => {
    await masterSearch({ list: "perm", filters: "state=TX" }, "203.0.113.7");
    expect(asked[0]!.headers.get("x-real-ip")).toBe("203.0.113.7");
  });

  it("says the newest month a record holds, so a table that fell behind isn't read as last month", async () => {
    answer = { total: 1, rows: [{ values: { month: "2026-02", place: "Mumbai" } }] };
    expect(await masterSearch({ list: "iv-issued", filters: "place=Mumbai&month=2026-11" }, null)).toMatchObject({ newestThisRecordHolds: "2026-02" });
    // The second read is the record's own newest row, whatever the person filtered by.
    expect(asked[1]!.url).not.toContain("Mumbai");
  });

  it.each([0, { n: 0, sums: {} }, { decisions: 0 }])("never lets an empty answer read as none existing (%j)", async (total) => {
    answer = { total, rows: [] };
    expect(String((await masterSearch({ list: "perm", filters: "state=TX" }, null)).suggestion)).toContain("never that none exist");
  });

  it("asks for a law firm by its name, an ampersand in it included, and answers with what the files leave out", async () => {
    // The search's own sentence: one that read as a filter it didn't understand would lose the whole answer.
    answer = { total: 1, rows: [], refused: [fileOnlyNote({ ...EMPTY_QUERY, programs: ["perm"], firms: [firm.slug] }, { perm: "2026-09-30" })] };
    const said = await masterSearch({ list: "perm", filters: "firm=Example, Smith & Lee LLP&decided_from=2026-11-01" }, null);
    const sent = new URL(asked[0]!.url).searchParams;
    expect(sent.get("firm_slug")).toBe(firm.slug);
    expect(sent.get("decided_from")).toBe("2026-11-01");
    expect(said).toMatchObject({ named: { firm: firm.name } });
    expect(said).not.toHaveProperty("error");
    expect(String(said.note)).toContain("September 30, 2026");
  });

  it("reads nothing when a name means no firm, rather than counting every firm's cases", async () => {
    expect(await masterSearch({ list: "perm", filters: "firm=zzqx" }, null)).toMatchObject({ error: 'No law firm goes by "zzqx".' });
    expect(asked).toHaveLength(0);
  });

  it("reads a list sent by its right name even when another fits the words better, and not one that fits none", async () => {
    expect(await masterSearch({ about: "I-140 RFE rate and denials by category NIW", list: "uscis-i140-class-country" }, null)).not.toHaveProperty("error");
    expect(await masterSearch({ about: "h1b denials by employer", list: "warn-notices" }, null)).toHaveProperty("error");
  });

  it("stops at the 1,000th row", () => {
    expect(MasterSearchInputSchema.safeParse({ list: "perm", page: 101 }).success).toBe(false);
  });
});
