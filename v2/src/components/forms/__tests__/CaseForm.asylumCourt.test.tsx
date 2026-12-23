import { getFunctionName } from "convex/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { within, fireEvent, screen } from "@testing-library/react";

import { renderWithProviders } from "../../../../test-utils/render-utils";
import { resetCourtList } from "@/lib/courtList";
import { CaseForm } from "../CaseForm";

// An asylum case's steps are filled in on its page, but its court and hearings are a list, edited in the form: the
// court card on that page links here. How each hearing ended waits for its switch (convex/lib/asylumCourt.ts).
const sw = vi.hoisted(() => ({ clock: false }));
vi.mock("convex/react", () => ({
  useMutation: () => vi.fn(),
  useQuery: (ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "myRoad:asylumCourtClockOpen" ? sw.clock : undefined),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn() }), usePathname: () => "/cases/x/edit" }));

const HEARINGS = [
  { id: "hearing-1-a", date: "2025-06-02", kind: "master" as const },
  { id: "hearing-1-b", date: "2999-06-02", kind: "individual" as const },
];
const form = (more: object = {}) =>
  renderWithProviders(
    <CaseForm mode="edit" caseId={"case1" as never} initialData={{ caseBasis: "asylum", i589FilingDate: "2025-01-10", courtHearings: HEARINGS, ...more } as never} onSuccess={vi.fn()} onCancel={vi.fn()} />,
  );

beforeEach(() => {
  sw.clock = false;
  resetCourtList();
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
});
afterEach(() => vi.unstubAllGlobals());

describe("an asylum case's immigration court in the form", { timeout: 15000 }, () => {
  it("has the block its page's court card links to, with each hearing", () => {
    const { container } = form();
    expect(container.querySelector('[data-section="greenCard"]')).not.toBeNull();
    expect(container.querySelectorAll('input[name^="courtHearings."]')).toHaveLength(2);
    expect(screen.queryByLabelText(/Adjournment code/)).toBeNull();
    expect(screen.queryByLabelText(/Judge decided/)).toBeNull();
  });

  it("is in a TPS, DACA or OPT case's form too, without the asylum clock's questions, and in no naturalization case's", () => {
    sw.clock = true;
    for (const caseBasis of ["tps", "daca", "opt", "n400"]) {
      const { container, unmount } = form({ caseBasis, i589FilingDate: undefined });
      expect(container.querySelectorAll('input[name^="courtHearings."]'), caseBasis).toHaveLength(caseBasis === "n400" ? 0 : 2);
      expect(screen.queryByLabelText(/Adjournment code/)).toBeNull();
      unmount();
    }
  });

  it("asks how a hearing already held ended, and offers the remand once there's a decision", () => {
    sw.clock = true;
    form();
    const codes = screen.getAllByLabelText(/Adjournment code/);
    expect(codes).toHaveLength(1);
    expect(screen.getByRole("option", { name: /^01, stops the clock: / })).toBeInTheDocument();
    // 8A stops the clock unless the judge moved the case, so picking it asks that, and the answer is kept.
    fireEvent.change(codes[0]!, { target: { value: "8A" } });
    expect(codes[0]).toHaveValue("8A");
    const moved = screen.getByRole("group", { name: /move the case to another court/ });
    expect(within(moved).getByRole("button", { name: "No" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(within(moved).getByRole("button", { name: "Yes" }));
    expect(within(moved).getByRole("button", { name: "Yes" })).toHaveAttribute("aria-pressed", "true");
    expect(codes[0]).toHaveValue("8A");
    expect(screen.queryByLabelText(/Sent back/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Judge decided/), { target: { value: "2025-09-01" } });
    expect(screen.getByLabelText(/Sent back/)).toBeInTheDocument();
  });
});
