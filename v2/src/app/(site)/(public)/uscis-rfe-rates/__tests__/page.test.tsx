import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import type { RfeMonth } from "@/lib/uscisRfe";

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ usePathname: () => "/uscis-rfe-rates", useSearchParams: () => new URLSearchParams(), useRouter: () => ({}) }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/data/PageBasics", () => ({ PageBasics: () => null }));
vi.mock("@/components/community/StepBothSources", () => ({ StepBothSources: () => null }));
vi.mock("@/lib/db/uscisRfe", () => {
  const month = (fy: number, m: number): RfeMonth => ({
    fy, month: m, visa: "h1b", received: 1_000, approved: 900, denied: 50, completions: 950, pending: null, rfeCompletions: 200, rfeApproved: 150, sourceFile: "f.csv",
  });
  return {
    getRfeMonths: async () => [2025, 2026].flatMap((fy) => [10, 11, 12].map((m) => month(fy, m))),
    getRfeSummary: async () => ({ asOf: "2025-12-31", quarterLabel: "FY2026 Q1", sourceFile: "f.csv" }),
  };
});
vi.mock("@/lib/db/uscisSample", () => ({
  getSampleSteps: async () => ({ as_of: "2026-12-24", since: "2026-11-25", days: 29, figures: [] }),
  getSampleRfe: async () => ({
    as_of: "2026-12-24",
    forms: [{ form: "I-140", cases: 241_485, asked: 23_667, blocks: 214, share: 9.8, low: 8.42, high: 11.18 }],
    months: [["2026-11", 1_522, 105, 9]],
  }),
}));

it("says what became of each month's I-140 requests, and why older ones aren't there", async () => {
  const { default: Page } = await import("../page");
  const said = renderToStaticMarkup(await Page()).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'").replace(/\u2011/g, "-").replace(/\s+/g, " ");
  expect(said).toContain("What became of each month's I-140 evidence requests");
  expect(said).toContain("We saw 1,522 requests arrive that were sent in November 2026. Of those, 105 (6.9%) ended in an approval, 9 (0.6%) ended another way and 1,408 (93%) were still open on December 24, 2026.");
  expect(said).toContain("We count the requests we saw arrive since November 25, 2026");
  expect(said).not.toContain("Of the 114 decided");
});
