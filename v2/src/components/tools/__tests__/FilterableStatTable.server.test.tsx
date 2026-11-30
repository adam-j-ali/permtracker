import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { csvCapNote, facetOptionsOf, filterSortList, readListAsk } from "@/lib/lists/serverList";

import { FilterableStatTable, type Facet, type StatColumn } from "../FilterableStatTable";

interface Row {
  name: string;
  total: number;
  state: string | null;
  days: number | null;
}

const COLUMNS: StatColumn<Row>[] = [
  { key: "name", label: "Name", sortValue: (r) => r.name, render: (r) => r.name },
  { key: "total", label: "Total", numeric: true, sortValue: (r) => r.total, render: (r) => String(r.total) },
  { key: "days", label: "Days", numeric: true, sortValue: (r) => r.days, render: (r) => (r.days == null ? "none" : String(r.days)) },
];

const STATE_FACET: Facet<Row> = { key: "state", label: "State", value: (r) => r.state };

function base() {
  return {
    columns: COLUMNS,
    searchText: (r: Row) => r.name,
    searchPlaceholder: "Find",
    initialSort: "total",
    caption: "test table",
    noun: "employers",
  };
}

function bodyOrder(): string[] {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((tr) => tr.textContent ?? "");
}

// A route that pages a list of 260 with the same rules the real routes use (src/lib/lists/serverList.ts).
const LIST: Row[] = Array.from({ length: 260 }, (_, i) => ({
  name: `Employer ${String(i).padStart(3, "0")}`,
  total: 1_000 - i,
  state: i % 2 ? "CA" : "WA",
  days: i % 5 ? i : null,
}));
const SPEC = {
  sorts: { name: (r: Row) => r.name, total: (r: Row) => r.total, days: (r: Row) => r.days },
  facets: { state: (r: Row) => r.state },
  searchText: (r: Row) => r.name,
};
const asked: URLSearchParams[] = [];
let refuse = false;

async function fakeRoute(input: RequestInfo | URL): Promise<Response> {
  const p = new URL(String(input), "https://permtracker.app").searchParams;
  asked.push(p);
  if (refuse) {
    return new Response(
      JSON.stringify({
        error: "rate_limited",
        message: "You've read a great deal of this list from your connection. Narrow it with the filters above, or try again in about 12 minutes.",
      }),
      { status: 429, headers: { "Retry-After": "700" } },
    );
  }
  const ask = readListAsk(p, SPEC, { sort: "total", desc: true, limit: 25 });
  const sorted = filterSortList(LIST, SPEC, ask);
  if (ask.csv) return new Response("name,total\n", { headers: { "Content-Disposition": 'attachment; filename="t.csv"' } });
  return new Response(
    JSON.stringify({
      rows: sorted.slice(ask.offset, ask.offset + ask.limit),
      offset: ask.offset,
      matched: sorted.length,
      all: LIST.length,
      facetOptions: facetOptionsOf(LIST, SPEC),
      csvNote: csvCapNote(sorted.length),
      suggestions: [],
    }),
    { headers: { "Content-Type": "application/json" } },
  );
}

function server(listTotal = LIST.length) {
  asked.length = 0;
  refuse = false;
  vi.stubGlobal("fetch", vi.fn(fakeRoute));
  return { endpoint: "/api/test-list", listTotal };
}

afterEach(() => vi.unstubAllGlobals());

