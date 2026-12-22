import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearSearchAnswers, keptCounts, keptList } from "../answerCache";
import { parseSearch, type SearchQuery } from "../query";

const search = (qs: string, withheld?: unknown): SearchQuery => {
  const q = parseSearch(new URLSearchParams(qs)).query;
  return withheld === undefined ? q : ({ ...q, withheld } as SearchQuery);
};
const list = (total: number) => vi.fn(async () => ({ rows: [], total, page: 1, refused: [] }) as unknown as Awaited<ReturnType<Parameters<typeof keptList>[1]>>);

describe("search answers kept for a while", () => {
  beforeEach(() => clearSearchAnswers());

  it("reads the same search once, and another page of it again", async () => {
    const load = list(3);
    await keptList(search("q=acme"), load);
    await keptList(search("q=acme"), load);
    expect(load).toHaveBeenCalledTimes(1);
    await keptList(search("q=acme&page=2"), load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("never gives an answer from before a name was withheld", async () => {
    await keptList(search("q=acme", []), list(3));
    const after = list(0);
    expect((await keptList(search("q=acme", [{ kind: "employer", slug: "acme" }]), after)).total).toBe(0);
    expect(after).toHaveBeenCalledTimes(1);
  });

  it("asks again every time for a search that names a case", async () => {
    const load = list(1);
    for (const qs of ["q=G-100-26045-000001", "q=G-100-26045-000001", "numbers=G-100-26045-000001", "numbers=G-100-26045-000001"]) await keptList(search(qs), load);
    expect(load).toHaveBeenCalledTimes(4);
  });

  it("keeps each filter's counts apart, and never keeps counts it gave up on", async () => {
    const none = vi.fn(async () => null);
    await keptCounts(search("q=acme"), "status_group", none);
    const got = vi.fn(async () => [{ value: "approved", n: 2 }]);
    expect(await keptCounts(search("q=acme"), "status_group", got)).toEqual([{ value: "approved", n: 2 }]);
    await keptCounts(search("q=acme"), "status_group", got);
    expect(got).toHaveBeenCalledTimes(1);
    await keptCounts(search("q=acme"), "state", got);
    expect(got).toHaveBeenCalledTimes(2);
  });
});
