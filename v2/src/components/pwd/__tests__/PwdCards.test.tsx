import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { CatchingUp } from "../CatchingUp";
import { PwdDateEstimate } from "../PwdDateEstimate";
import { PwdQueuesTile } from "@/components/board/pwd/WaitSection";
import type { PwdDayData } from "@/lib/pwdDay";

// The estimate reads today; pin it (Saturday Oct 31 2026, midday Eastern).
beforeAll(() => {
  vi.useFakeTimers({ now: new Date("2026-10-31T16:00:00Z"), toFake: ["Date"] });
});
afterAll(() => {
  vi.useRealTimers();
});

const DATA: PwdDayData = {
  queue: {
    asOf: "2026-10-31",
    byDay: [
      ["2026-07-27", 336],
      ["2026-07-28", 717],
      ["2026-08-03", 780],
      ["2026-08-14", 760],
    ],
    pace: { perWorkday: 700, fast: 775, slow: 669, workdaysUsed: 19 },
  },
  tested: null,
  measuredRange: [],
};

describe("PwdDateEstimate", () => {
  it("shows the ruler's empty state until a day is picked", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    expect(screen.getAllByText("Pick the day it was filed").length).toBeGreaterThan(0);
    expect(screen.queryByText(/^Around /)).toBeNull();
  });

  it("opens on the day a link carries (?filed=), and ignores one that isn't a date", () => {
    window.history.pushState({}, "", "/tools/pwd-calculator?filed=2026-08-14");
    Element.prototype.scrollIntoView = vi.fn();
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    expect((screen.getByLabelText("The day the wage request was filed") as HTMLInputElement).value).toBe("2026-08-14");
    expect(screen.getByText(/2,213 requests filed before it are still waiting/)).toBeTruthy();
    cleanup();
    window.history.pushState({}, "", "/tools/pwd-calculator?filed=tomorrow");
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    expect((screen.getByLabelText("The day the wage request was filed") as HTMLInputElement).value).toBe("");
    window.history.pushState({}, "", "/");
  });

  it("dates a request filed after the day DOL is on, with the requests ahead", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    fireEvent.change(screen.getByLabelText("The day the wage request was filed"), { target: { value: "2026-08-14" } });
    expect(screen.getByText(/^Around /)).toBeTruthy();
    // 336 + 717 + 780 ahead, and half of the same day's 760.
    expect(screen.getByText(/2,213 requests filed before it are still waiting/)).toBeTruthy();
  });

  it("says any day now for a request filed on or before the day DOL is deciding", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    fireEvent.change(screen.getByLabelText("The day the wage request was filed"), { target: { value: "2026-07-20" } });
    expect(screen.getByText("Any day now")).toBeTruthy();
    // DOL has reached the day, so nothing counts down to a date.
    expect(document.body.textContent).not.toMatch(/to go/);
  });

  it("says a day DOL has finished is finished, with no date and no countdown", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" filedByDay={[["2026-07-20", 826], ["2026-07-27", 700]]} />);
    const box = screen.getByLabelText("The day the wage request was filed");
    fireEvent.change(box, { target: { value: "2026-07-20" } });
    expect(screen.getByText("That day's requests are all decided")).toBeTruthy();
    expect(screen.getByText("DOL finished all 826 requests filed that day.")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/to go|Any day now/);
    // 336 of this day's are still in process.
    fireEvent.change(box, { target: { value: "2026-07-27" } });
    expect(screen.getByText("Any day now")).toBeTruthy();
    expect(screen.getByText("364 of the 700 requests filed that day are decided.")).toBeTruthy();
  });

  it("says how many of that day's requests are decided", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" filedByDay={[["2026-08-14", 800]]} />);
    fireEvent.change(screen.getByLabelText("The day the wage request was filed"), { target: { value: "2026-08-14" } });
    expect(screen.getByText("40 of the 800 requests filed that day are decided.")).toBeTruthy();
  });

  it("finds the request itself for someone with no number: the employer's name and the same day", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      asked.push(url);
      const request = { caseNumber: "P-100-26226-000123", status: "IN PROCESS", employer: "Acme Robotics, Inc.", jobTitle: "Controls Engineer", final: false, filedOn: "2026-08-14" };
      // The finder's answer for one day (src/lib/findCase.ts).
      const answer = {
        program: "pwd", asked: { employer: "acme", title: "", firm: "" }, by: "window", window: { from: "2026-08-14", to: "2026-08-14", assumed: false }, cases: [request], matched: 1, ofEmployer: 1,
        capped: false, period: { filed: 800, decided: 40, waiting: 760 }, close: [], firmUnknown: false, decidedOnly: false,
      };
      return new Response(JSON.stringify(answer), { status: 200 });
    }));
    const { unmount } = render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    fireEvent.change(screen.getByRole("textbox", { name: /employer/i }), { target: { value: "acme" } });
    expect(asked).toEqual([]);
    fireEvent.change(screen.getByLabelText("The day the wage request was filed"), { target: { value: "2026-08-14" } });
    expect(await screen.findByRole("link", { name: "P-100-26226-000123" })).toHaveAttribute("href", "/perm-case-status?case=P-100-26226-000123");
    // Wage requests alone, so no chooser, read for the estimate's own day.
    expect(asked).toEqual(["/api/find-case?program=pwd&employer=acme&from=2026-08-14&to=2026-08-14"]);
    expect(screen.queryByRole("group", { name: "Kind of filing" })).toBeNull();
    unmount();
    vi.unstubAllGlobals();
  });

  it("refuses a day that hasn't come", () => {
    render(<PwdDateEstimate data={DATA} lineDay="2026-07-27" />);
    fireEvent.change(screen.getByLabelText("The day the wage request was filed"), { target: { value: "2026-12-01" } });
    expect(screen.getByText(/hasn.t come yet/)).toBeTruthy();
  });
});

