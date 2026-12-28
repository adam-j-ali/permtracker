import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { STATUS_ELSEWHERE, USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { statusPages } from "@/lib/uscisStatusPages";

const titles = USCIS_STATUS_GROUPS.flatMap((g) => g.titles);
const doc = {
  as_of: "2026-12-24",
  from: "2026-11-23",
  days: 31,
  window: 90,
  floor: 30,
  entries: titles.map((status) => ({ form: null, status, moves: 400, timed: 0, next: [] })),
};

vi.mock("@/lib/db/uscisSample", () => ({ getSampleNext: vi.fn(async () => doc), getSampleMonths: vi.fn(async () => null) }));
vi.mock("@/components/tools/StageNextStep", () => ({ StageClosingBox: () => null }));

describe("the statuses page", () => {
  it("links every status page the rule makes", async () => {
    const Page = (await import("@/app/(site)/(public)/uscis-case-statuses/page")).default;
    const { container } = render(await Page());
    const hrefs = new Set([...container.querySelectorAll("a")].map((a) => a.getAttribute("href")));
    const missing = statusPages(doc).filter((p) => !hrefs.has(`/uscis-case-statuses/${p.slug}`));
    expect(missing.map((p) => p.title)).toEqual([]);
    expect(hrefs.has(STATUS_ELSEWHERE["Next Step Is Adjudication"]!)).toBe(true);
  });
});
