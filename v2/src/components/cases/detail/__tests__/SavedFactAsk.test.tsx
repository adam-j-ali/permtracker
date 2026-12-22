/**
 * The one question a feature puts to an account from before the policy named a new use: only while the server says it
 * may be asked, one at a time, and each answer sent for that one use.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mine: undefined as { use: string; on: boolean; ask: boolean }[] | undefined, answer: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: () => state.mine, useMutation: () => state.answer }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { SavedFactAsk } from "../SavedFactAsk";

afterEach(() => state.answer.mockReset());

describe("SavedFactAsk", () => {
  it("shows nothing while it's read, for a use that's off, on, or already answered no", () => {
    for (const mine of [undefined, [], [{ use: "opt", on: true, ask: false }], [{ use: "opt", on: false, ask: false }], [{ use: "n400", on: false, ask: true }]]) {
      state.mine = mine;
      const { container, unmount } = render(<SavedFactAsk uses={["opt"]} />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("asks one use at a time and sends that use's answer", async () => {
    state.mine = [{ use: "firmName", on: false, ask: true }, { use: "sharedVisa", on: false, ask: true }];
    state.answer.mockResolvedValue(null);
    render(<SavedFactAsk uses={["firmName", "sharedVisa"]} />);
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(screen.getByRole("group", { name: "Show your firm's name on the cases you share?" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "No thanks" }));
    await waitFor(() => expect(state.answer).toHaveBeenCalledWith({ use: "firmName", yes: false }));
  });
});