describe("CatchingUp", () => {
  const day = { from: "2026-10-30", to: "2026-10-30", out: 339, issued: 334, withdrawn: 4, filed: 663 };
  const week = { from: "2026-10-24", to: "2026-10-30", out: 3277, issued: null, withdrawn: null, filed: 3041 };

  it("opens on the week, the fairer read", () => {
    render(<CatchingUp day={day} week={week} noun="requests" />);
    expect(screen.getByRole("button", { name: "Week" }).getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByText("Gaining ground: 236 more left the line than joined it")).toBeTruthy();
  });

  it("leads with the answer and draws the gap where the shorter bar ends", () => {
    const { container } = render(<CatchingUp day={day} week={week} noun="requests" />);
    const verdict = screen.getByText(/^Gaining ground/);
    const firstBar = screen.getByText("Left the line");
    // The answer comes before the bars in the reading order.
    expect(verdict.compareDocumentPosition(firstBar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("+236")).toBeTruthy();
    const gap = container.querySelector<HTMLElement>("[data-testid=flow-gap]")!;
    expect(gap.style.left).toBe(`${(3041 / 3277) * 100}%`);
    expect(gap.style.width).toBe(`${(236 / 3277) * 100}%`);
  });

  it("switches to the day, and says a Friday runs light", () => {
    render(<CatchingUp day={day} week={week} noun="requests" />);
    fireEvent.click(screen.getByRole("button", { name: "Day" }));
    expect(screen.getByText(/Losing ground: 324 more joined/)).toBeTruthy();
    expect(screen.getByText(/about half as many on a Friday/)).toBeTruthy();
    expect(screen.getByText("DOL issued 334, and employers withdrew 4.")).toBeTruthy();
  });
});

describe("the wage request board's second-look table", () => {
  const board = (reviews: Parameters<typeof PwdQueuesTile>[0]["reviews"]) => (
    <PwdQueuesTile
      dol={{ frontier: "June 2026", asOf: "September 30, 2026" }}
      others={[{ program: "H-1B", month: "2026-06" }]}
      reviews={reviews}
    />
  );

  it("lists each program's redetermination and Director review months, PERM first", () => {
    render(
      board([
        { kind: "redetermination", program: "H-1B", month: "2026-08", raw: "August 2026" },
        { kind: "redetermination", program: "PERM", month: "2026-07", raw: "July 2026" },
        { kind: "center-director", program: "CW-1", month: "2026-09", raw: "September 2026" },
        { kind: "center-director", program: "H-1B", month: null, raw: "N/A" },
      ]),
    );
    const rows = screen.getAllByRole("row").slice(1).map((r) => [...r.children].map((c) => c.textContent!.trim()));
    expect(rows).toEqual([
      ["PERM", "July 2026", "Not listed"],
      ["CW-1", "Not listed", "September 2026"],
      ["H-1B", "August 2026", "None published"],
    ]);
  });

  it("draws no table when DOL's reading has none", () => {
    render(board([]));
    expect(screen.queryByRole("table")).toBeNull();
  });
});
