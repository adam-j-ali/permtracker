import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The browser choice beside the USCIS receipt and block email forms: hidden while the switch is off, shown under each
 * form once a whole receipt or block is in hand, posting to its own routes; and the one stop that ends every kind.
 */

const flag = vi.hoisted(() => ({ on: true }));
vi.mock("@/lib/alertChannels", () => ({
  get USCIS_PUSH_ON() {
    return flag.on;
  },
  TELEGRAM_ON: false,
}));

const { UscisWatchForm } = await import("../UscisWatchForm");
const { BlockFollowForm } = await import("@/components/uscis/BlockFollowForm");
const { ReceiptPushAlert, BlockPushAlert } = await import("../UscisPushAlerts");
const { STOP_PATHS, stopEveryBrowserAlert } = await import("../BrowserPushAlert");

const R = "EAC3512345678";

beforeEach(() => {
  flag.on = true;
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "test-key");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/155.0 Safari/537.36");
  Object.defineProperty(window, "PushManager", { value: function PushManager() {}, configurable: true });
  if (!("serviceWorker" in navigator)) Object.defineProperty(navigator, "serviceWorker", { value: {}, configurable: true });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("the browser choice for receipts and blocks", () => {
  it("renders nothing while the switch is off", () => {
    flag.on = false;
    const { container } = render(
      <>
        <ReceiptPushAlert receipt={R} />
        <BlockPushAlert block="IOE09366" />
      </>,
    );
    expect(container.textContent).toBe("");
    render(<UscisWatchForm receipt={R} source="test" />);
    expect(screen.queryByText("Or a browser notification")).toBeNull();
  });

  it("sits under the receipt form when the page already read the receipt", async () => {
    render(<UscisWatchForm receipt={R} source="test" />);
    expect(await screen.findByText("Or a browser notification")).toBeTruthy();
    expect(screen.getByText(/We check the receipt with USCIS every 4 hours/)).toBeTruthy();
  });

  it("waits for a whole receipt where the form asks for one", () => {
    render(<UscisWatchForm source="test" />);
    expect(screen.queryByText("Or a browser notification")).toBeNull();
  });

  it("sits under the block form on a block's page", async () => {
    render(<BlockFollowForm block="IOE09366" source="test" />);
    expect(await screen.findByText("Or a browser notification")).toBeTruthy();
    expect(screen.getByText(/each piece of news the email would bring/)).toBeTruthy();
  });
});

describe("stopping every browser alert at once", () => {
  it("sends this browser's endpoint to every kind's stop route and adds up what stopped", async () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({ endpoint }) } }) },
      configurable: true,
    });
    const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(async () => new Response(JSON.stringify({ ok: true, closed: 1 })));
    expect(await stopEveryBrowserAlert()).toBe(STOP_PATHS.length);
    expect(fetchSpy.mock.calls.map((c) => c[0])).toEqual(STOP_PATHS.map((p) => `/c${p}`));
    expect(STOP_PATHS).toContain("/uscis-alert/push/stop");
    expect(STOP_PATHS).toContain("/block-alert/push/stop");
    for (const c of fetchSpy.mock.calls) expect(JSON.parse(String((c[1] as RequestInit).body))).toEqual({ endpoint });
  });

  it("says so when the browser has no subscription, sending nothing", async () => {
    Object.defineProperty(navigator, "serviceWorker", {
      value: { getRegistration: async () => ({ pushManager: { getSubscription: async () => null } }) },
      configurable: true,
    });
    const fetchSpy = vi.spyOn(global, "fetch");
    expect(await stopEveryBrowserAlert()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
