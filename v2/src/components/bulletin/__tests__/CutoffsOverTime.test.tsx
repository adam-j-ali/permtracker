import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { cellsOf, lineOf, packLine, periodMove, stepRuns, timesBack, LINE_COUNTRIES } from "@/lib/bulletinLineHistory";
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

  it("counts each time a line went back or shut, across a month with no bulletin", () => {
    expect(timesBack(["01FEB13", "", "01JAN13", "U", "U", "01JAN13", "C", "01JAN14"])).toBe(3);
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
});
