import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";


const ask = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/usePublicQuery", () => ({ usePublicQuery: ask }));
const replace = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => window.location.pathname,
  useRouter: () => ({ replace }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { HowSoon } from "../HowSoon";

const figure = { n: 96, median: 193, p25: 100, p75: 250, windowDays: 183, within: [[1, 1], [2, 4], [3, 11], [6, 48], [12, 93]] as const };
const choices = [
  { id: "i485-ap", label: "I-485 filed to travel document", group: "I-485", verified: false, bases: ["employment", "family"] as const },
  { id: "perm", label: "PERM filed to decided", group: "PERM", verified: false, bases: ["employment"] as const },
];
const idle = { data: undefined, failed: false, failure: null, retry: () => {}, previous: undefined };
const draw = () => render(<HowSoon step={choices[0]!} figure={figure} choices={choices} today="2026-12-22" keepInAddress={false} />);

describe("how soon a step comes, over any time", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    ask.mockReset();
    ask.mockReturnValue(idle);
  });

  it("opens on the page's own figure and asks for nothing", () => {
    draw();
    expect(screen.getByText(/4 of 96 people \(4\.2%\) had it within 2 months, and 48 \(50%\) within 6 months/)).toBeInTheDocument();
    expect(ask).toHaveBeenLastCalledWith("skip");
  });

  it("asks for the step and the time a reader picks, and names both over the answer", () => {
    ask.mockImplementation((url: string) => (url === "skip" ? idle : { ...idle, data: { ...figure, n: 3, median: null, within: null } }));
    draw();
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "month" } });
    fireEvent.change(screen.getByLabelText("Month"), { target: { value: "2026-10" } });
    expect(ask).toHaveBeenLastCalledWith("/api/reported-step?step=i485-ap&basis=employment&time=2026-10&by=finished");
    expect(document.body.textContent).toContain("I-485 filed to travel document, finished in October 2026");
    expect(screen.getByText(/3 people have reported it\. A share needs at least 5/)).toBeInTheDocument();
  });

  it("keeps a reader's two days in order, and drops the kind of case a step doesn't hold", () => {
    draw();
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "family" } });
    fireEvent.change(screen.getByLabelText("Step"), { target: { value: "perm" } });
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "range" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-03-31" } });
    expect(ask).toHaveBeenLastCalledWith("/api/reported-step?step=perm&basis=employment&time=2026-03-31..2026-03-31&by=finished");
    expect(screen.queryByLabelText("Category")).toBeNull();
  });

  it("narrows a step to one category, names it over the answer, and draws the months under it", () => {
    const months = [{ month: "2026-10", n: 4, median: null }, { month: "2026-11", n: 82, median: 158 }, { month: "2026-12", n: 71, median: 171 }];
    ask.mockImplementation((url: string) => (url === "skip" ? idle : { ...idle, data: { ...figure, months } }));
    render(<HowSoon step={choices[0]!} figure={figure} choices={[{ ...choices[0]!, bases: ["employment", "eb3", "family"] }]} today="2026-12-24" keepInAddress={false} />);
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "eb3" } });
    expect(ask).toHaveBeenLastCalledWith("/api/reported-step?step=i485-ap&basis=eb3&time=6&by=finished");
    expect(document.body.textContent).toContain("EB-3, I-485 filed to travel document, finished in the last 6 months");
    expect(document.body.textContent).toMatch(/Oct ’26\s*4 people\s*too few for a median/);
    expect(document.body.textContent).toMatch(/Dec ’26\s*so far\s*71 people\s*half in 171 days/);
  });

  it("answers only for a step the section offers, whatever the address asks", () => {
    window.history.replaceState(null, "", "/?step=i485-gc&time=1");
    render(<HowSoon step={choices[0]!} figure={figure} choices={choices} today="2026-12-22" />);
    expect(ask).toHaveBeenLastCalledWith("skip");
    expect(document.body.textContent).toContain("I-485 filed to travel document, finished in the last 6 months");
  });

  it("never names the standing figure by a time it wasn't counted over, with no list to pick from", () => {
    window.history.replaceState(null, "", "/?time=1");
    render(<HowSoon step={choices[0]!} figure={figure} choices={null} today="2026-12-22" />);
    expect(document.body.textContent).toContain("finished in the last 6 months");
  });

  it("writes a pick into the address without asking the server for the page again, and adds no history step", () => {
    window.history.replaceState(null, "", "/green-card-timelines#how-soon");
    const steps = window.history.length;
    const view = render(<HowSoon step={choices[0]!} figure={figure} choices={choices} today="2026-12-22" />);
    fireEvent.change(screen.getByLabelText("Time frame"), { target: { value: "3" } });
    expect(window.location.search + window.location.hash).toBe("?time=3#how-soon");
    expect(window.history.length).toBe(steps);
    expect(replace).not.toHaveBeenCalled();
    view.unmount();
    window.history.replaceState(null, "", "/");
  });
});
