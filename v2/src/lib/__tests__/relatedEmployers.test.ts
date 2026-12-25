import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import table from "../../../scripts/data/related_employers.json";
import { relatedCount, relatedGroupOf } from "../relatedEmployers";

describe("companies of one group, linked and never merged", () => {
  it("lists the others both ways, and nothing for an employer in no group", () => {
    expect(relatedGroupOf("whatsapp-inc")?.slugs).toContain("meta-platforms-inc");
    expect(relatedGroupOf("meta-platforms-inc")?.slugs).toContain("whatsapp-inc");
    expect(relatedGroupOf("deloitte-tax-llp")?.slugs).not.toContain("deloitte-tax-llp");
    expect(relatedGroupOf("google-llc")).toBeNull();
    // A shared word isn't a shared owner.
    expect(relatedGroupOf("intel-tutors-inc")).toBeNull();
    expect(relatedGroupOf("oculus-surgical-inc")).toBeNull();
  });

  it("leaves out the former name the page already links to", () => {
    expect(relatedGroupOf("meta-platforms-inc")?.slugs).not.toContain("facebook-inc");
    expect(relatedGroupOf("facebook-inc")?.slugs).not.toContain("meta-platforms-inc");
  });

  it("puts an employer in one group at most, each group with its source", () => {
    const all = table.groups.flatMap((g) => g.slugs);
    expect(new Set(all).size).toBe(all.length);
    for (const g of table.groups) expect(g.source.length).toBeGreaterThan(20);
  });

  it("counts each company in its own units, never as a sum", () => {
    expect(relatedCount({ slug: "a", name: "A", perm: 1, lca: 0, pwd: 0 })).toBe("1 PERM application decided since FY2024");
    expect(relatedCount({ slug: "a", name: "A", perm: 1527, lca: 0, pwd: 0 })).toBe("1,527 PERM applications decided since FY2024");
    expect(relatedCount({ slug: "a", name: "A", perm: null, lca: 3, pwd: 7 })).toBe("3 H-1B LCAs and 7 wage requests");
    expect(relatedCount({ slug: "a", name: "A", perm: null, lca: 0, pwd: 128 })).toBe("128 wage requests");
  });

  it("is on the published employer page and on the page of an employer with no PERM record", () => {
    const page = readFileSync("src/app/(site)/(public)/perm-employers/[slug]/page.tsx", "utf8");
    expect(page.match(/<RelatedEmployers\s/g)).toHaveLength(2);
    expect(page).toContain("getRelatedEmployers(canonicalSlug)");
    expect(page).toContain("getRelatedEmployers(slug)");
  });
});
