import { describe, expect, it } from "vitest";

import { ANSWER_LIMIT, compact, shortenedWords } from "../compact";
import { recordCatalogue } from "../recordCatalogue";

const months = (n: number) => Array.from({ length: n }, (_, i) => ({ month: `${2000 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`, approved: i, pad: "x".repeat(40) }));
const length = (v: unknown) => JSON.stringify(v).length;

describe("an assistant's answer is short enough to be read", () => {
  it("leaves an answer that fits as it came", () => {
    const data = { months: months(20) };
    expect(compact("getQueue", data)).toEqual({ data, cuts: [], slimmed: null });
  });

  it("keeps the figures and the newest twelve filing months of a receipt answer, under 12 KB", () => {
    const data = { total: 7, months: months(300) };
    const { data: short, cuts } = compact("getReceiptMonths", data);
    expect(length(short)).toBeLessThan(12_000);
    expect(short.total).toBe(7);
    expect(short.months).toEqual(data.months.slice(-12));
    expect(data.months).toHaveLength(300);
    expect(shortenedWords(cuts, "https://permtracker.app/v1/x")).toContain("months (12 of 300, the newest)");
  });

  it("keeps the newest blocks of the block list", () => {
    const blocks = Array.from({ length: 900 }, (_, i) => ({ block: `IOE${String(9000 + i).padStart(5, "0")}`, counted: i }));
    const short = compact("getReceiptBlocks", { blocks }).data.blocks as typeof blocks;
    expect(short.at(-1)).toEqual(blocks.at(-1));
    expect(length({ blocks: short })).toBeLessThan(12_000);
  });

  it("cuts inside each item before it drops items, and every case fits", () => {
    const forms = Array.from({ length: 8 }, (_, i) => ({ form: `F${i}`, history: months(120) }));
    const nested = compact("getUscisFigures", { forms }).data;
    expect(nested.forms).toHaveLength(8);
    expect(length(nested)).toBeLessThan(ANSWER_LIMIT);
    const names = Array.from({ length: 3_000 }, (_, i) => ({ slug: `judge-${i}`, name: "A name" }));
    const list = compact("listJudges", { judges: names }).data;
    expect((list.judges as unknown[])[0]).toEqual(names[0]);
    expect(length(list)).toBeLessThan(ANSWER_LIMIT);
  });

  it("keeps every subject's newest figure in a long table of periods", () => {
    const figures = Array.from({ length: 40 }, (_, i) => i).flatMap((item) =>
      Array.from({ length: 30 }, (_, q) => ({ table: "countries", item: `c${item}`, measure: "approved", period: String(1997 + q), value: q })),
    );
    const short = compact("getUscisFigures", { figures }).data.figures as typeof figures;
    expect(new Set(short.map((r) => r.item)).size).toBe(40);
    expect(short.filter((r) => r.period === "2026")).toHaveLength(40);
    expect(length({ figures: short })).toBeLessThan(ANSWER_LIMIT);
  });

  it("never cuts where a figure came from, and names the addresses it left out", () => {
    const sources = Array.from({ length: 8 }, (_, i) => `https://example.gov/${i}`);
    const posts = Array.from({ length: 100 }, (_, i) => ({ slug: `post-${i}`, note: "x".repeat(400) }));
    const { data, cuts } = compact("listCourts", { sources, note: "Cases we checked, a sample.", courts: posts });
    expect(data.sources).toEqual(sources);
    expect(data.note).toBe("Cases we checked, a sample.");
    expect(shortenedWords(cuts, "https://permtracker.app/v1/consulates")).toContain("post-99");
  });

  it("keeps every consulate, each by its lines", () => {
    const line = { asPrinted: "Dec-2026", month: "2026-12", monthsBehind: 0 };
    const posts = Array.from({ length: 144 }, (_, i) => ({ slug: `post-${i}`, name: `Post ${i}`, scheduling: { employment: line, family: null }, issuedLast12Months: i, url: "x".repeat(200) }));
    const { data, slimmed } = compact("listConsulates", { posts });
    expect(data.posts).toHaveLength(144);
    expect((data.posts as unknown[])[1]).toEqual({ slug: "post-1", employment: "Dec-2026", family: null, issuedLast12Months: 1 });
    expect(slimmed).toContain("by slug");
  });

  it("names every record list and field in the catalogue", () => {
    const whole = recordCatalogue();
    const { data } = compact("listRecordLists", whole);
    expect((data.lists as { list: string }[]).map((l) => l.list)).toEqual(whole.lists.map((l) => l.list));
    expect(length(data)).toBeLessThan(ANSWER_LIMIT);
  });
});
