// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

/** The household card on a case page: the family's cases with their stages and receipts, from either end. */
const view = vi.hoisted(() => ({ value: null as unknown }));
const start = vi.hoisted(() => vi.fn(async (_args: Record<string, unknown>) => ({ caseId: "c4" })));
const unlink = vi.hoisted(() => vi.fn(async (_args: Record<string, unknown>) => ({ ok: true })));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useConvex: () => ({ query: async () => null }),
    useQuery: vi.fn(() => view.value),
    useMutation: vi.fn((ref: Parameters<typeof getFunctionName>[0]) => {
      const name = getFunctionName(ref);
      return name === "myRoad:start" ? start : name === "households:unlink" ? unlink : async () => ({ ok: true });
    }),
  };
});
const open = vi.hoisted(() => ({ h4: false }));
vi.mock("@/hooks/useOpenRoads", async (load) => {
  const real = await load<typeof import("@/hooks/useOpenRoads")>();
  return { ...real, useOpenRoads: () => ({ ...real.useOpenRoads(), h4: open.h4 }) };
});
vi.mock("@/hooks/useH4StatusOpen", () => ({ useH4StatusOpen: () => open.h4 }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { familyFollowsCase } from "@convex/lib/perm/greenCard";
import { HouseholdCard } from "../HouseholdCard";

const main = { caseId: "c1", name: "Main", employerName: "Acme", caseStatus: "i485", role: null, receipts: [{ form: "I-485", receipt: "IOE0000000012" }] };
const spouse = { caseId: "c2", name: "Spouse", employerName: "Acme", caseStatus: "i485", role: "spouse", receipts: [] };

describe("HouseholdCard", () => {
  it("lists the main case and its linked cases with their receipts, and offers another case to link", () => {
    view.value = { isMain: true, main, members: [spouse], candidates: [{ caseId: "c3", name: "Child" }] };
    render(<HouseholdCard caseId={"c1" as never} />);
    expect(screen.getByRole("heading", { name: "The family's cases" })).toBeInTheDocument();
    expect(screen.getByText("IOE0000000012")).toBeInTheDocument();
    expect(screen.getByText("(Spouse)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlink" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Child" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Link to this household" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Link another of your cases"), { target: { value: "c3" } });
    expect(screen.getByRole("button", { name: "Link to this household" })).toBeEnabled();
  });

  it("keeps focus in the card after an unlink: the next case's Unlink, and the heading when none is left", async () => {
    const child = { ...spouse, caseId: "c3", name: "Child", role: "child" };
    view.value = { isMain: true, main, members: [spouse, child], candidates: [] };
    const card = () => <HouseholdCard caseId={"c1" as never} />;
    const { rerender } = render(card());
    const unlinks = () => screen.getAllByRole("button", { name: "Unlink" });
    const childButton = unlinks()[1]!;
    const press = (button: HTMLElement, members: unknown[]) => {
      unlink.mockImplementationOnce(async () => {
        await Promise.resolve();
        view.value = { isMain: true, main, members, candidates: [] };
        rerender(card());
        return { ok: true };
      });
      button.focus();
      fireEvent.click(button);
    };
    press(unlinks()[0]!, [child]);
    await waitFor(() => expect(document.activeElement).toBe(childButton));
    press(childButton, []);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "The family's cases" })));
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

  it("offers the family's H-4 cases beside a green card through a job, only while that kind is open", async () => {
    view.value = { isMain: true, main: { ...main, name: "A case", receipts: [] }, members: [], candidates: [] };
    const { rerender } = render(<HouseholdCard caseId={"c1" as never} own worker />);
    expect(screen.queryByRole("button", { name: /work permit/ })).not.toBeInTheDocument();
    open.h4 = true;
    rerender(<HouseholdCard caseId={"c1" as never} own worker follows />);
    fireEvent.click(screen.getByRole("button", { name: /Add your spouse’s H.4 work permit/ }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ whose: "spouse", mainCaseId: "c1", h4: true }));
    fireEvent.click(screen.getByRole("button", { name: /Add your child’s H.4 status/ }));
    await waitFor(() => expect(start).toHaveBeenCalledWith({ whose: "child", mainCaseId: "c1", h4: true, statusOnly: true }));
    open.h4 = false;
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

  it("on an H-1B, says what H-4 status is, names each case by its own step, and offers no green card question", () => {
    const h1b = { ...main, name: "Your H-1B", caseStatus: "pwd", step: "H-1B, I-129 petition: Filed February 2, 2026", stepOnly: true };
    view.value = { isMain: true, main: h1b, members: [{ ...spouse, caseStatus: "pwd", step: "Now: Work permit", stepOnly: true }], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} own h1b />);
    const text = document.body.textContent!.replace(/\u2011/g, "-").replace(/\u2060/g, "");
    expect(text).toContain("can have H-4 status through your H-1B");
    expect(text).toContain("H-1B, I-129 petition: Filed February 2, 2026");
    expect(text).toContain("Now: Work permit");
    expect(text).not.toMatch(/PWD|green card/i);
    expect(screen.queryByRole("button", { name: /Add your/ })).not.toBeInTheDocument();
  });

  it("on a client's H-1B, names the worker's family and sends the manager to the case form", () => {
    view.value = { isMain: true, main, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} h1b />);
    expect(screen.getByRole("heading", { name: "This worker's family" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Add a spouse's or child's case" })).toHaveAttribute("href", "/cases/new");
  });

  it("on a person's own H-1B with nothing to link or start, shows no card", () => {
    view.value = { isMain: true, main, members: [], candidates: [] };
    const { container } = render(<HouseholdCard caseId={"c1" as never} own h1b />);
    expect(container).toBeEmptyDOMElement();
  });

  const COMES_THROUGH = /get their green cards through your case/;
  it.each([
    ["DACA", { caseBasis: "daca" }],
    ["TPS", { caseBasis: "tps" }],
    ["an immediate relative's", { caseBasis: "family", familyCategory: "IR" }],
  ] as const)("never says a family gets a green card through %s case", (_, c) => {
    view.value = { isMain: true, main, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} own follows={familyFollowsCase(c)} />);
    expect(screen.queryByText(COMES_THROUGH)).not.toBeInTheDocument();
    expect(screen.getByText(/own case to follow it here beside yours/)).toBeInTheDocument();
  });

  it.each([
    ["an F2A", { caseBasis: "family", familyCategory: "F2A" }],
    ["an employment", { caseBasis: "employment" }],
  ] as const)("says a family usually gets green cards through %s case", (_, c) => {
    view.value = { isMain: true, main, members: [], candidates: [] };
    render(<HouseholdCard caseId={"c1" as never} own follows={familyFollowsCase(c)} />);
    expect(screen.getByText(COMES_THROUGH)).toBeInTheDocument();
  });
});
