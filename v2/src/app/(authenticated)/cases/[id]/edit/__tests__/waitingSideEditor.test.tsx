import { describe, it, expect, beforeEach, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { useRouter } from "next/navigation";
import { useQuery } from "convex/react";

import EditCasePage from "../page";

const side: { value: "waiting" | "managing" | null } = { value: null };

vi.mock("next/navigation", () => ({
  useParams: vi.fn(() => ({ id: "case-1" })),
  useRouter: vi.fn(),
  useSearchParams: vi.fn(() => new URLSearchParams()),
  usePathname: vi.fn(() => "/cases/case-1/edit"),
}));
vi.mock("convex/react", () => ({
  useQuery: vi.fn(),
  useMutation: vi.fn(() => vi.fn()),
  useConvex: vi.fn(() => ({ query: vi.fn().mockResolvedValue({ duplicates: [] }) })),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() }, updateToastAuthState: vi.fn() }));
vi.mock("@/components/forms/CaseForm", () => ({ CaseForm: () => <div data-testid="case-form" /> }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({
  useOnboardingOptional: () => (side.value ? { side: side.value } : null),
}));

const caseRow = { _id: "case-1", _creationTime: 1, employerName: "Acme", caseStatus: "pwd", progressStatus: "working" };

describe("a waiting person's own case is edited in their own editor", () => {
  const replace = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    (useRouter as ReturnType<typeof vi.fn>).mockReturnValue({ push: vi.fn(), back: vi.fn(), replace });
  });

  it("opens the case page, at what it holds, instead of the case manager's form", () => {
    side.value = "waiting";
    (useQuery as ReturnType<typeof vi.fn>).mockReturnValue(caseRow);
    render(<EditCasePage />);
    expect(replace).toHaveBeenCalledWith("/cases/case-1?edit=1");
    expect(screen.queryByTestId("case-form")).toBeNull();
  });

  it("keeps the sample case and the managing side in the form", () => {
    side.value = "waiting";
    (useQuery as ReturnType<typeof vi.fn>).mockReturnValue({ ...caseRow, isSample: true });
    const { unmount } = render(<EditCasePage />);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("case-form")).toBeTruthy();
    unmount();
    side.value = "managing";
    (useQuery as ReturnType<typeof vi.fn>).mockReturnValue(caseRow);
    render(<EditCasePage />);
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("case-form")).toBeTruthy();
  });
});
