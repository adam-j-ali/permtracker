import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { PremiumSpeedDoc } from "@/lib/premiumSpeed";

const by = (days: Record<number, number>) => Array.from({ length: 17 }, (_, d) => days[d] ?? 0);
const DOC: PremiumSpeedDoc = {
  as_of: "2026-12-20", through: "2026-12-20", cap: 16, min_week: 100, dated: [100, 900], undated: 0, rule: [778, 530, 220],
  weeks: [["2026-12-07", by({ 9: 100, 12: 300, 13: 100 })], ["2026-12-14", by({ 9: 100, 10: 300, 13: 100 })]],
};
const getPremiumSpeed = vi.fn();
vi.mock("@/lib/db/uscisSample", () => ({ getPremiumSpeed: () => getPremiumSpeed(), getSamplePremium: async () => null }));
vi.mock("@/lib/db/uscisQuarterly", () => ({ getPremiumRequests: async () => [] }));
vi.mock("@/components/data/DataProvenance", () => ({ DataProvenance: () => null }));
vi.mock("@/hooks/useStepFigures", () => ({ useStepFigures: () => ({ figures: { premiumI140: [9, 13] }, failed: false }) }));
vi.mock("@/lib/readerToday", () => ({ readerToday: () => "2026-11-20" }));

const { PremiumSpeedLine } = await import("../PremiumSpeed");
const { PremiumNote } = await import("@/components/cases/detail/PremiumNote");
const Page = (await import("@/app/(site)/(public)/premium-processing/page")).default;

beforeEach(() => {
  getPremiumSpeed.mockReset().mockResolvedValue(DOC);
});

describe("how long premium I-140s take, where it shows", () => {
  it("stands first under the premium page's answer, a tip on every bar, the week's move in words", async () => {
    const { container } = render(await Page());
    const title = screen.getByRole("heading", { level: 2, name: /Most premium I-140s are approved in 10 to 12 business days/ });
    expect(container.querySelector("h2")).toBe(title);
    expect(container.querySelectorAll("#i140-speed [data-tip]")).toHaveLength(8);
    expect(screen.getByText(/2 business days faster than the week before/)).toBeInTheDocument();
    expect(container.querySelector("#i140-speed")).toHaveTextContent("USCIS never says which cases are premium");
  });

  it("leaves the premium page whole before the count's first run, or when its read fails", async () => {
    getPremiumSpeed.mockRejectedValue(new Error("down"));
    const { container } = render(await Page());
    expect(container.querySelector("#i140-speed")).toBeNull();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Premium processing");
  });

  it("is one line on the I-140 page, and nothing without the count", () => {
    const { container, unmount } = render(<PremiumSpeedLine doc={DOC} />);
    expect(container).toHaveTextContent("With premium processing, most I-140s are approved in 10 to 12 business days.");
    unmount();
    expect(render(<PremiumSpeedLine doc={null} />).container).toBeEmptyDOMElement();
  });

  it("gives a saved case its usual days beside the last day, which stays the clock's own", () => {
    const { container } = render(<PremiumNote caseData={{ i140PremiumProcessing: true, i140ReceiptDate: "2026-11-16" }} />);
    expect(container).toHaveTextContent("between November 30, 2026 and December 4, 2026");
    expect(container).toHaveTextContent("by Tuesday, December 8, 2026");
  });
});
