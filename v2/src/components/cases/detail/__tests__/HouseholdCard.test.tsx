// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

/** The household card on a case page: the family's cases with their stages and receipts, from either end. */
const view = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ query: async () => null }),

  useQuery: vi.fn(() => view.value),
  useMutation: vi.fn(() => async () => ({ ok: true })),
}));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { HouseholdCard } from "../HouseholdCard";

const main = { caseId: "c1", name: "Main", employerName: "Acme", caseStatus: "i485", role: null, receipts: [{ form: "I-485", receipt: "IOE0000000012" }] };
const spouse = { caseId: "c2", name: "Spouse", employerName: "Acme", caseStatus: "i485", role: "spouse", receipts: [] };

describe("HouseholdCard", () => {
  it("lists the main case and its linked cases with their receipts, and offers another case to link", () => {
    view.value = { isMain: true, main, members: [spouse], candidates: [{ caseId: "c3", name: "Child" }] };
    render(<HouseholdCard caseId={"c1" as never} />);
    expect(screen.getByRole("heading", { name: "Your family's cases" })).toBeInTheDocument();
    expect(screen.getByText("IOE0000000012")).toBeInTheDocument();
    expect(screen.getByText("(Spouse)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlink" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Child" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link to this household" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Link another of your cases"), { target: { value: "c3" } });
    expect(screen.getByRole("button", { name: "Link to this household" })).toBeEnabled();
  });

  it("points a linked case to the main applicant's case", () => {
    view.value = { isMain: false, main, members: [spouse], candidates: [] };
    render(<HouseholdCard caseId={"c2" as never} />);
    for (const a of screen.getAllByRole("link", { name: "Main" })) expect(a).toHaveAttribute("href", "/cases/c1");
    expect(screen.queryByRole("button", { name: "Link to this household" })).not.toBeInTheDocument();
  });

  it("shows nothing for a case that isn't yours", () => {
    view.value = null;
    const { container } = render(<HouseholdCard caseId={"c9" as never} />);
    expect(container).toBeEmptyDOMElement();
  });
});
