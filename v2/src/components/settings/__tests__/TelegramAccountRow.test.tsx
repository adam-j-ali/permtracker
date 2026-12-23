import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { getFunctionName } from "convex/server";

/**
 * Settings' Telegram row (TelegramAccountRow): nothing while linking is off and no chat is linked; Connect shows the
 * one-time code and the link once; a linked chat shows Disconnect, whatever the switch says; a refusal is said.
 */

type State = { on: boolean; linked: boolean; linkedAt: number | null } | null | undefined;
let state: State;
const connect = vi.fn();
const disconnect = vi.fn(() => Promise.resolve({ ok: true, message: "Telegram is disconnected from your account." }));
vi.mock("convex/react", () => ({
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "savedFactUses:mine" ? [] : state),
  useAction: () => connect,
  useMutation: () => disconnect,
}));

const toast = Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() });
vi.mock("@/lib/toast", () => ({ toast }));

const { TelegramAccountRow } = await import("../TelegramAccountRow");

beforeEach(() => {
  state = undefined;
  connect.mockReset();
  disconnect.mockClear();
  toast.success.mockClear();
});

describe("TelegramAccountRow", () => {
  it("shows nothing while loading, signed out, or off with no chat linked", () => {
    for (const s of [undefined, null, { on: false, linked: false, linkedAt: null }] as State[]) {
      state = s;
      const { container, unmount } = render(<TelegramAccountRow />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("makes a code on Connect and shows it once, with the link to the bot opening in a new tab", async () => {
    state = { on: true, linked: false, linkedAt: null };
    connect.mockResolvedValue({ ok: true, code: "ABCDE-FGHJK", url: "https://t.me/PermTrackerBot?start=link_ABCDEFGHJK", expiresAt: 1 });
    render(<TelegramAccountRow />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Telegram" }));
    await waitFor(() => expect(screen.getByText("/link ABCDE-FGHJK")).toBeInTheDocument());
    const open = screen.getByRole("link", { name: /Open Telegram/ });
    expect(open).toHaveAttribute("href", "https://t.me/PermTrackerBot?start=link_ABCDEFGHJK");
    expect(open).toHaveAttribute("target", "_blank");
    expect(screen.getByText(/works once, for 15 minutes/)).toBeInTheDocument();
  });

  it("says a refusal", async () => {
    state = { on: true, linked: false, linkedAt: null };
    connect.mockResolvedValue({ ok: false, message: "That's enough codes for one hour. Try again later." });
    render(<TelegramAccountRow />);
    fireEvent.click(screen.getByRole("button", { name: "Connect Telegram" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That's enough codes for one hour.");
  });

  it("keeps Disconnect for a linked chat, even with linking off", async () => {
    state = { on: false, linked: true, linkedAt: Date.UTC(2026, 11, 13, 17) };
    render(<TelegramAccountRow />);
    expect(screen.getByText(/linked to your account since December 13, 2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect Telegram" }));
    await waitFor(() => expect(disconnect).toHaveBeenCalled());
    expect(toast.success).toHaveBeenCalledWith("Telegram is disconnected from your account.");
  });
});
