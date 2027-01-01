import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { FilingDeniedNote } from "../FilingDeniedNote";

const text = (caseData: Record<string, unknown>, of?: "i539") => render(<FilingDeniedNote caseData={caseData} of={of} />).container.textContent ?? "";
const ON = "2026-11-02";
const BY = "by December 2, 2026, or December 7, 2026 if USCIS mailed the decision";

describe("what a denied filing says", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-20T17:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("leads with the last day and what it's for, by the form", () => {
    expect(text({ caseBasis: "n400", n400DenialDate: ON })).toContain(`USCIS has to receive a request for a hearing ${BY}`);
    expect(text({ caseType: "h1b", h1bDenialDate: ON })).toContain(`USCIS has to receive an appeal or a motion ${BY}`);
    expect(text({ caseBasis: "opt", optDenialDate: ON })).toContain(`USCIS has to receive a motion ${BY}`);
    expect(text({ i539DenialDate: ON }, "i539")).toContain("A denied I-539 can't be appealed.");
  });

  it("never offers an appeal where the rules allow none, or a day for a DACA denial", () => {
    for (const c of [{ caseBasis: "i751", i751DenialDate: ON }, { caseBasis: "asylum", i730DenialDate: ON }, { caseBasis: "h4", h4DenialDate: ON }]) {
      expect(text(c)).toContain("There's no appeal");
      expect(text(c)).not.toContain("Appeal the denial");
    }
    const daca = text({ caseBasis: "daca", i821dDenialDate: ON });
    expect(daca).toContain("There's no appeal and no motion");
    expect(daca).not.toMatch(/December|30 days|I-290B/);
  });

  it("says an ended day has ended", () => {
    vi.setSystemTime(new Date("2026-12-08T17:00:00Z"));
    const said = text({ caseBasis: "n400", n400DenialDate: ON });
    expect(said).toContain("The 30 days to file a request for a hearing ended on December 7, 2026");
    expect(said).not.toContain("has to receive");
  });

  it("says a refugee travel document can be appealed on an asylum case, and that advance parole can't", () => {
    const read = (caseBasis: string) => {
      const { container, unmount } = render(<FilingDeniedNote caseData={{ caseBasis, apFilingDate: "2026-08-03", apDenialDate: "2026-12-10" }} of="ap" />);
      const said = container.textContent ?? "";
      unmount();
      return said;
    };
    expect(read("asylum")).toContain("A denied refugee travel document can be appealed");
    expect(read("asylum")).not.toContain("There's no appeal");
    expect(read("employment")).toContain("There's no appeal");
  });
});
