import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BulletinPushAlert } from "../BulletinPushAlert";
import { CasePushAlert } from "../CasePushAlert";

/**
 * The browser-notification box, for a case and for a bulletin line: one component. On an iPhone not yet
 * installed to the home screen (where iOS delivers no site notifications), it says how instead of hiding.
 */

const ua = (s: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(s);

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "test-key");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("BrowserPushAlert", () => {
  it("tells an iPhone reader to add the site to the home screen first", async () => {
    ua("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1");
    render(<BulletinPushAlert category="EB2" country="india" />);
    expect(await screen.findByText(/add PERM Tracker to your home screen first/)).toBeTruthy();
    expect(screen.getByText("Or a browser notification when this line moves")).toBeTruthy();
  });

  it("says nothing about the home screen elsewhere, and the case box keeps its own words", async () => {
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
    // A desktop browser with the push API: a service worker container and PushManager.
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    if (!("serviceWorker" in navigator)) Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
    render(<CasePushAlert caseNumber="G-100-26020-571111" />);
    expect(await screen.findByText("Or a browser notification")).toBeTruthy();
    expect(screen.queryByText(/home screen first/)).toBeNull();
  });

  it("says, for a PERM job's wage request, that it also brings the PERM case that may follow it", async () => {
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    if (!("serviceWorker" in navigator)) Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
    const { container } = render(<CasePushAlert caseNumber="P-100-26118-846661" />);
    await screen.findByText("Or a browser notification");
    expect(container.textContent).toContain("once DOL issues the wage, one for each PERM case that may follow it");
  });

  it("says notifications are blocked when the reader turns the browser's prompt down, and sends nothing", async () => {
    // Arrange: a desktop browser with the push API whose permission prompt answers "denied"
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    Object.defineProperty(navigator, "serviceWorker", { value: { ready: Promise.resolve({}) }, configurable: true });
    Object.defineProperty(window, "Notification", { value: { permission: "default", requestPermission: async () => "denied" }, configurable: true });
    const fetchSpy = vi.spyOn(global, "fetch");
    render(<CasePushAlert caseNumber="G-100-26020-571111" />);
    // Act
    fireEvent.click(await screen.findByRole("button", { name: "Notify this browser" }));
    // Assert: the reason in the browser's terms, the button still there to try again, and no request to the server
    expect((await screen.findByRole("alert")).textContent).toContain("Notifications are blocked for this site in the browser's settings.");
    expect(screen.getByRole("button", { name: "Notify this browser" })).toBeTruthy();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("stops only its own kind of alert, says what the server did, and keeps the other kind's Stop", async () => {
    // Arrange: a browser watching a case, saved before each kind had its own key, opens a bulletin page
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    if (!("serviceWorker" in navigator)) Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
    window.localStorage.setItem("pt-push-endpoint", "https://push.example.test/abc");
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true, message: "This browser wasn't watching anything.", closed: 0 })),
    );
    render(<BulletinPushAlert category="EB2" country="india" />);
    // Act
    fireEvent.click(await screen.findByRole("button", { name: "Stop notifying this browser" }));
    // Assert: the server's own words, and the case alert's endpoint is still there for the case page's Stop
    expect(await screen.findByText("This browser wasn't watching anything.")).toBeTruthy();
    expect(window.localStorage.getItem("pt-push-endpoint:/case-alert/push/stop")).toBe("https://push.example.test/abc");
    window.localStorage.clear();
  });

  it("hands an endpoint saved before the split to the other kind once its own stop used it", async () => {
    // Arrange: one push endpoint, from before each kind had its own key, watching both a case and a bulletin
    ua("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
    Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
    if (!("serviceWorker" in navigator)) Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
    window.localStorage.setItem("pt-push-endpoint", "https://push.example.test/abc");
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ok: true, message: "This browser won't be notified any more.", closed: 1 })),
    );
    render(<BulletinPushAlert category="EB2" country="india" />);
    // Act: stop the bulletin alerts
    fireEvent.click(await screen.findByRole("button", { name: "Stop notifying this browser" }));
    await screen.findByText("This browser won't be notified any more.");
    // Assert: the case box keeps its Stop
    expect(window.localStorage.getItem("pt-push-endpoint")).toBeNull();
    expect(window.localStorage.getItem("pt-push-endpoint:/case-alert/push/stop")).toBe("https://push.example.test/abc");
    expect(window.localStorage.getItem("pt-push-endpoint:/bulletin-alert/push/stop")).toBeNull();
    window.localStorage.clear();
  });
});

