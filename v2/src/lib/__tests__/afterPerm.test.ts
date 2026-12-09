import { describe, expect, it } from "vitest";

import { AFTER_PERM_STEPS, UPDATE_PAGES, pageLine, stepPages } from "@/lib/afterPerm";
import { AFTER_PERM, AFTER_PERM_GROUPS, PAGE_NAMES, SECTIONS, hubFor } from "@/lib/siteMap";

/** The After PERM hub (U1, Dec 1 2026): every step past PERM, every page in it named and described. */
describe("the After PERM hub", () => {
  it("walks every step past PERM, in the road's order", () => {
    expect(AFTER_PERM_STEPS.map((s) => s.group)).toEqual([...AFTER_PERM_GROUPS]);
    expect(AFTER_PERM_STEPS.map((s) => s.n)).toEqual([4, 5, 6, 6, 7]);
  });

  it("lists every page of those steps once, the update pages at the top and nowhere else", () => {
    const listed = AFTER_PERM_STEPS.flatMap((s) => stepPages(s.group).map((p) => p.href));
    const lead = UPDATE_PAGES.map((p) => p.href);
    const inGroups = SECTIONS.filter((s) => s.group !== "Calculators" && AFTER_PERM_GROUPS.has(s.group)).map((s) => s.href);
    expect(new Set([...listed, ...lead])).toEqual(new Set([...inGroups, ...lead]));
    expect(listed.filter((h) => lead.includes(h))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("says in a line what every page shows", () => {
    for (const s of AFTER_PERM_STEPS) for (const p of stepPages(s.group)) expect(pageLine(p), p.href).toBeTruthy();
    for (const p of UPDATE_PAGES) expect(PAGE_NAMES.has(p.href), p.href).toBe(true);
  });

  it("is the trail's parent for the steps past PERM and the USCIS lookups; the hub (/today) for the rest", () => {
    expect(hubFor("/i485-by-field-office/tampa")).toEqual(AFTER_PERM);
    expect(hubFor("/uscis-case-status")).toEqual(AFTER_PERM);
    expect(hubFor("/uscis-receipt-blocks/IOE0000")).toEqual(AFTER_PERM);
    expect(hubFor("/tools/priority-date-calculator")).toEqual(AFTER_PERM);
    expect(hubFor("/pwd-cases").href).toBe("/today");
    expect(hubFor("/perm-queue/2026-04").href).toBe("/today");
  });
});
