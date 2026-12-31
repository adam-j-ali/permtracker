import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const step = (id: string, label: string, median: number) => ({
  id, label, group: "consular", verified: false, n: 6, windowDays: 365, median, p25: median - 5, p75: median + 5, before: null, allTime: 6, months: [],
});
const steps = [
  step("nvc-complete", "NVC case created to documents accepted", 74),
  step("ds260-complete", "DS-260 submitted to NVC documents accepted", 31),
];

vi.mock("@/lib/db/reportedSummary", () => ({
  stepHeld: async () => undefined,
  placeHeld: async () => undefined,
  howSoonHeld: async () => undefined,
  getEveryPostReports: async () => null,
  getReportedSummary: async () => ({
    today: "2026-12-24",
    headline: { cases: 6, heard: 6, heardDays: 365, greenCards30: 0, i140s30: 0, perm30: 0 },
    steps,
    side: [],
  }),
  getSincePause: async () => null,
}));
vi.mock("@/lib/db/consularPosts", () => ({
  getConsularIndex: async () => ({ asOf: null, posts: [], issuedTo: null }),
  getCaughtUpHistory: async () => [],
  getPostIssuedMonths: async () => null,
  getWorkPosts: async () => [],
}));
// The parts that read the database themselves, or need a browser's address: none of them draws a reported step.
vi.mock("@/components/consular/NvcNow", () => ({ NvcNow: () => null }));
vi.mock("@/components/consular/NivByPost", () => ({ NivByPost: () => null }));
vi.mock("@/components/consular/ConsularPauseNote", () => ({ ConsularPauseNote: () => null }));
vi.mock("@/components/consular/NewestMonthByPost", () => ({ NewestMonthByPost: () => null }));
vi.mock("@/components/consular/ConsularPostsTable", () => ({ ConsularPostsTable: () => null, ConsularVisaCount: () => null }));
vi.mock("@/components/consular/InterviewPostPicker", () => ({ InterviewPostPicker: () => null }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/components/tools/ToolPageFooter", () => ({ ToolPageFooter: () => null }));

describe("the consulates page", () => {
  it("draws the National Visa Center's own waits from people's reports", async () => {
    const { default: Page } = await import("../page");
    const said = render(await Page()).container.textContent ?? "";
    for (const words of ["NVC case created to documents accepted", "half done within 74 days", "DS-260 submitted to NVC documents accepted", "half done within 31 days"]) {
      expect(said).toContain(words);
    }
  });
});
