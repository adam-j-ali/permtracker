import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({ mine: undefined as { use: string; on: boolean; ask: boolean }[] | undefined, answer: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: () => state.mine, useMutation: () => state.answer }));
vi.mock("@/lib/contexts/AuthContext", () => ({ useAuthContext: () => ({ isSigningOut: false }) }));

import SavedFactUsesCard from "../SavedFactUsesCard";

it("lists a switch for each open use, as it stands, and saves a change to that one", async () => {
  state.mine = [];
  const { container, rerender } = render(<SavedFactUsesCard />);
  expect(container).toBeEmptyDOMElement();
  state.mine = [{ use: "opt", on: true, ask: false }, { use: "inquiry", on: false, ask: true }];
  state.answer.mockResolvedValue(null);
  rerender(<SavedFactUsesCard />);
  expect(screen.getAllByRole("switch").map((s) => s.getAttribute("aria-checked"))).toEqual(["true", "false"]);
  fireEvent.click(screen.getByRole("switch", { name: "OPT dates in reminders and calendars" }));
  await waitFor(() => expect(state.answer).toHaveBeenCalledWith({ use: "opt", yes: false }));
});
