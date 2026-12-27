// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/** The waiting side's timeline draws every live case the account keeps, each under its own name. */
const at = (_creationTime: number) => ({ _creationTime });
const cases = [
  { ...at(1), _id: "perm", ownRoad: true, ownCase: true, caseBasis: "employment", eta9089FilingDate: "2026-04-14" },
  { ...at(2), _id: "k1", ownCase: true, caseBasis: "k1", k1FilingDate: "2025-10-01" },
  { ...at(3), _id: "family", ownCase: true, caseBasis: "family", i130FilingDate: "2025-01-10" },
  { ...at(4), _id: "h1b", ownCase: true, ownVisa: true, caseType: "h1b", h1bFilingDate: "2026-02-01" },
  { ...at(5), _id: "h2b", ownCase: true, caseType: "h2b", h2ApplicationDate: "2026-10-01" },
  { ...at(6), _id: "child", householdRole: "child", caseBasis: "employment", i485FilingDate: "2026-08-01" },
  { ...at(7), _id: "sample", isSample: true, caseBasis: "employment", eta9089FilingDate: "2026-04-14" },
  { ...at(8), _id: "closed", ownCase: true, caseStatus: "closed", caseBasis: "o1", o1FilingDate: "2026-04-14" },
];
vi.mock("convex/react", () => ({ useQuery: (ref: string) => (ref === "list" ? cases : undefined), useMutation: () => Object.assign(vi.fn(), { withOptimisticUpdate: () => vi.fn() }) }));
vi.mock("@convex/_generated/api", () => ({ api: { cases: { list: "list" }, timeline: { getPreferences: "p", getCasesForTimeline: "c", updatePreferences: "u" } } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/cases/useRoadWindow", () => ({ useRoadWindow: () => null }));
vi.mock("@/components/cases/useAccountNotices", () => ({ useAccountNotices: () => new Map() }));
vi.mock("@/components/cases/useAccountUpdates", () => ({ useAccountUpdates: () => ({ receipts: [] }) }));
vi.mock("@/components/cases/CaseCapNotice", () => ({ CaseCapNotice: () => null }));
vi.mock("@/components/cases/shared/SharedWithYouList", () => ({ SharedWithYouView: () => null, useSharedCases: () => [] }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => ({ side: "waiting" }) }));

import { TimelinePageClient } from "../TimelinePageClient";

describe("the waiting side's step by step timeline", () => {
  it("draws every live case, the road first and the family last, never the sample or a closed one", () => {
    render(<TimelinePageClient />);
    fireEvent.click(screen.getByRole("button", { name: "Step by step" }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your timeline");
    expect(screen.getByText("For your green card through a job")).toBeInTheDocument();
    const names = screen.getAllByRole("list", { name: /, step by step$/ }).map((r) => r.getAttribute("aria-label")?.replace(", step by step", ""));
    expect(names).toEqual(["Your timeline", "Your K-1 fiancé(e) visa", "Your green card through family", "Your H-1B", "Your H-2B", "Your child's case"]);
  });
});
