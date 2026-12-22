import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

// Where each pasted receipt ends up: on the case that holds it, on the person's own road when its form can only be one
// thing, asked about when it could be two, and saved to the account when no road has a step for it. Never guessed.

const world: { side: string; clientOpen: boolean; holds: Record<string, string>; clash?: boolean } = { side: "waiting", clientOpen: false, holds: {} };
type Read = { receipt: string; form: string | null };
const save = vi.fn(async ({ reads, on }: { reads: Read[]; on?: { receipt: string; caseId: string }[] }) => ({
  ok: true,
  message: "Saved.",
  placed: reads.map((r) => ({ receipt: r.receipt, form: r.form, caseId: world.holds[r.receipt] ?? on?.find((o) => o.receipt === r.receipt)?.caseId ?? null })),
}));
const start = vi.fn(async (_: { whose: string }) => ({ caseId: "spouse1" }));
const add = vi.fn(async ({ number }: { number: string; form?: string }) => {
  if (world.clash) return { ok: false, message: "Your road already holds a different I-485 receipt." };
  world.holds[number] = "road1";
  return { ok: true, message: "Added.", caseId: "road1" };
});
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  const name = (f: unknown) => getFunctionName(f as never);
  return {
    useQuery: (f: unknown, args: unknown) => {
      if (args === "skip") return undefined;
      switch (name(f)) {
        case "uscisAccountReads:pasteSaveIsOpen": return true;
        case "uscisAccountReads:pasteClientIsOpen": return world.clientOpen;
        case "myRoad:openRoads": return { opt: true, o1: true, tps: true, daca: true, n400: true };
        case "cases:listFiltered": return { cases: [{ _id: "client1", employerName: "Acme", beneficiaryIdentifier: "JD-7", positionTitle: "Engineer" }] };
        default: return undefined;
      }
    },
    useMutation: (f: unknown) => ({ "myRoad:add": add, "myRoad:start": start })[name(f)] ?? save,
    useConvex: () => ({ query: vi.fn(), mutation: vi.fn() }),
  };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/onboarding/OnboardingProvider", () => ({ useOnboardingOptional: () => ({ side: world.side, showWizard: false }) }));

import { carriedPasted, CARRY_FOR_MS, carryPasted, PASTED_KEY } from "@/lib/uscis/pastedCarry";
import { PastedReadsSaver } from "../PastedReadsSaver";

const read = (n: number, form: string) => ({ receipt: `IOE000000000${n}`, form, status: "Case Was Received", receivedOn: "2026-08-03", updates: [{ on: "2026-08-05", code: "IAF" }] });
const carry = (...reads: ReturnType<typeof read>[]) => carryPasted(reads as never);
const left = () => carriedPasted().map((r) => r.receipt);
const press = () => fireEvent.click(screen.getByRole("button", { name: "Save to my case" }));

beforeEach(() => {
  Object.assign(world, { side: "waiting", clientOpen: false, holds: {}, clash: false });
  save.mockClear();
  add.mockClear();
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

describe("saving a pasted account", () => {
  it("adds a sure form to the road, asks about one that could be two things, and keeps a form with no step on the account", async () => {
    carry(read(1, "I-765"), read(2, "I-485"), read(3, "I-90"));
    render(<PastedReadsSaver />);
    press();
    await screen.findByRole("heading", { name: "One receipt needs a case" });
    expect(add.mock.calls.map(([a]) => a.form)).toEqual(["I-485"]);
    expect(screen.getByRole("link", { name: "See it on the case" }).getAttribute("href")).toBe("/cases/road1");
    expect(screen.getByText(/No case here has a step for Form/).textContent).toContain("follow this receipt by email");
    // Only the one still to ask about waits in the tab.
    expect(left()).toEqual(["IOE0000000001"]);
  });

  it("saves to the case that holds it with nothing more to ask, and forgets the paste", async () => {
    world.holds.IOE0000000002 = "mine";
    carry(read(2, "I-485"));
    render(<PastedReadsSaver />);
    press();
    await screen.findByRole("heading", { name: "Saved to your case" });
    expect(add).not.toHaveBeenCalled();
    expect(left()).toEqual([]);
  });

  it("never puts a case manager's paste on a case by itself: they pick, once that's open", async () => {
    world.side = "managing";
    carry(read(2, "I-485"));
    const { unmount } = render(<PastedReadsSaver />);
    press();
    await screen.findByRole("button", { name: "Save again" });
    expect(add).not.toHaveBeenCalled();
    unmount();
    world.clientOpen = true;
    render(<PastedReadsSaver />);
    press();
    fireEvent.change(await screen.findByLabelText(/Which case is this/), { target: { value: "acme" } });
    fireEvent.click(screen.getByRole("button", { name: /JD-7/ }));
    await waitFor(() => expect(screen.getByRole("heading", { name: "Saved to your case" })).toBeTruthy());
    expect(save.mock.lastCall?.[0].on).toEqual([{ receipt: "IOE0000000002", caseId: "client1" }]);
  });

  it("offers a spouse's or child's case for a receipt that clashes with the road's, once that's open", async () => {
    world.clash = true;
    carry(read(2, "I-485"));
    const { unmount } = render(<PastedReadsSaver />);
    press();
    expect((await screen.findByRole("link", { name: "Open your case" })).getAttribute("href")).toBe("/cases");
    expect(screen.queryByRole("button", { name: /spouse/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add to my road" })).toBeNull();
    unmount();
    world.clientOpen = true;
    render(<PastedReadsSaver />);
    press();
    fireEvent.click(await screen.findByRole("button", { name: "It's my spouse's" }));
    expect((await screen.findByRole("link", { name: "See it on the case" })).getAttribute("href")).toBe("/cases/spouse1");
    expect(start).toHaveBeenCalledWith({ whose: "spouse" });
  });

  it("never offers a paste left in the tab for hours", () => {
    sessionStorage.setItem(PASTED_KEY, JSON.stringify({ at: Date.now() - CARRY_FOR_MS - 1, reads: [read(2, "I-485")] }));
    const { container } = render(<PastedReadsSaver />);
    expect(container.textContent).toBe("");
    expect(sessionStorage.getItem(PASTED_KEY)).toBeNull();
  });

  it("keeps the paste and says so when the save fails", async () => {
    save.mockRejectedValueOnce(new Error("[CONVEX M] Server Error"));
    carry(read(2, "I-485"));
    render(<PastedReadsSaver />);
    press();
    expect((await screen.findByRole("alert")).textContent).toContain("still here");
    expect(left()).toEqual(["IOE0000000002"]);
  });
});
