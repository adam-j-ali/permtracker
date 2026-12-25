import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cellsOf, lineOf, packLine, periodMove, stepRuns, timesBackOrShut, LINE_COUNTRIES } from "@/lib/bulletinLineHistory";
import { spanWords } from "@/lib/dolFormat";
import type { CountryKey } from "@/lib/perm";

import { CutoffsOverTime } from "../CutoffsOverTime";

afterEach(() => vi.unstubAllGlobals());

describe("a cutoff's line over time", () => {
  it("holds each cutoff until the next bulletin, with no slope", () => {
    expect(stepRuns(["01JAN13", "01JAN13", "01MAR13"])).toEqual([
      [
        { start: 0, end: 2, iso: "2013-01-01" },
        { start: 2, end: 3, iso: "2013-03-01" },
      ],
    ]);
  });

  it("breaks at Unavailable and a missing month, and keeps Current off the dates", () => {
    expect(stepRuns(["01JAN13", "U", "01JAN13", "", "C", "01FEB13"]).map((run) => run.map((s) => s.iso))).toEqual([["2013-01-01"], ["2013-01-01"], [null], ["2013-02-01"]]);
  });

  it("measures the period between its two ends, and only when both are dates", () => {
    expect(periodMove(["01JAN13", "C", "31JAN13"])).toBe(30);
    expect(periodMove(["C", "01JAN13"])).toBeNull();
    expect(periodMove(["01JAN13", "U"])).toBeNull();
    expect(periodMove(["", "01JAN13"])).toBeNull();
  });

  it("counts the times a line went back apart from the times it shut, across a month with no bulletin", () => {
    expect(timesBackOrShut(["01FEB13", "", "01JAN13", "U", "U", "01JAN13", "C", "01JAN14"])).toEqual({ back: 2, shut: 1 });
  });

  it("says a move in whole years and months, and in days under two months", () => {
    expect(spanWords("2011-01-01", "2014-03-01")).toBe("3 years, 2 months");
    expect(spanWords("2014-03-15", "2013-03-15")).toBe("1 year");
    expect(spanWords("2014-01-15", "2014-03-14")).toBe("58 days");
    expect(spanWords("2014-01-01", "2014-01-02")).toBe("1 day");
  });

  it("keeps a skipped month as a gap", () => {
    const series = ["2026-01", "2026-03"].map((bulletinMonth) => ({ bulletinMonth, finalAction: { EB2: { india: "01JAN13" } }, datesForFiling: {} }));
    expect(cellsOf(lineOf("employment", "EB2", "india", series)).finalAction).toEqual(["01JAN13", "", "01JAN13"]);
  });
});

describe("CutoffsOverTime", () => {
  const packed = packLine({ from: "2025-12", finalAction: ["01JAN13", "01FEB13"], datesForFiling: ["", ""], full: false });
  const lines = Object.fromEntries(LINE_COUNTRIES.map((c) => [c, packed])) as Record<CountryKey, typeof packed>;

  it("keeps the drawing and says so when a category can't be read", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const { container } = render(<CutoffsOverTime categories={["EB2", "EB3"]} served={{ category: "EB2", lines }} newest="2026-01" />);
    const drawn = () => container.querySelector('path[data-country="india"]')!.getAttribute("d");
    const before = drawn();
    expect(before).not.toBe("");
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "EB3" } });
    await waitFor(() => expect(screen.getByText(/couldn.t be read/)).toBeInTheDocument());
    expect(drawn()).toBe(before);
    expect(within(container).getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("drops the failed read's words once the pick is one it holds", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    render(<CutoffsOverTime categories={["EB2", "EB3"]} served={{ category: "EB2", lines }} newest="2026-01" />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "EB3" } });
    await waitFor(() => expect(screen.getByText(/couldn.t be read/)).toBeInTheDocument());
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "EB2" } });
    expect(screen.queryByText(/couldn.t be read/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });
});
