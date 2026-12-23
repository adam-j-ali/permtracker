import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

import type { OwnNumbers } from "@/lib/search/ownNumbers";

const state = vi.hoisted(() => ({ open: true, own: null as unknown }));
vi.mock("@/lib/search/ownNumbers", async (original) => ({
  ...(await original<typeof import("@/lib/search/ownNumbers")>()),
  get OWN_RESULTS_OPEN() {
    return state.open;
  },
  loadOwnNumbers: () => Promise.resolve(state.own),
}));

const { OwnCaseSwap } = await import("../OwnCaseSwap");
const { ownMatch, parseOwnNumbers } = await import("@/lib/search/ownNumbers");

const OWN: OwnNumbers = {
  cases: [{ number: "G-100-26059-671463", label: "PERM, Acme Robotics", caseId: "k57abc" }],
  receipts: [{ number: "IOE0000000011", label: "I-485" }],
  lines: [],
};
const box = (number: string) =>
  render(
    <OwnCaseSwap number={number} noun="case">
      <p>the offer</p>
    </OwnCaseSwap>,
  );

beforeEach(() => {
  state.open = true;
  state.own = OWN;
});

describe("a result whose number is on the reader's own case", () => {
  it("opens that case in place of the offer, its label blurred by the privacy mask", async () => {
    box("g-100-26059-671463");
    const link = await screen.findByRole("link", { name: "Open your case" });
    expect(link).toHaveAttribute("href", "/cases/k57abc");
    expect(screen.queryByText("the offer")).toBeNull();
    expect(screen.getByText("PERM, Acme Robotics")).toHaveAttribute("data-private");
  });

  it("opens the list of cases when the answer named no case", async () => {
    box("IOE0000000011");
    expect(await screen.findByRole("link", { name: "Open your case" })).toHaveAttribute("href", "/cases");
  });

  it("keeps the offer for another number, a signed-out reader, and while it's switched off", async () => {
    const settle = () => waitFor(() => expect(screen.getByText("the offer")).toBeInTheDocument());
    const first = box("G-100-26059-671464");
    await settle();
    first.unmount();
    state.own = null;
    const second = box("G-100-26059-671463");
    await settle();
    second.unmount();
    state.own = OWN;
    state.open = false;
    box("G-100-26059-671463");
    await settle();
  });
});

describe("the numbers' answer", () => {
  it("keeps a case id only when it looks like one", () => {
    const got = parseOwnNumbers({
      cases: [
        { number: "G-100-26059-671463", label: "PERM", caseId: "k57abc" },
        { number: "G-100-26059-671464", label: "PERM", caseId: "../settings" },
      ],
    })!;
    expect(got.cases.map((c) => c.caseId)).toEqual(["k57abc", undefined]);
    expect(ownMatch(got, " g-100-26059-671464 ")?.label).toBe("PERM");
  });
});
