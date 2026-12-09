import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockUseQuery = vi.fn();
const mockSaveRole = vi.fn().mockResolvedValue(null);
vi.mock("convex/react", () => ({ useQuery: () => mockUseQuery(), useMutation: () => mockSaveRole }));
vi.mock("@/lib/errors", () => ({ handleOperationError: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

import AudienceBanner from "../AudienceBanner";

/**
 * The tape replaced the box in front of the sign-up form (Oct 26 2026): it shows inside the app to someone who
 * said they're waiting on their own case, chose Other, or skipped the question since Oct 6, and to nobody who files cases.
 */
describe("AudienceBanner", () => {
  const realStorage = window.localStorage;
  const OCT_20 = Date.parse("2026-10-20T12:00:00-04:00");
  const SEP_20 = Date.parse("2026-09-20T12:00:00-04:00");
  const profile = (jobTitle?: string, createdAt = OCT_20) => ({ _id: "profile_1", jobTitle, createdAt, _creationTime: createdAt });
  const banner = () => screen.queryByRole("region", { name: /who this app is for/i });

  beforeEach(() => {
    window.localStorage.clear();
  });
  afterEach(() => {
    Object.defineProperty(window, "localStorage", { value: realStorage, configurable: true });
  });

  it.each(["Waiting on my own case", "Other"])("stays away from %s: the dashboard is already their side", (role) => {
    mockUseQuery.mockReturnValue(profile(role));
    render(<AudienceBanner />);
    expect(banner()).not.toBeInTheDocument();
  });

  it("asks an account without a role whether it's their own case, records the answer in place, and never sends them to the case form", async () => {
    mockUseQuery.mockReturnValue(profile(undefined, OCT_20));
    render(<AudienceBanner />);
    expect(screen.queryByRole("link", { name: /add my case/i })).not.toBeInTheDocument();
    for (const link of screen.getAllByRole("link")) expect(link.getAttribute("href")).not.toBe("/cases/new");
    expect(screen.getByRole("link", { name: /i file cases/i })).toHaveAttribute("href", "/settings#role");
    await userEvent.click(screen.getByRole("button", { name: /yes, my own case/i }));
    expect(mockSaveRole).toHaveBeenCalledWith({ role: "Waiting on my own case" });
    expect(banner()).not.toBeInTheDocument();
  });

  it.each([["Immigration Attorney"], ["Paralegal"], ["HR Professional"], ["Employer/Petitioner"], ["Global Mobility counsel"]])(
    "stays away from %s",
    (role) => {
      mockUseQuery.mockReturnValue(profile(role));
      render(<AudienceBanner />);
      expect(banner()).not.toBeInTheDocument();
    },
  );

  it("shows to an account that skipped the role question since setup began asking it", () => {
    mockUseQuery.mockReturnValue(profile(undefined, OCT_20));
    render(<AudienceBanner />);
    expect(banner()).toBeInTheDocument();
  });

  // Dec 8 2026: such an account opens on its green card already (sideOf), so the tape no longer promises to move it there.
  it("says the dashboard already opens on their green card, and names the other side", () => {
    mockUseQuery.mockReturnValue(profile(undefined, OCT_20));
    render(<AudienceBanner />);
    expect(screen.getByText(/Your dashboard opens on your green card\./)).toBeInTheDocument();
    expect(screen.queryByText(/Say so, and your dashboard/)).not.toBeInTheDocument();
  });

  it("stays away from an older account that never gave a role (mostly firms)", () => {
    mockUseQuery.mockReturnValue(profile(undefined, SEP_20));
    render(<AudienceBanner />);
    expect(banner()).not.toBeInTheDocument();
  });

  it("renders nothing while the profile loads", () => {
    mockUseQuery.mockReturnValue(undefined);
    render(<AudienceBanner />);
    expect(banner()).not.toBeInTheDocument();
  });

  it("stays closed for this account once closed", async () => {
    mockUseQuery.mockReturnValue(profile(undefined, OCT_20));
    const { unmount } = render(<AudienceBanner />);
    await userEvent.click(screen.getByRole("button", { name: /close this notice/i }));
    expect(banner()).not.toBeInTheDocument();
    unmount();
    render(<AudienceBanner />);
    expect(banner()).not.toBeInTheDocument();
  });

  it("still shows, and still closes, when the browser refuses storage", async () => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new Error("SecurityError");
      },
    });
    mockUseQuery.mockReturnValue(profile(undefined, OCT_20));
    render(<AudienceBanner />);
    expect(banner()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /close this notice/i }));
    expect(banner()).not.toBeInTheDocument();
  });
});
