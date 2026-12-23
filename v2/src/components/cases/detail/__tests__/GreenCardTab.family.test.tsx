import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { GreenCardTab, I130Card } from "../GreenCardTab";
import { StageProgress } from "../StageProgress";
import { QuickStatsPanel } from "../QuickStatsPanel";
import { CaseRoadView } from "../CaseRoadView";
import { caseRoadView } from "@/lib/caseRoadView";
import type { CaseDetailData } from "../case-detail-types";

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: vi.fn(() => undefined),
  useMutation: vi.fn(() => vi.fn()),
}));

const family = (extra: Partial<CaseDetailData> = {}): CaseDetailData =>
  ({
    _id: "k577zsgc2hqkypgjp070hhnh458g4dyg",
    employerName: "",
    positionTitle: "",
    caseStatus: "i130",
    progressStatus: "filed",
    caseBasis: "family",
    familyCategory: "F2A",
    countryOfBirth: "MX",
    i130FilingDate: "2023-04-01",
    i130ReceiptNumber: "IOE0000000081",
    ...extra,
  }) as unknown as CaseDetailData;

const FAMILY_LINE = {
  ok: true,
  line: {
    set: "family",
    category: "F2A",
    country: "mexico",
    months: [
      { month: "2026-10", finalAction: "01FEB23", datesForFiling: "01JUN24" },
      { month: "2026-11", finalAction: "15FEB23", datesForFiling: "01JUL24" },
    ],
  },
};

/** Text that KeepWhole splits into pieces, matched whole. */
const whole = (text: string) => screen.getAllByText((_, el) => el?.textContent === text)[0]!;

it("says a petition held only by its receipt is filed", () => {
  const { rerender } = render(<I130Card caseData={family({ i130FilingDate: undefined })} />);
  expect(screen.getByText("Filed", { selector: ".head-badge" })).toBeInTheDocument();
  rerender(<I130Card caseData={family({ i130FilingDate: undefined, i130ReceiptNumber: undefined })} />);
  expect(screen.getByText("Not filed", { selector: ".head-badge" })).toBeInTheDocument();
});

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  fetchMock = vi.fn(async () => new Response(JSON.stringify(FAMILY_LINE), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a family case's green card tab", () => {
  it("starts with the I-130: its category, dates and receipt number", () => {
    render(<GreenCardTab caseData={family()} />);
    expect(whole("I-130, the relative's petition").closest("h2")).not.toBeNull();
    expect(whole("F2A, spouse or child of a green card holder")).toBeInTheDocument();
    expect(whole("I-130 filed")).toBeInTheDocument();
    expect(screen.getAllByText(/IOE0000000081/).length).toBeGreaterThan(0);
  });

  it("reads the family bulletin's line from the I-130's filing day, with no alert switch", async () => {
    render(<GreenCardTab caseData={family()} />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(String(fetchMock.mock.calls[0]![0])).toBe("/api/bulletin-line?set=family&category=F2A&country=mexico");
    expect(whole("Priority date Apr 1, 2023, the I-130's filing day.")).toBeInTheDocument();
    // The priority date (Apr 1 2023) is after the Final Action cutoff (Feb 15 2023) and before the Dates for Filing
    // one (Jul 1 2024): estimatePriorityDate reads the first as not current and the second as current.
    expect(await screen.findByText(/Not current yet on the Final Action chart/)).toBeInTheDocument();
    expect(screen.getByText("Current on the Dates for Filing chart.")).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });

  it("names no line for an immediate relative, and asks nothing of the bulletin", () => {
    render(<GreenCardTab caseData={family({ familyCategory: "IR" })} />);
    expect(
      whole("An immediate relative isn't in the visa bulletin: a visa is available as soon as the I-130 is approved."),
    ).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("borrows no employment-based I-485 figures", () => {
    render(<GreenCardTab caseData={family({ greenCardPath: "adjustment", i485FilingDate: "2025-01-02" })} />);
    expect(screen.queryByText(/processing time/i)).not.toBeInTheDocument();
  });
});

describe("a family case's progress", () => {
  it("is three steps: the I-130, the path, the card", () => {
    render(<StageProgress caseStatus="i130" road="family" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => s.textContent?.replace(/^(Done|Now|Next): /, "").trim())).toEqual(["I-130", "I-485", "Complete"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
  });

  it("marks the consulate as now once the case is there", () => {
    render(<StageProgress caseStatus="consular" path="consular" road="family" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps[1]).toHaveAttribute("aria-current", "step");
    expect(steps[1]!.textContent).toContain("Consulate");
  });
});

describe("a family case's overview", () => {
  it("walks the I-130 on its road, never a wage request", () => {
    const { container } = render(<CaseRoadView steps={caseRoadView(family({ createdAt: 1 } as Partial<CaseDetailData>))} />);
    const text = container.textContent ?? "";
    expect(text).toContain("I-130 filed");
    expect(text).toContain("Visa availability");
    expect(text.indexOf("I-130")).toBeLessThan(text.indexOf("Visa availability"));
    expect(text).not.toContain("Wage request");
    expect(text).not.toContain("PERM");
  });

  it("counts the I-130's days with USCIS instead of a PWD's expiry", () => {
    render(<QuickStatsPanel caseData={family({ createdAt: 1 } as Partial<CaseDetailData>)} />);
    expect(screen.getByText("days with USCIS")).toBeInTheDocument();
    expect(screen.getByText("days since the I-130 was filed")).toBeInTheDocument();
    expect(screen.queryByText("PWD expires")).not.toBeInTheDocument();
  });
});
