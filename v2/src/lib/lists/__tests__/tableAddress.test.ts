import { describe, expect, it } from "vitest";

import { isOpeningView, readTableView, tableViewPatch, type TableAddressShape } from "../tableAddress";

const shape = (prefix = ""): TableAddressShape => ({
  prefix,
  sortKeys: ["name", "total", "wage"],
  descFirst: (k) => k !== "name",
  facetKeys: ["state", "size"],
  sizes: [10, 25, 50, 100, 250, 0],
  initialSort: "total",
  initialDesc: true,
});

describe("a table's view in the address", () => {
  it("reads the sort, the filters, the page and the rows a page a link names", () => {
    const v = readTableView("?sort=wage&dir=asc&state=CA&page=3&per=100&q=acme", shape());
    expect(v).toEqual({ sort: "wage", desc: false, page: 2, per: 100, facets: { state: "CA" }, q: "acme" });
    expect(isOpeningView(v, shape())).toBe(false);
  });

  it("opens an address it can't read in the table's own view, never a bigger or emptier one", () => {
    const v = readTableView("?sort=gone&page=-2&per=5000&state=", shape());
    expect(v).toEqual({ sort: "total", desc: true, page: 0, per: null, facets: {}, q: "" });
    expect(isOpeningView(v, shape())).toBe(true);
  });

  it("writes back exactly what it reads, and nothing for the opening view", () => {
    const s = shape("exits");
    const patch = tableViewPatch({ sort: "name", desc: false, page: 4, per: 0, facets: { size: "large" }, q: " a b " }, s);
    const address = new URLSearchParams(Object.entries(patch).filter((e): e is [string, string] => e[1] !== null));
    expect(address.toString()).toBe("exits-sort=name&exits-dir=asc&exits-page=5&exits-per=all&exits-size=large&exits-q=a+b");
    expect(readTableView(`?${address}`, s)).toEqual({ sort: "name", desc: false, page: 4, per: 0, facets: { size: "large" }, q: "a b" });
    expect(Object.values(tableViewPatch({ sort: "total", desc: true, page: 0, facets: {}, q: "" }, s)).every((v) => v === null)).toBe(true);
  });

  it("keeps two tables on one page apart", () => {
    const v = readTableView("?sort=wage&exits-sort=name", shape("exits"));
    expect(v.sort).toBe("name");
    expect(readTableView("?exits-sort=name", shape()).sort).toBe("total");
  });
});
