// @vitest-environment jsdom
/**
 * The block follow form's daily mode (B3, Dec 1 2026): the daily email of the blocks that moved signs up through the
 * same form and route as a block, under the reserved name, with its own promise and button and no block field.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DAILY_MOVES_PROMISE } from "@convex/lib/blockUpdate";

vi.mock("@/components/tools/UscisPushAlerts", () => ({ BlockPushAlert: () => <p>browser notification</p> }));
vi.mock("@/components/tools/TelegramAlert", () => ({ BlockTelegramAlert: () => <p>telegram</p> }));
vi.mock("@/lib/alertSignupEvent", () => ({ trackAlertSignup: vi.fn() }));
vi.mock("@/lib/funnelEvents", () => ({ useAlertFormTelemetry: () => ({ observe: () => {}, onFocusCapture: () => {} }) }));

const { BlockFollowForm } = await import("../BlockFollowForm");

beforeEach(() => vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("BlockFollowForm, daily", () => {
  it("promises the daily list, asks only for an address, and offers no browser or Telegram follow", () => {
    render(<BlockFollowForm daily source="blocks-moved" />);
    expect(screen.getByText(`We'll email you ${DAILY_MOVES_PROMISE}.`)).toBeTruthy();
    expect(screen.queryByLabelText("Receipt block or receipt number")).toBeNull();
    expect(screen.getByRole("button", { name: "Email me each day" })).toBeTruthy();
    expect(screen.queryByText("browser notification")).toBeNull();
    expect(screen.queryByText("telegram")).toBeNull();
  });

  it("signs up under the reserved name, with no form", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ ok: true, message: "Check your inbox to confirm." }));
    const { container } = render(<BlockFollowForm daily source="blocks-moved" />);
    fireEvent.change(container.querySelector('input[type="email"]')!, { target: { value: "daily@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me each day" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({ email: "daily@example.com", block: "DAILY", source: "blocks-moved" });
    await waitFor(() => expect(screen.getByText("Check your inbox to confirm.")).toBeTruthy());
  });
});
