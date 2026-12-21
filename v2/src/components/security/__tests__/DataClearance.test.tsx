import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { afterChallenge, beforeCheckedRequest, hasClearance, resetClearanceForTests } from "@/lib/net/clearance";

import { DataClearance } from "../DataClearance";

/**
 * The piece that runs Turnstile for the data routes. Out of sight it never asks the person anything; after
 * Cloudflare's challenge it shows the widget in a small panel that says what it's for, and every way out of the
 * panel ends the wait. Cloudflare's widget is stood in for by buttons that fire its callbacks.
 */
type Callbacks = {
  onVerify: (token: string) => void;
  onBeforeInteractive?: () => void;
  onError?: () => void;
  action?: string;
  appearance?: string;
};
const widgets: Callbacks[] = [];

vi.mock("@/components/auth/AuthTurnstile", () => ({
  AuthTurnstile: (props: Callbacks) => {
    widgets.push(props);
    return <div data-testid="turnstile-widget" data-action={props.action} data-appearance={props.appearance} />;
  },
}));

const siteverify = vi.fn(async () => new Response(JSON.stringify({ ok: true, result: "pass" }), { status: 200 }));

beforeEach(() => {
  widgets.length = 0;
  resetClearanceForTests();
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", "https://example.convex.cloud");
  vi.stubGlobal("fetch", siteverify);
});
afterEach(() => {
  resetClearanceForTests();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  siteverify.mockClear();
});

const latest = () => widgets[widgets.length - 1]!;

describe("DataClearance", () => {
  it("renders nothing until a run starts", () => {
    const { container } = render(<DataClearance />);
    expect(container).toBeEmptyDOMElement();
  });

  it("clears out of sight, under the data widget's own action, and sends the token to Siteverify", async () => {
    render(<DataClearance />);
    const waiting = beforeCheckedRequest();
    await waitFor(() => expect(screen.getByTestId("turnstile-widget")).toBeInTheDocument());
    expect(screen.getByTestId("turnstile-widget")).toHaveAttribute("data-action", "data-clearance");
    expect(screen.getByTestId("turnstile-widget")).toHaveAttribute("data-appearance", "interaction-only");
    expect(screen.queryByRole("dialog")).toBeNull();
    act(() => latest().onVerify("XXXX.DUMMY.TOKEN.XXXX"));
    await waiting;
    expect(hasClearance()).toBe(true);
    expect(siteverify).toHaveBeenCalledWith("/c/turnstile/clearance", expect.objectContaining({ method: "POST", body: JSON.stringify({ token: "XXXX.DUMMY.TOKEN.XXXX" }) }));
    await waitFor(() => expect(screen.queryByTestId("turnstile-widget")).toBeNull());
  });

  it("never shows the panel for a run out of sight that Cloudflare wants a click for", async () => {
    render(<DataClearance />);
    const waiting = beforeCheckedRequest();
    await waitFor(() => expect(widgets.length).toBeGreaterThan(0));
    act(() => latest().onBeforeInteractive?.());
    await waiting;
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(hasClearance()).toBe(false);
  });

  it("asks the person in a labelled panel after a challenge, and a pass sends the request again", async () => {
    render(<DataClearance />);
    const challenged = afterChallenge();
    await waitFor(() => expect(widgets.length).toBeGreaterThan(0));
    act(() => latest().onBeforeInteractive?.());
    const panel = await screen.findByRole("dialog", { name: "One quick check" });
    expect(panel).toHaveAccessibleDescription(/checks that you're a person before our lists and searches answer/);
    expect(panel).toHaveAttribute("aria-modal", "false");
    await waitFor(() => expect(screen.getByRole("heading", { name: "One quick check" })).toHaveFocus());
    act(() => latest().onVerify("XXXX.DUMMY.TOKEN.XXXX"));
    await expect(challenged).resolves.toBe(true);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("ends the wait when the person closes the panel", async () => {
    render(<DataClearance />);
    const first = afterChallenge();
    await waitFor(() => expect(widgets.length).toBeGreaterThan(0));
    act(() => latest().onBeforeInteractive?.());
    fireEvent.click(await screen.findByRole("button", { name: "Close" }));
    await expect(first).resolves.toBe(false);
  });

  it("ends the wait when the person presses Escape, and Escape goes no further", async () => {
    render(<DataClearance />);
    const onWindow = vi.fn();
    window.addEventListener("keydown", onWindow);
    const second = afterChallenge();
    await waitFor(() => expect(screen.queryByRole("dialog", { hidden: true })).not.toBeNull());
    act(() => latest().onBeforeInteractive?.());
    fireEvent.keyDown(await screen.findByRole("dialog"), { key: "Escape" });
    await expect(second).resolves.toBe(false);
    expect(onWindow).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onWindow);
  });

  it("ends the wait when the check can't run", async () => {
    render(<DataClearance />);
    const challenged = afterChallenge();
    await waitFor(() => expect(widgets.length).toBeGreaterThan(0));
    act(() => latest().onError?.());
    await expect(challenged).resolves.toBe(false);
  });
});
