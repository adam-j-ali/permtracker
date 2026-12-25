import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ask = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery: ask }));
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import type { FormDecisions } from "@/lib/decisionsOverTime";
import { DecisionsOverTime } from "../DecisionsOverTime";

const days = { from: "2026-12-01", to: "2026-12-21", days: Array.from({ length: 21 }, () => [100, 10] as const) };
const I485: FormDecisions = { form: "I-485", days, official: { months: [{ month: "2026-10", decided: [40_000, 5_000] }, { month: "2026-11", decided: [33_000, 6_000] }] } };
const ALL: FormDecisions = { form: "all", days, official: null };
const idle = { data: undefined, failed: false, failure: null, retry: () => {} };
const said = () => document.body.textContent!.replace(/\u2011/g, "-").replace(/\u2060/g, "");

describe("a form's decisions over any time", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    ask.mockReset();
    ask.mockReturnValue(idle);
  });

  it("opens on the last three months, each count under its own name, never one total", () => {
    render(<DecisionsOverTime standing={I485} />);
    expect(ask).toHaveBeenLastCalledWith("skip");
    expect(said()).toContain("I-485, decided in the last 3 months");
    expect(said()).toContain("Our daily count from December 1, 2026 to December 21, 2026");
    expect(said()).toContain("USCIS's own report from October 2026 to November 2026");
    expect(screen.getByText("2,100")).toBeInTheDocument();
    expect(screen.getByText("73,000")).toBeInTheDocument();
    expect(said()).not.toContain("75,100");
    expect(said()).toContain("don't add them together");
    expect(screen.queryByLabelText("Form")).toBeNull();
  });

  it("counts a reader's own days from what it holds, asking for nothing", () => {
    const { rerender } = render(<DecisionsOverTime standing={I485} />);
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "month" } });
    rerender(<DecisionsOverTime standing={I485} />);
    expect(window.location.search).toBe("?time=2026-12");
    window.history.replaceState(null, "", "/?time=2026-12-02..2026-12-04");
    rerender(<DecisionsOverTime standing={{ ...I485 }} />);
    expect(screen.getByText("300")).toBeInTheDocument();
    expect(said()).not.toContain("still filling");
    expect(ask).toHaveBeenLastCalledWith("skip");
  });

  it("asks once for another form, and never answers under its name with the last one's", () => {
    window.history.replaceState(null, "", "/?of=I-140&time=1");
    const { rerender } = render(<DecisionsOverTime standing={ALL} forms={["I-140", "I-485"]} />);
    expect(ask).toHaveBeenCalledWith("/api/uscis-decision-counts?form=I-140");
    expect(said()).toContain("Counting I-140.");
    expect(screen.queryByText("2,100")).toBeNull();
    ask.mockReturnValue({ ...idle, data: { form: "I-140", days: { ...days, days: days.days.map(() => [7, 3]) }, official: null } });
    rerender(<DecisionsOverTime standing={{ ...ALL }} forms={["I-140", "I-485"]} />);
    expect(screen.getByText("147")).toBeInTheDocument();
    expect(said()).toContain("Our daily count starts December 1, 2026, and USCIS's monthly report doesn't cover the I-140.");
  });

  it("keeps to its own form when the address names one it doesn't offer", () => {
    window.history.replaceState(null, "", "/?of=I-999");
    render(<DecisionsOverTime standing={ALL} forms={["I-140"]} />);
    expect(ask).toHaveBeenLastCalledWith("skip");
    expect(said()).toContain("Every form, decided in the last 3 months");
  });

  it("sets a second form beside the first over the same days, and says which had more approvals", () => {
    window.history.replaceState(null, "", "/?beside=I-765");
    const slow = { ...days, days: days.days.map(() => [60, 40] as const) };
    ask.mockImplementation((url: string) => (url.endsWith("form=I-765") ? { ...idle, data: { form: "I-765", days: slow, official: null } } : idle));
    render(<DecisionsOverTime standing={I485} others={["I-485", "I-765"]} evidence={{ "I-485": 0.0634, "I-765": 0.0171 }} />);
    expect(said()).toContain("I-485 beside the I-765, decided in the last 3 months");
    expect(said()).toContain("USCIS approved a larger share of I-485 decisions than of I-765 decisions, by 30.9 points.");
    expect(said()).toMatch(/Approved\s*90\.9%\s*60\.0%/);
    expect(said()).toMatch(/Asked for evidence.*6\.3%\s*1\.7%/);
    expect(said()).not.toContain("73,000");
  });
});
