/**
 * The ETA 9089 tab's status line on a case not filed yet. It read "Awaiting filing. Recruitment must be completed
 * first" under every unfiled case (Dec 14 2026), recruitment done and the filing window open included.
 */
import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";

import { filedLine, notFiledLine } from "../ETA9089Tab";

const text = (node: ReturnType<typeof notFiledLine>) => render(<p>{node}</p>).container.textContent;

describe("notFiledLine", () => {
  it("asks for recruitment while there's no window yet", () => {
    expect(text(notFiledLine(undefined, undefined, "2026-12-14"))).toBe("Awaiting filing. Recruitment must be completed first.");
  });

  it("names the opening day during the 30 days after recruitment", () => {
    expect(text(notFiledLine("2026-12-20", "2027-01-02", "2026-12-14"))).toBe("Recruitment is done. Ready to file from Dec 20, 2026, when the 30-day quiet period ends.");
  });

  it("says the window is open, with the last day to file, from its first day through its last", () => {
    expect(text(notFiledLine("2026-12-10", "2027-01-02", "2026-12-10"))).toBe("The filing window is open. File by Jan 2, 2027.");
    expect(text(notFiledLine("2026-12-10", "2027-01-02", "2027-01-02"))).toBe("The filing window is open. File by Jan 2, 2027.");
  });

  it("says the window closed the day after its last", () => {
    expect(text(notFiledLine("2026-12-10", "2027-01-02", "2027-01-03"))).toBe("The filing window closed Jan 2, 2027.");
  });
});

describe("filedLine", () => {
  it("names the audit and the day its answer is due, then that it was answered, then the plain wait", () => {
    expect(text(filedLine("2027-01-09", undefined, "2026-12-22"))).toBe("ETA 9089 filed and under audit. The answer is due Jan 9, 2027.");
    expect(text(filedLine("2027-01-09", undefined, "2027-01-10"))).toBe("ETA 9089 filed and under audit. The answer was due Jan 9, 2027.");
    expect(text(filedLine(undefined, "2026-12-20", "2026-12-22"))).toBe("ETA 9089 filed. Audit answered Dec 20, 2026. Awaiting DOL decision.");
    expect(text(filedLine(undefined, undefined, "2026-12-22"))).toBe("ETA 9089 filed. Awaiting DOL decision.");
  });
});