describe("FilterableStatTable on a server-paged list (Nov 29 2026: one page per request)", () => {
  it("draws the seed with no request, then asks for one page, never the whole list, on the first sort", async () => {
    const serverList = server();
    render(<FilterableStatTable rows={LIST.slice(0, 50)} totalCount={LIST.length} serverList={serverList} {...base()} pageSize={25} />);
    expect(asked).toHaveLength(0);
    expect(bodyOrder()[0]).toContain("Employer 000");
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/All 260 employers/));
    expect(asked.length).toBeGreaterThan(0);
    for (const p of asked) expect(Number(p.get("limit"))).toBeLessThanOrEqual(100);
    const last = asked.at(-1)!;
    expect(last.get("sort")).toBe("name");
    expect(last.get("dir")).toBe("asc");
    expect(bodyOrder()[0]).toContain("Employer 000");
    expect(bodyOrder()).toHaveLength(25);
  });

  it("asks the route for the next page's rows, and the pager counts the whole list", async () => {
    const serverList = server();
    render(<FilterableStatTable rows={LIST.slice(0, 50)} totalCount={LIST.length} serverList={serverList} {...base()} pageSize={25} />);
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/All 260/));
    fireEvent.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(bodyOrder()[0]).toContain("Employer 025"));
    expect(asked.at(-1)!.get("offset")).toBe("25");
  });

  it("searches and filters on the route, with the count against the whole list", async () => {
    const serverList = server();
    render(
      <FilterableStatTable rows={LIST.slice(0, 50)} totalCount={LIST.length} serverList={serverList} {...base()} facets={[STATE_FACET]} pageSize={25} />,
    );
    fireEvent.change(screen.getByRole("combobox", { name: /State/ }), { target: { value: "CA" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/130 of 260 employers match/));
    expect(asked.at(-1)!.get("f-state")).toBe("CA");
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "Employer 25" } });
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/5 of 260 employers match/));
    expect(asked.at(-1)!.get("q")).toBe("Employer 25");
  });

  it("takes a page of All in requests of 100 at most", async () => {
    const serverList = server();
    render(<FilterableStatTable rows={LIST.slice(0, 50)} totalCount={LIST.length} serverList={serverList} {...base()} pageSize={25} />);
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    await waitFor(() => expect(screen.getByRole("status").textContent).toMatch(/All 260/));
    asked.length = 0;
    fireEvent.change(screen.getByRole("combobox", { name: /Rows/ }), { target: { value: "0" } });
    await waitFor(() => expect(bodyOrder()).toHaveLength(260));
    expect(asked.map((p) => [p.get("offset"), p.get("limit")])).toEqual([
      ["0", "100"],
      ["100", "100"],
      ["200", "60"],
    ]);
  });

  it("downloads the CSV from the route in the order shown, and says above the button when it holds the first 1,000 of more", async () => {
    const serverList = server(16_204);
    URL.createObjectURL = vi.fn(() => "blob:t");
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    render(
      <FilterableStatTable
        rows={LIST.slice(0, 50)}
        totalCount={16_204}
        serverList={serverList}
        {...base()}
        csv={{ filename: "t.csv", header: ["name"], row: (r: Row) => [r.name] }}
      />,
    );
    expect(screen.getByText("The first 1,000 of 16,204 rows, in the order shown.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Download CSV/ }));
    await waitFor(() => expect(click).toHaveBeenCalled());
    const file = asked.find((p) => p.get("format") === "csv")!;
    expect(file.get("sort")).toBe("total");
    expect(file.get("dir")).toBe("desc");
    click.mockRestore();
  });

  it("shows the route's words when it refuses a page, with a way to try again, and keeps the seed", async () => {
    const serverList = server();
    render(<FilterableStatTable rows={LIST.slice(0, 50)} totalCount={LIST.length} serverList={serverList} {...base()} pageSize={25} />);
    refuse = true;
    fireEvent.click(screen.getByRole("button", { name: /Name/ }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/read a great deal of this list/));
    expect(screen.getByRole("button", { name: /Try again/ })).toBeInTheDocument();
    expect(bodyOrder().length).toBeGreaterThan(0);
  });
});

describe("FilterableStatTable's CSV on a list the browser holds whole", () => {
  it("holds at most 1,000 rows and says so above the button and in the file's name", async () => {
    const many: Row[] = Array.from({ length: 1_200 }, (_, i) => ({ name: `E${i}`, total: i, state: null, days: null }));
    let blob: Blob | null = null;
    let name = "";
    URL.createObjectURL = vi.fn((b: Blob) => {
      blob = b;
      return "blob:t";
    });
    URL.revokeObjectURL = vi.fn();
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      name = this.download;
    });
    render(<FilterableStatTable rows={many} {...base()} csv={{ filename: "list.csv", header: ["name"], row: (r: Row) => [r.name] }} />);
    expect(screen.getByText("The first 1,000 of 1,200 rows, in the order shown.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Download CSV/ }));
    expect(name).toBe("list-first-1000-of-1200.csv");
    click.mockRestore();
    expect(blob).not.toBeNull();
    const text = await (blob as unknown as Blob).text();
    expect(text.split("\n")).toHaveLength(1_001);
  });
});
