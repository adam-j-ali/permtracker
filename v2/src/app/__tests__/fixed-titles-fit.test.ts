/**
 * Titles built from a fixed phrase fit what a search result shows (60 characters, the brand counted when it's kept):
 * the weekly site audit found the review-stage pages at 63 and 64 and /consular-posts at 63 (Dec 1 2026). Both now go
 * through fitTitle, so the brand gives way before the page's words do.
 */
import { describe, expect, it, vi } from "vitest";

import { reviewStages, stageTitle } from "@/components/rfi/stageMeta";
import { TITLE_LIMIT, TITLE_SUFFIX, metadataTitle } from "@/lib/pageTitle";

vi.mock("@/lib/db/reportedSummary", () => ({ getEveryPostReports: vi.fn(), getReportedSummary: vi.fn(), getSincePause: vi.fn() }));
vi.mock("@/lib/db/consularPosts", () => ({ getConsularIndex: vi.fn() }));
vi.mock("@/lib/db/visaIssuances", () => ({ monthName: (m: string) => m }));

const rendered = (t: string | { absolute: string }) => (typeof t === "string" ? `${t}${TITLE_SUFFIX}` : t.absolute);

describe("titles built from a fixed phrase", () => {
  it("every review stage's page title renders within the limit, its words kept whole", () => {
    const stages = reviewStages();
    expect(stages.length).toBeGreaterThan(3);
    for (const { status } of stages) {
      const fitted = stageTitle(status);
      expect(fitted.cut).toBe(false);
      expect(fitted.title).toMatch(/^PERM .+: how long cases wait$/);
      expect(rendered(metadataTitle(fitted)).length, fitted.title).toBeLessThanOrEqual(TITLE_LIMIT);
    }
  });

  it("the consulates page's title renders within the limit", async () => {
    const { metadata } = await import("@/app/(site)/(public)/consular-posts/page");
    const t = metadata.title as string | { absolute: string };
    expect(rendered(t)).toBe("US Consulate Immigrant Visa Wait Times | PERM Tracker");
    expect(rendered(t).length).toBeLessThanOrEqual(TITLE_LIMIT);
  });
});
