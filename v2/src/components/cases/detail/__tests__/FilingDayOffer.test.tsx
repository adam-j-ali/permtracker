import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { Id } from "@convex/_generated/dataModel";

const { update } = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("convex/react", () => ({ useMutation: () => update }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const { FilingDayOffer } = await import("../FilingDayOffer");

const NUMBER = "G-100-25274-000001";
const answers = (body: unknown, ok = true) => vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, json: () => Promise.resolve(body) }));
const offer = (saved = "2025-10-01") => render(<FilingDayOffer caseId={"k1" as Id<"cases">} caseNumber={NUMBER} saved={saved} />);

beforeEach(() => update.mockReset().mockResolvedValue(null));
afterEach(() => vi.unstubAllGlobals());

describe("DOL's filing day on a saved case", () => {
  it("changes nothing until the button is pressed, then saves that one date", async () => {
    answers({ record: { caseNumber: NUMBER, filed: "2025-09-30" }, fromDol: true });
    offer();
    const button = await screen.findByRole("button", { name: "Use DOL's day" });
    expect(screen.getByText(/September 30, 2025/)).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "k1", eta9089FilingDate: "2025-09-30" }));
  });

  it("draws nothing for a matching day or a record that couldn't be read", async () => {
    answers({ record: { caseNumber: NUMBER, filed: "2025-10-01" }, fromDol: true });
    const { container, unmount } = offer();
    await new Promise((r) => setTimeout(r, 0));
    expect(container.innerHTML).toBe("");
    unmount();
    answers({ error: "x" }, false);
    const again = offer();
    await new Promise((r) => setTimeout(r, 0));
    expect(again.container.innerHTML).toBe("");
  });
});
