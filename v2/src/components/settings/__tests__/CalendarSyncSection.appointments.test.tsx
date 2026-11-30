// @vitest-environment jsdom
/**
 * The green card's appointment switches in Settings, beside the deadline ones: shown once appointment sync is open
 * (APPOINTMENT_SYNC_OPEN, opened here by a mock), each saved on its own.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderWithProviders } from "../../../../test-utils/render-utils";

const mockUpdateProfile = vi.fn();
vi.mock("convex/react", () => ({
  useMutation: () => mockUpdateProfile,
  useAction: () => vi.fn(),
  useQuery: () => undefined,
}));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ replace: vi.fn() }),
}));
vi.mock("@/lib/toast", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
  updateToastAuthState: vi.fn(),
}));

const openFlag = { value: true };
vi.mock("@convex/lib/calendarTypes", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@convex/lib/calendarTypes")>();
  return {
    ...actual,
    get APPOINTMENT_SYNC_OPEN() {
      return openFlag.value;
    },
  };
});

const { default: CalendarSyncSection } = await import("../CalendarSyncSection");

const profile = {
  calendarSyncEnabled: true,
  calendarSyncPwd: true,
  calendarSyncEta9089: true,
  calendarSyncI140: true,
  calendarSyncRfe: true,
  calendarSyncRfi: true,
  calendarSyncRecruitment: true,
  calendarSyncFilingWindow: true,
  googleCalendarConnected: true,
  googleEmail: "test@example.com",
};

describe("the appointment switches", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    openFlag.value = true;
    mockUpdateProfile.mockResolvedValue(undefined);
  });

  it("shows biometrics and interviews beside the deadlines, off when the profile never set them (opt-in)", () => {
    renderWithProviders(<CalendarSyncSection profile={profile} />);
    expect(screen.getByText("Appointments to sync")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Biometrics appointments" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Interviews" })).not.toBeChecked();
  });

  it("turns an unset switch on with one click, saved on its own", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CalendarSyncSection profile={profile} />);
    await user.click(screen.getByRole("switch", { name: "Biometrics appointments" }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ calendarSyncBiometrics: true }));
  });

  it("reads a switch the profile set, and saves a change on its own", async () => {
    const user = userEvent.setup();
    renderWithProviders(<CalendarSyncSection profile={{ ...profile, calendarSyncBiometrics: true, calendarSyncInterviews: false }} />);
    expect(screen.getByRole("switch", { name: "Interviews" })).not.toBeChecked();
    expect(screen.getByRole("switch", { name: "Biometrics appointments" })).toBeChecked();
    await user.click(screen.getByRole("switch", { name: "Biometrics appointments" }));
    await waitFor(() => expect(mockUpdateProfile).toHaveBeenCalledWith({ calendarSyncBiometrics: false }));
  });

  it("shows neither while appointment sync is closed", () => {
    openFlag.value = false;
    renderWithProviders(<CalendarSyncSection profile={profile} />);
    expect(screen.queryByText("Appointments to sync")).not.toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Interviews" })).not.toBeInTheDocument();
  });
});
