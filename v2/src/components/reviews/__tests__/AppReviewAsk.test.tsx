// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  path: "/cases/abc",
  account: { since: 0, rated: false } as { since: number; rated: boolean } | null,
  asked: 0,
  tap: vi.fn(async () => null),
  onboarding: { isLoading: false, showWizard: false, showTour: false, tourPhase: null as string | null },
}));

vi.mock("next/navigation", () => ({ usePathname: () => state.path }));
vi.mock("convex/react", () => ({
  useQuery: (_: unknown, args: unknown) => {
    if (args === "skip") return undefined;
    state.asked += 1;
    return state.account;
  },
  useMutation: () => state.tap,
}));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => state.onboarding }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

import { goodNewsSeen } from "@/lib/reviews/goodNews";
import { AppReviewAsk } from "../AppReviewAsk";

const wait = (seconds: number) => act(async () => void (await vi.advanceTimersByTimeAsync(seconds * 1000)));
const box = () => screen.queryByRole("region", { name: "How would you rate PERM Tracker?" });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2027-01-05T15:00:00Z"));
  window.localStorage.clear();
  state.path = "/cases/abc";
  state.account = { since: Date.parse("2026-12-01T00:00:00Z"), rated: false };
  state.asked = 0;
  state.tap.mockReset().mockResolvedValue(null);
  state.onboarding = { isLoading: false, showWizard: false, showTour: false, tourPhase: null };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the app's rating box", () => {
  it("stays away on an ordinary page, and doesn't ask the server", async () => {
    render(<AppReviewAsk />);
    await wait(120);
    expect(box()).toBeNull();
    expect(state.asked).toBe(0);
  });

  it("comes after good news without taking the cursor, and a tap counts at once and thanks in place", async () => {
    render(<AppReviewAsk />);
    act(() => goodNewsSeen());
    await wait(5);
    expect(box()).not.toBeNull();
    expect(document.activeElement).toBe(document.body);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "4 of 5" })));
    expect(state.tap).toHaveBeenCalledWith({ rating: 4 });
    expect(screen.getByText("Thank you. Your 4 of 5 is saved.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Write a few words" }).getAttribute("href")).toBe("/reviews?rating=4&from=app#write");
  });

  it("says so when the tap didn't save, and stays", async () => {
    state.tap.mockRejectedValue(new Error("offline"));
    render(<AppReviewAsk />);
    act(() => goodNewsSeen());
    await wait(5);
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "4 of 5" })));
    expect(screen.getByText("It didn't save. Try again.")).toBeTruthy();
  });

  it("never comes for someone who has rated, nor for a new account", async () => {
    for (const account of [{ since: 0, rated: true }, { since: Date.now() - 3_600_000, rated: false }, null]) {
      state.account = account;
      window.localStorage.clear();
      const { unmount } = render(<AppReviewAsk />);
      act(() => goodNewsSeen());
      await wait(30);
      expect(box()).toBeNull();
      unmount();
    }
  });

  it("never comes during setup or the tour", async () => {
    for (const over of [{ showWizard: true }, { showTour: true }, { tourPhase: "dashboard" }]) {
      state.onboarding = { isLoading: false, showWizard: false, showTour: false, tourPhase: null, ...over };
      const { unmount } = render(<AppReviewAsk />);
      act(() => goodNewsSeen());
      await wait(30);
      expect(box()).toBeNull();
      unmount();
    }
  });

  it("steps aside while a dialog is open", async () => {
    render(<AppReviewAsk />);
    act(() => goodNewsSeen());
    await wait(5);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    document.body.append(dialog);
    await wait(2);
    expect(box()).toBeNull();
    dialog.remove();
    await wait(2);
    expect(box()).not.toBeNull();
  });

  it("closed, it's gone for the visit and quiet for months", async () => {
    render(<AppReviewAsk />);
    act(() => goodNewsSeen());
    await wait(5);
    fireEvent.click(screen.getByRole("button", { name: "Close the rating box" }));
    act(() => goodNewsSeen());
    await wait(10);
    expect(box()).toBeNull();
    expect(Number(window.localStorage.getItem("pt-review-ask-quiet-until"))).toBeGreaterThan(Date.now() + 100 * 86_400_000);
  });
});
