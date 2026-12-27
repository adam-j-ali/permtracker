/**
 * The rules on when a figure over shared asylum timelines may show: the numbers themselves, that the Privacy Policy
 * states the ones it promises, and that a page draws nothing that breaks one. The build's side is
 * scripts/test_asylum_figures.py.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { ASYLUM_FIGURE_RULES, ASYLUM_WAIT_LABELS, orMore, parseAsylumFigures } from "@/lib/asylumFigures";
import { ASYLUM_WAITS } from "@convex/lib/asylumTimeline";

const wait = (over: object = {}) => ({ id: "filedToInterview", weeks: 103, people: 5, ...over });
const doc = (over: object = {}) => ({
  builtOn: "2027-01-04",
  all: [wait()],
  offices: [{ id: "newark", waits: [{ id: "filedToInterview", weeks: 98 }] }],
  outcomes: { asOf: "2027-01-04", granted: 10, referred: 5, denied: 0, total: 20 },
  lastDecisions: 20,
  ...over,
});
const parse = (over: object = {}) => parseAsylumFigures(JSON.stringify(doc(over)));

describe("when an asylum figure may show", () => {
  it("holds the approved numbers, two of them promised in the Privacy Policy", () => {
    expect(ASYLUM_FIGURE_RULES).toMatchObject({ minPeople: 5, minOutside: 4, minDecisions: 20, minDecisionsMoved: 5, rebuildDays: 7, countsTo: 5 });
    const policy = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8").replace(/" \+\s*"/g, "");
    expect(policy).toContain("for each asylum office, from at least five people");
    expect(policy).toContain("for all offices together, from at least 20 decisions");
  });

  it("reads the four waits the export sends", () => {
    expect(ASYLUM_WAIT_LABELS.map((w) => w.id)).toEqual(ASYLUM_WAITS.map((w) => w.id));
  });

  it("hands the page an office's median alone, and nothing the build keeps for itself", () => {
    expect(parse()).toEqual({
      builtOn: "2027-01-04",
      all: [{ id: "filedToInterview", label: "Filing to interview", weeks: 103, people: 5 }],
      offices: [{ id: "newark", name: "Newark, NJ", waits: { filedToInterview: 98 } }],
      outcomes: { asOf: "2027-01-04", granted: 10, referred: 5, denied: 0, total: 20 },
    });
    const counted = parse({ offices: [{ id: "newark", people: 6, waits: [{ id: "filedToInterview", weeks: 98, people: 6 }] }] });
    expect(JSON.stringify(counted?.offices)).not.toContain("people");
    const held = ["0123456789abcdef"];
    const marked = parse({ all: [wait({ held })], offices: [{ id: "newark", waits: [{ id: "filedToInterview", weeks: 98, held }] }], outcomes: { ...doc().outcomes, held } });
    expect(marked).toEqual(parse());
  });

  it("drops a wait under 5 people, an office's with it, counts under 20 decisions, and a part that isn't whole weeks", () => {
    expect(parse({ all: [wait({ people: 4 })], outcomes: null })).toBeNull();
    expect(parse({ all: [wait({ people: 4 })] })).toMatchObject({ all: [], offices: [] });
    expect(parse({ outcomes: { asOf: "2027-01-04", granted: 10, referred: 5, denied: 0, total: 15 } })?.outcomes).toBeNull();
    expect(parse({ offices: [{ id: "newark", waits: [{ id: "filedToInterview", weeks: 98.4 }] }] })?.offices).toEqual([]);
    expect(parse({ offices: [{ id: "elsewhere", waits: [{ id: "filedToInterview", weeks: 98 }] }] })?.offices).toEqual([]);
  });

  it("draws no exact count: a figure with one that isn't rounded to fives is dropped", () => {
    expect(parse({ all: [wait({ people: 7 })], outcomes: null })).toBeNull();
    for (const over of [{ granted: 11 }, { referred: 6 }, { denied: 4 }, { total: 21 }]) expect(parse({ outcomes: { ...doc().outcomes, ...over } })?.outcomes).toBeNull();
  });

  it("words a count as that many or more", () => {
    expect([orMore(20), orMore(1_000), orMore(0)]).toEqual(["20 or more", "1,000 or more", "fewer than 5"]);
  });

  it("reads nothing from a missing or broken version", () => {
    for (const body of [null, "", "{", "null", "{}", '{"builtOn":"soon"}']) expect(parseAsylumFigures(body)).toBeNull();
  });
});
