// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { COURT_LEAD, courtStage, type CourtCase } from "@/lib/supremeCourt";
import { SupremeCourtCases } from "../SupremeCourtCases";

const TODAY = "2026-12-24";
const CASE: CourtCase = {
  docket: "25-5",
  name: "Mullin v. O.L.",
  question: "Whether an alien stopped on the Mexican side of the border arrives in the United States.",
  questionUrl: "https://www.supremecourt.gov/qp/25-00005qp.pdf",
  grantedOn: "2025-11-17",
  arguedOn: "2026-03-24",
  decidedOn: "2026-06-25",
  outcome: "Reversed",
  summary: "An alien arrives in the United States only by crossing the border.",
  opinionUrl: "https://www.supremecourt.gov/opinions/25pdf/25-5_test.pdf",
  docketUrl: "https://www.supremecourt.gov/docket/docketfiles/html/public/25-5.html",
  readOn: "2026-12-24",
};
const said = (cases: CourtCase[]) => render(<SupremeCourtCases cases={cases} today={TODAY} />).container;
const words = (el: Element) => el.textContent!.replace(/\s+/g, " ").trim();

describe("where a case stands", () => {
  it("never tells an argument day still ahead as past", () => {
    const at = (arguedOn: string | null) => courtStage({ grantedOn: "2026-10-05", arguedOn, decidedOn: null }, TODAY);
    expect(at("2026-12-23")).toBe("Argued, not decided yet");
    expect(at("2026-12-24")).toBe("Argued today");
    expect(at("2026-12-25")).toBe("Argument set");
    expect(at(null)).toBe("Taken, no argument day yet");
  });
});

describe("the Supreme Court's cases", () => {
  it("shows nothing before the first build", () => {
    expect(said([]).innerHTML).toBe("");
  });

  it("says each day, the question, the ruling and where to read it", () => {
    const el = said([CASE]);
    expect(words(el)).toContain("Taken Nov 17, 2025, argued Mar 24, 2026, decided Jun 25, 2026");
    expect(words(el)).toContain("Whether an alien stopped");
    expect(words(el)).toContain("read Dec 24, 2026.");
    expect([...el.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual([CASE.opinionUrl, CASE.questionUrl, CASE.docketUrl]);
  });

  it("says an argument ahead is to come, and counts the open cases", () => {
    const text = words(said([{ ...CASE, docket: "26-9", arguedOn: "2027-01-12", decidedOn: null, outcome: "Not decided yet", summary: null, opinionUrl: null }, CASE]));
    expect(text).toContain("Argument set");
    expect(text).toContain("to be argued Jan 12, 2027");
    expect(text).toContain("1 of them not decided yet");
  });

  it("never counts an old case with no decision day as waiting", () => {
    const text = words(said([{ ...CASE, decidedOn: null, outcome: "No ruling listed" }]));
    expect(text).toContain("No ruling listed");
    expect(text).not.toContain("not decided yet");
  });

  it("gives the older cases a line each, linked to the opinion or the docket", () => {
    const many = Array.from({ length: COURT_LEAD + 2 }, (_, i) => ({ ...CASE, docket: `08-${i + 1}`, opinionUrl: i % 2 ? CASE.opinionUrl : null }));
    const el = said(many);
    expect(words(el)).toContain("2 earlier cases");
    const older = [...el.querySelectorAll("li.doc-line a")].map((a) => a.getAttribute("href"));
    expect(older).toEqual([CASE.opinionUrl, CASE.docketUrl]);
  });
});
