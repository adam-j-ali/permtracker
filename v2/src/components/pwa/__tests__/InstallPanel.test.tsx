import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { InstallPanel } from "../InstallPanel";
import { listenForInstallPrompt, resetInstallPromptForTests } from "@/lib/pwa/installPrompt";

/**
 * The /app page's and Settings' box: one button where the browser hands over its install prompt, the browser's
 * own steps where it doesn't (an iPhone), and a plain note once the app is installed.
 */

vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36";

const ua = (s: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(s);
/** A browser where `display-mode: standalone` matches (the page opened from the home screen) or not. */
const standalone = (on: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation(
    (q: string) => ({ matches: on && q === "(display-mode: standalone)", media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList,
  );

function offerPrompt(outcome: "accepted" | "dismissed") {
  const event = new Event("beforeinstallprompt") as Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
  event.prompt = vi.fn(async () => {});
  event.userChoice = Promise.resolve({ outcome });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => {
  resetInstallPromptForTests();
  listenForInstallPrompt(window);
  standalone(false);
});
afterEach(() => vi.restoreAllMocks());

describe("InstallPanel", () => {
  it("offers one button when the browser hands over its prompt, and opens that prompt", async () => {
    ua(ANDROID);
    render(<InstallPanel where="page" />);
    const event = offerPrompt("dismissed");
    const button = await screen.findByRole("button", { name: "Add to home screen" });
    await act(async () => {
      fireEvent.click(button);
    });
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Not added/)).toBeTruthy();
  });

  it("says it’s added once the browser reports the install", async () => {
    ua(ANDROID);
    render(<InstallPanel where="page" />);
    offerPrompt("accepted");
    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });
    expect(await screen.findByText(/Added\. Open PERM Tracker from your home screen/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows an iPhone its own steps, with no button", async () => {
    ua(IPHONE);
    render(<InstallPanel where="page" />);
    expect(await screen.findByText(/Tap Share, then Add to Home Screen, then Add/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Each step, with pictures" }).getAttribute("href")).toBe("#iphone");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("says plainly that it’s installed when opened from the home screen", async () => {
    ua(IPHONE);
    standalone(true);
    render(<InstallPanel where="settings" />);
    expect(await screen.findByText(/PERM Tracker is on this device, and you’re using it now/)).toBeTruthy();
  });

  it("points Settings at the page’s pictures", async () => {
    ua(IPHONE);
    render(<InstallPanel where="settings" />);
    expect((await screen.findByRole("link", { name: "Each step, with pictures" })).getAttribute("href")).toBe("/app#iphone");
  });
});
