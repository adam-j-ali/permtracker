import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const calls = vi.hoisted(() => ({ update: vi.fn() }));
vi.mock("convex/react", () => ({ useMutation: () => calls.update }));
vi.mock("../JobStateWages", () => ({ JobStateWages: ({ soc, state }: { soc: string; state: string }) => <p>{`wages ${soc} ${state}`}</p> }));
vi.mock("@/components/soc/SocPicker", () => ({
  SocPicker: ({ id, value, onChange }: { id: string; value: string; onChange: (v: string) => void }) => <input id={id} value={value} onChange={(e) => onChange(e.target.value)} />,
}));

import { JobLevelCard } from "../JobLevelCard";

const ID = "case1" as never;
const show = (caseData: Record<string, unknown>, skip: string[] = [], onSkip = vi.fn(), open = true) =>
  render(<JobLevelCard caseId={ID} caseData={caseData} skip={new Set(skip)} onSkip={onSkip} open={open} />);

beforeEach(() => calls.update.mockReset().mockResolvedValue(null));

describe("the job and wage level questions on a person's own case", () => {
  it("draws nothing while its switch is off", () => {
    const { container } = show({}, [], vi.fn(), false);
    expect(container).toBeEmptyDOMElement();
  });

  it("asks one at a time, the next once the one before is saved or skipped", () => {
    const onSkip = vi.fn();
    const skips = () => screen.queryAllByRole("button", { name: /^Skip/ }).map((b) => b.getAttribute("aria-label"));
    const first = show({}, [], onSkip);
    expect(skips()).toEqual(["Skip: Your job"]);
    fireEvent.click(screen.getByRole("button", { name: "Skip: Your job" }));
    expect(onSkip).toHaveBeenCalledWith("jobLevel:socCode");
    first.unmount();
    const second = show({}, ["jobLevel:socCode"]);
    expect(skips()).toEqual(["Skip: The state you work in"]);
    second.unmount();
    show({ socCode: "15-1252", jobOrderState: "TX" });
    expect(skips()).toEqual(["Skip: Wage level on the wage determination"]);
  });

  it("asks a skipped one no more, and keeps it in a shut fold", () => {
    const { container } = show({}, ["jobLevel:jobOrderState"]);
    expect(screen.queryByRole("button", { name: "Skip: The state you work in" })).toBeNull();
    expect(container.querySelector("details")?.open).toBe(false);
  });

  it("saves a choice to the case's own field, and words that aren't a code save nothing", async () => {
    const state = show({}, ["jobLevel:socCode"]);
    fireEvent.change(screen.getAllByLabelText("The state you work in")[0]!, { target: { value: "TX" } });
    fireEvent.click(screen.getByRole("button", { name: "Save: The state you work in" }));
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, jobOrderState: "TX" }));
    calls.update.mockClear();
    state.unmount();
    show({});
    fireEvent.change(screen.getByLabelText("Your job"), { target: { value: "software" } });
    fireEvent.click(screen.getByRole("button", { name: "Save: Your job" }));
    expect(calls.update).not.toHaveBeenCalled();
  });

  it("keeps the saved title when the same code is saved again, and clears it when a new code is typed", async () => {
    const change = (to?: string) => {
      const { unmount } = show({ socCode: "15-1252", socTitle: "Software developers", jobOrderState: "TX", pwdWageLevel: "Level II" });
      fireEvent.click(screen.getByRole("button", { name: "Change: Your job" }));
      if (to) fireEvent.change(screen.getByLabelText("Your job"), { target: { value: to } });
      fireEvent.click(screen.getByRole("button", { name: "Save: Your job" }));
      return unmount;
    };
    const first = change();
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, socCode: "15-1252" }));
    first();
    calls.update.mockClear();
    const second = change("15-1253");
    await waitFor(() => expect(calls.update).toHaveBeenCalledWith({ id: ID, socCode: "15-1253", socTitle: null }));
    second();
    calls.update.mockClear();
    change("15-1252 software");
    expect(calls.update).not.toHaveBeenCalled();
  });

  it("shows DOL's wages for the saved job and state, and offers the estimate only with no level saved", () => {
    show({ socCode: "15-1252", jobOrderState: "TX" });
    expect(screen.getByText("wages 15-1252 TX")).toBeInTheDocument();
    expect(screen.getByText("Which wage level will DOL likely give this job?")).toBeInTheDocument();
  });

  it("asks nothing already answered and offers no estimate once the level is known", () => {
    show({ socCode: "15-1252", jobOrderState: "TX", pwdWageLevel: "Level II" });
    expect(screen.queryByRole("button", { name: /^Skip/ })).toBeNull();
    expect(screen.queryByText("Which wage level will DOL likely give this job?")).toBeNull();
    expect(screen.getByRole("button", { name: "Change: Your job" })).toBeInTheDocument();
  });
});
