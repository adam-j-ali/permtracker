// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/** The household card on a case page: the family's cases with their stages and receipts, from either end. */
const view = vi.hoisted(() => ({ value: null as unknown }));
const start = vi.hoisted(() => vi.fn(async (_args: Record<string, unknown>) => ({ caseId: "c4" })));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useConvex: () => ({ query: async () => null }),
    useQuery: vi.fn(() => view.value),
    useMutation: vi.fn((ref: Parameters<typeof getFunctionName>[0]) => (getFunctionName(ref) === "myRoad:start" ? start : async () => ({ ok: true }))),
  };
});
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

  it("starts a spouse's or child's case from the main applicant's case when there's none to link, linked to it", async () => {
    view.value = { isMain: true, main: { ...main, name: "A case", receipts: [] }, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} own />);
    expect(screen.getByText(/can usually get their green cards through your case/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add your child’s case" }));
    // On the main applicant's petition: no PERM or I-140 of the child's own (convex/lib/derivative.ts).
    expect(screen.getByText("Is your child on your case?")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "On my case" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ whose: "child", mainCaseId: "c1", derivative: true }));
  });

  it("starts a case of their own when the spouse has a petition of their own", async () => {
    view.value = { isMain: true, main: { ...main, name: "A case", receipts: [] }, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} own />);
    fireEvent.click(screen.getByRole("button", { name: "Add your spouse’s case" }));
    fireEvent.click(screen.getByRole("button", { name: "A case of their own" }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ whose: "spouse", mainCaseId: "c1", derivative: false }));
  });

  it("sends a case manager to the case form for a spouse's or child's case", () => {
    view.value = { isMain: true, main, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} />);
    expect(screen.getByRole("link", { name: "Add a spouse's or child's case" })).toHaveAttribute("href", "/cases/new");
  });

  it("shows nothing for a case that isn't yours", () => {
    view.value = null;
    const { container } = render(<HouseholdCard caseId={"c9" as never} />);
    expect(container).toBeEmptyDOMElement();
  });
});
