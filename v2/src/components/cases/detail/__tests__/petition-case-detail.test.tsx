/**
 * A case whose category needs no labor certification (EB-1, a national interest waiver, EB-4, EB-5) on its page:
 * the I-140 and what follows, none of a PERM's steps, even with PERM dates kept from before its category changed.
 */
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { CaseDetailData } from "../case-detail-types";
import { GreenCardTab } from "../GreenCardTab";
import { PERM_ONLY_TABS, tabsHiddenFor } from "../CaseDetailTabs";
import { I140Tab } from "../I140Tab";
import { QuickStatsPanel } from "../QuickStatsPanel";
import { StageProgress } from "../StageProgress";
import { CaseRoadView } from "../CaseRoadView";
import { caseRoadView } from "@/lib/caseRoadView";

vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: vi.fn(() => undefined),
  useMutation: vi.fn(() => vi.fn()),
}));

const niw = (extra: Partial<CaseDetailData> = {}): CaseDetailData =>
  ({
    _id: "k577zsgc2hqkypgjp070hhnh458g4dyg",
    employerName: "",
    positionTitle: "Researcher",
    caseStatus: "i140",
    progressStatus: "filed",
    ebCategory: "EB-2-NIW",
    i140Category: "EB-2-NIW",
    createdAt: 1,
    // Kept from before the category changed, and hidden.
    pwdFilingDate: "2025-01-06",
    pwdDeterminationDate: "2025-03-03",
    pwdExpirationDate: "2026-06-30",
    eta9089CertificationDate: "2026-02-02",
    eta9089ExpirationDate: "2026-07-31",
    i140FilingDate: "2026-03-02",
    ...extra,
  }) as unknown as CaseDetailData;

/** Text that KeepWhole splits into pieces, matched whole. */
const whole = (text: string) => screen.getAllByText((_, el) => el?.textContent === text)[0]!;

describe("a no-PERM case's tabs", () => {
  it("hide the recruitment and the ETA 9089 and keep the I-140", () => {
    expect(tabsHiddenFor("petition")).toEqual(["recruitment", "eta9089"]);
    expect(tabsHiddenFor("family")).toEqual(PERM_ONLY_TABS);
    expect(tabsHiddenFor("perm")).toBeUndefined();
  });
});

describe("a no-PERM case's progress", () => {
  it("is three steps: the I-140, the path, the card", () => {
    render(<StageProgress caseStatus="i140" road="petition" />);
    const steps = screen.getAllByRole("listitem");
    expect(steps.map((s) => s.textContent?.replace(/^(Done|Now|Next): /, "").trim())).toEqual(["I-140", "I-485", "Complete"]);
    expect(steps[0]).toHaveAttribute("aria-current", "step");
  });
});

describe("a no-PERM case's overview", () => {
  it("walks the I-140 on its road, never a wage request or a PERM", () => {
    const { container } = render(<CaseRoadView steps={caseRoadView(niw())} />);
    const text = container.textContent ?? "";
    expect(text).toContain("I-140 filed");
    // The road lists the dates entered, then the steps ahead to the card.
    expect(text).toContain("Visa availability");
    expect(text.indexOf("I-140")).toBeLessThan(text.indexOf("Visa availability"));
    expect(text).not.toContain("Wage request");
    expect(text).not.toContain("PERM certified");
  });

  it("counts the I-140's days with USCIS instead of a PWD's expiry", () => {
    render(<QuickStatsPanel caseData={niw()} />);
    expect(screen.getByText("days with USCIS")).toBeInTheDocument();
    expect(screen.getByText("days since the I-140 was filed")).toBeInTheDocument();
    expect(screen.queryByText("PWD expires")).not.toBeInTheDocument();
    expect(screen.queryByText("ETA 9089 filed")).not.toBeInTheDocument();
  });
});

describe("a no-PERM case's I-140 tab", () => {
  it("shows no certification window, and says no labor certification comes first", () => {
    render(<I140Tab caseData={niw({ i140FilingDate: undefined, progressStatus: "working" })} />);
    expect(screen.queryByText(/I-140 filing window/i)).not.toBeInTheDocument();
    expect(whole("This category needs no labor certification. File the I-140 with USCIS when it's ready.")).toBeInTheDocument();
    expect(screen.queryByText(/PERM certified|Awaiting PERM certification/)).not.toBeInTheDocument();
  });

  it("dates the priority date from the I-140's filing", () => {
    render(<I140Tab caseData={niw()} />);
    expect(screen.getByTitle("The I-140's filing day")).toHaveTextContent("Mar 2, 2026");
  });
});

describe("a no-PERM case's green card tab", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for the I-140's filing day as the priority date, never the ETA 9089's", () => {
    render(<GreenCardTab caseData={niw({ i140FilingDate: undefined, countryOfBirth: "IN" } as Partial<CaseDetailData>)} />);
    expect(whole("The priority date is the I-140's filing day. Add it to read the line.")).toBeInTheDocument();
  });
});

it("reads a revoked I-140 as revoked, never approved, and says what can follow", () => {
  render(<I140Tab caseData={niw({ i140ApprovalDate: "2026-06-01", petitionRevokedDate: "2026-12-01" } as Partial<CaseDetailData>)} />);
  expect(screen.getAllByText("Revoked")).toHaveLength(2);
  expect(screen.queryByText("Approved")).toBeNull();
  expect(screen.getByRole("region", { name: "What can come after a revoked I-140" })).toBeInTheDocument();
});
