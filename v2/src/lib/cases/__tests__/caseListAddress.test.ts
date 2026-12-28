import { describe, expect, it } from "vitest";

import { caseListFilterArgs, getStoredFilters, parseURLFilters, parseURLPage, parseURLSort, setStoredFilters, setStoredGroup, viewFilters } from "@/app/(authenticated)/cases/cases-storage";

import { NavigateInputSchema } from "@/lib/ai/tools";
import type { CaseListFilters } from "@convex/lib/caseListTypes";

import { caseListHref, caseListParams, DEFAULT_SORT } from "../caseListAddress";

const read = (href: string) => new URLSearchParams(href.split("?")[1]);

describe("the case list's view as an address", () => {
  it("reads back as the view that wrote it, the kind of case included", () => {
    const filters = { status: "pwd", progressStatus: "filed", searchQuery: "A & B", favoritesOnly: true, duplicatesOnly: true, atNvc: true, activeOnly: false, kind: "h1b" } as const;
    const sort = { sortBy: "employer", sortOrder: "desc" } as const;
    const p = caseListParams(filters, sort, 3);
    expect(parseURLFilters(p)).toEqual(filters);
    expect(parseURLSort(p)).toEqual(sort);
    expect(parseURLPage(p)).toBe(3);
    expect(caseListParams({ activeOnly: true }, DEFAULT_SORT, 1).toString()).toBe("");
  });

  it("keeps a group's name in the tab alone: never in an address, never on the device", () => {
    const filters = { activeOnly: false, group: "Acme 2026" };
    const address = caseListParams(filters).toString();
    expect(address).not.toContain("Acme");
    setStoredFilters(filters);
    setStoredGroup(filters.group, address);
    expect(JSON.stringify(localStorage)).not.toContain("Acme");
    expect(viewFilters(new URLSearchParams(address)).group).toBe("Acme 2026");
    expect(getStoredFilters()?.group).toBe("Acme 2026");
    expect(viewFilters(new URLSearchParams("status=pwd")).group).toBeUndefined();
    setStoredGroup(undefined, address);
    expect(getStoredFilters()?.group).toBeUndefined();
  });

  it("sends every filter with Select all and Export, so a bulk delete never takes a case the list isn't showing", () => {
    const filters = { status: "pwd", progressStatus: "filed", searchQuery: "A", favoritesOnly: true, duplicatesOnly: true, activeOnly: true, kind: "h1b" } as const;
    expect(caseListFilterArgs(filters)).toEqual(filters);
  });

  it("opens a view for the assistant, never an empty address", () => {
    const p = read(caseListHref({}));
    expect(parseURLFilters(p).activeOnly).toBe(true);
    expect(p.toString()).not.toBe("");
    expect(p.has("open")).toBe(false);
    expect(read(caseListHref({ status: "pwd", open: "export" })).get("open")).toBe("export");
    expect(parseURLSort(read(caseListHref({ sortBy: "etaFiled", sortOrder: "desc" })))).toEqual({ sortBy: "etaFiled", sortOrder: "desc" });
  });

  it("asks for closed cases when the stage is closed or complete", () => {
    for (const status of ["closed", "complete"] as const) expect(parseURLFilters(read(caseListHref({ status }))).activeOnly).toBe(false);
    expect(parseURLFilters(read(caseListHref({ status: "pwd" }))).activeOnly).toBe(true);
    expect(parseURLFilters(read(caseListHref({ includeClosed: true }))).activeOnly).toBe(false);
  });

  it("lets the assistant ask for every filter the list has, and each reaches the address", () => {
    // Typed to the list's filters: a new one fails the typecheck here until it's given a value.
    // The group is left out: a name never goes in an address.
    const every: Required<Omit<CaseListFilters, "activeOnly" | "group">> = {
      status: "pwd",
      progressStatus: "filed",
      searchQuery: "A",
      favoritesOnly: true,
      duplicatesOnly: true,
      atNvc: true,
      visaStatus: "refused",
      kind: "h1b",
    };
    expect(NavigateInputSchema.parse({ path: "/cases", list: every }).list).toEqual(every);
    expect(parseURLFilters(read(caseListHref(every)))).toEqual({ ...every, activeOnly: true });
  });
});
