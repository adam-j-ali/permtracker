import { describe, expect, it } from "vitest";
import { industryFrames, industryName, industryTitle, industryTitleName } from "@/lib/industryTitle";
import { fitTitle } from "@/lib/pageTitle";

describe("industryTitle", () => {
  it("leads with the code the way people search it, then the industry", () => {
    // Search Console, three months to Nov 30 2026: "naics code 541710" at 12, "naics code 722110" at 10. The page
    // Google showed 226 times with no click read "PERM in Offices of Mental Health Practitioners (except Physi" (Oct).
    const t = industryTitle("Offices of Mental Health Practitioners (except Physicians)", "621330");
    expect(t).toBe("NAICS Code 621330: Offices of Mental Health Practitioners");
    expect(t.length).toBeLessThanOrEqual(60);
  });

  it("keeps the code whole when the name is too long, and never cuts a word", () => {
    const label =
      "Instruments and Related Products Manufacturing for Measuring, Displaying, and Controlling Industrial Process Variables";
    const t = industryTitle(label, "334513");
    expect(t.startsWith("NAICS Code 334513: ")).toBe(true);
    expect(t.endsWith("Industrial Process Variables")).toBe(true);
    const fitted = fitTitle(industryTitleName(label, "334513"), industryFrames("334513"));
    expect(fitted.title.startsWith("NAICS Code 334513: Instruments and Related")).toBe(true);
    expect(fitted.title.length).toBeLessThanOrEqual(60);
    expect(fitted.title).not.toMatch(/\b(and|for|of)…$/);
  });

  it("names a code Census never listed by what the page holds, never by the code twice", () => {
    expect(industryTitleName("NAICS 999990", "999990")).toBe("PERM Filings");
    expect(industryTitle("NAICS 999990", "999990")).toBe("NAICS Code 999990: PERM Filings");
    expect(industryTitleName("Computing Infrastructure Providers (group 518)", "518299")).toBe("Computing Infrastructure Providers");
  });

  it("keeps every word of the name, whatever its length", () => {
    for (const [label, code] of [
      ["Software Publishers", "513210"],
      ["Engineering Services", "541330"],
      ["Media Streaming Distribution Services, Social Networks, and Other Media Networks and Content Providers", "516210"],
    ] as const) {
      expect(industryTitle(label, code)).toContain(label);
      expect(industryTitle(label, code)).toContain(code);
    }
  });
});

describe("industryName", () => {
  it("drops a parenthetical and leaves the rest", () => {
    expect(industryName("Computing Infrastructure Providers (group 518)")).toBe("Computing Infrastructure Providers");
    expect(industryName("Software Publishers")).toBe("Software Publishers");
  });

  it("keeps a name that is nothing but a parenthetical", () => {
    expect(industryName("(unknown)")).toBe("(unknown)");
  });
});
