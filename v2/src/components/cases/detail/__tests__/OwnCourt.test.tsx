import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { resetCourtList } from "@/lib/courtList";

const update = vi.hoisted(() => vi.fn());
const clock = vi.hoisted(() => ({ open: true }));
const outcomes = vi.hoisted(() => ({ open: false }));
vi.mock("convex/react", () => ({ useMutation: () => update, useQuery: () => undefined }));
vi.mock("@/hooks/useAsylumCourtClockOpen", () => ({ useAsylumCourtClockOpen: () => clock.open }));
vi.mock("@/hooks/useCaseOutcomesOpen", () => ({ useCaseOutcomesOpen: () => outcomes.open }));

import { courtDraftErrors, OwnCourt } from "../OwnCourt";

/**
 * A person's own case never opens the case form, so its court and hearings are added and edited on its own page, and
 * saved through the same mutation the form uses.
 */
function Page({ c, ask = true }: { c: Record<string, unknown>; ask?: boolean }) {
  const [editing, setEditing] = useState(false);
  return <OwnCourt caseData={{ _id: "case1", ...c }} ask={ask} editing={editing} onEditing={setEditing} />;
}

beforeEach(() => {
  resetCourtList();
  clock.open = true;
  outcomes.open = false;
  update.mockReset().mockResolvedValue(null);
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ slug: "miami-florida", name: "Miami, Florida" }]), { status: 200 })));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a court on the person's own case page", () => {
  it("is added in place, with a hearing, and never leaves the page", async () => {
    const { container } = render(<Page c={{ caseBasis: "tps" }} />);
    expect(container.querySelector('a[href*="/edit"]')).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Add the court and hearings" }));
    await screen.findByRole("option", { name: "Miami, Florida" });
    fireEvent.change(screen.getByRole("combobox", { name: /^Immigration court/ }), { target: { value: "miami-florida" } });
    fireEvent.click(screen.getByRole("button", { name: "Add a hearing" }));
    // A hearing with no day is refused here, before any save.
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Pick the day of the hearing.")).toBeInTheDocument();
    expect(update).not.toHaveBeenCalled();
    fireEvent.change(container.querySelector('input[name="courtHearings.0.date"]')!, { target: { value: "2090-06-02" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledOnce());
    // A TPS case never sends what only an asylum case keeps.
    expect(update.mock.calls[0]![0]).toEqual({
      id: "case1",
      immigrationCourt: "miami-florida",
      courtHearings: [{ id: expect.stringMatching(/^hearing-\d+-[a-z0-9]+$/), date: "2090-06-02", kind: "master" }],
    });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Save" })).toBeNull());
  });

  it("is edited from its card, and cleared by picking none", async () => {
    const c = { caseBasis: "daca", immigrationCourt: "miami-florida", courtHearings: [{ id: "hearing-1-a", date: "2090-06-02", kind: "master" }] };
    render(<Page c={c} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit the court and hearings" }));
    await screen.findByRole("option", { name: "Miami, Florida" });
    fireEvent.change(screen.getByRole("combobox", { name: /^Immigration court/ }), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Remove hearing 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "case1", immigrationCourt: null, courtHearings: [] }));
  });

  it("keeps an asylum case's decision and remand, and checks them as the save does", async () => {
    render(<Page c={{ caseBasis: "asylum", i589FilingDate: "2025-01-10", immigrationCourt: "miami-florida", asylumJudgeDecisionDate: "2026-05-01" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit the court and hearings" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "case1", immigrationCourt: "miami-florida", courtHearings: [], asylumJudgeDecisionDate: "2026-05-01", asylumRemandDate: null }));
    const draft = { court: undefined, hearings: [], decided: "2026-05-01", remanded: "2026-04-01" };
    expect(courtDraftErrors(draft, { i589FilingDate: "2025-01-10" }, true, "2026-12-23")).toEqual({ asylumRemandDate: "The case can't be sent back before the judge decided it" });
    expect(courtDraftErrors({ ...draft, remanded: undefined }, { i589FilingDate: "2026-06-01" }, true, "2026-12-23")).toHaveProperty("asylumJudgeDecisionDate");
  });

  it("keeps a Notice to Appear and the judge's decision once a case may, and asks for neither before", async () => {
    const c = { caseBasis: "tps", immigrationCourt: "miami-florida", asylumJudgeDecisionDate: "2026-05-01" };
    const { container, unmount } = render(<Page c={c} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit the court and hearings" }));
    expect(container.querySelector('[name="noticeToAppearDate"], [name="judgeOutcome"]')).toBeNull();
    unmount();
    outcomes.open = true;
    const open = render(<Page c={c} />).container;
    fireEvent.click(screen.getByRole("button", { name: "Edit the court and hearings" }));
    fireEvent.change(open.querySelector('input[name="noticeToAppearDate"]')!, { target: { value: "2025-02-03" } });
    fireEvent.change(open.querySelector('select[name="judgeOutcome"]')!, { target: { value: "terminated" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(update).toHaveBeenCalledWith({ id: "case1", immigrationCourt: "miami-florida", courtHearings: [], asylumJudgeDecisionDate: "2026-05-01", noticeToAppearDate: "2025-02-03", judgeOutcome: "terminated" }));
    const draft = { court: undefined, hearings: [], decided: undefined, remanded: undefined, judged: "removal" };
    expect(courtDraftErrors(draft, {}, false, "2026-12-23", true)).toHaveProperty("asylumJudgeDecisionDate");
  });

  it("says why a save was refused, and keeps what was typed", async () => {
    update.mockRejectedValue(new Error("network"));
    render(<Page c={{ caseBasis: "tps", immigrationCourt: "miami-florida" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Edit the court and hearings" }));
    fireEvent.click(await screen.findByRole("button", { name: "Save" }));
    expect(await screen.findByText(/couldn.t be saved just now/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
  });

  it("isn't offered where nobody is asked", () => {
    const { container } = render(<Page c={{ caseBasis: "opt" }} ask={false} />);
    expect(container.textContent).toBe("");
  });
});
