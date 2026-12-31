import type { ReactElement } from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import { REPORTED_GROUPS, type ReportedSummary, type StepFigure, type StepGroup } from "@/lib/reportedSummary";

const headlines = vi.fn();
const summary = vi.fn();
vi.mock("@/lib/db/officialHeadlines", () => ({ getOfficialHeadlines: (g: StepGroup[]) => headlines(g) }));
const marks = vi.fn(async (_groups: unknown, official: Partial<Record<StepGroup, OfficialHeadline>>) =>
  Object.values(official).flatMap((h) => (h.span ? [{ ...h.span, kind: h.kind }] : [])),
);
vi.mock("@/lib/db/stepMarks", () => ({ getStepMarks: (g: unknown, o: Partial<Record<StepGroup, OfficialHeadline>>) => marks(g, o) }));
vi.mock("@/lib/db/reportedSummary", () => ({ getReportedSummary: () => summary(), stepHeld: async () => undefined }));
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

// vitest.setup.ts stands the section in as nothing for the page tests. This file tests the section itself.
const { StepBothSources } = await vi.importActual<typeof import("../StepBothSources")>("../StepBothSources");

/**
 * The both-sources section, picture first (Dec 1 2026): each step group pairs the agency's figure with people's steps
 * drawn as bars on one scale. What must hold, whatever the layout: both sources show for every step group (the
 * owner's Nov 20 call), every figure the section held before is still in the page (the owner's Nov 12 rule: words
 * become a picture or move into a fold, nothing goes), and the words a reader faces before opening a fold are few.
 */

const I140: OfficialHeadline = {
  value: "3.9 months",
  label: "USCIS's median for the I-140",
  note: "Half of the I-140s USCIS decided in the quarter that ended June 30, 2026 took less time than this.",
  when: "Quarter ended June 30, 2026",
  href: "/uscis-processing-times/i-140",
  kind: "official",
  span: { days: 119, steps: ["i140-premium", "i140-regular"], name: "USCIS's median", value: "3.9 months" },
};
const I485: OfficialHeadline = {
  value: "290,705",
  label: "Employment-based I-485s pending at USCIS",
  note: "At the end of October 2026, from USCIS's monthly report to Congress.",
  when: "End of October 2026",
  href: "/uscis-processing-times/i-485",
  kind: "official",
};

const step = (id: string, label: string, group: StepGroup, over: Partial<StepFigure> = {}): StepFigure => ({
  id, label, group, verified: false, n: 79, windowDays: 183, median: 64, p25: 41, p75: 97,
  before: { median: 57, n: 98 }, allTime: 400,
  months: [
    { month: "2026-09", n: 11, median: 60 },
    { month: "2026-10", n: 3, median: null },
    { month: "2026-11", n: 14, median: 71 },
  ],
  ...over,
});

const PREMIUM = step("i140-premium", "I-140 filed to decided, premium", "i140");
const BIO = step("i485-bio", "I-485 filed to biometrics", "i485", { n: 1219, median: 40, p25: 28, p75: 50, before: { median: 29, n: 2646 } });
const RARE = step("i485-ap", "I-485 filed to travel document", "i485", { n: 3, windowDays: null, median: null, p25: null, p75: null, before: null, allTime: 12 });

const SUMMARY = { today: "2026-12-01", steps: [PREMIUM, BIO, RARE], headline: {}, waiting: {}, i140: [] } as unknown as ReportedSummary;

async function draw(props: Parameters<typeof StepBothSources>[0]) {
  const { container } = render((await StepBothSources(props)) as ReactElement);
  return container;
}

/** The words a reader faces: every closed fold's body taken out, its summary kept, and nothing screen-reader-only. */
function facing(root: HTMLElement): string {
  const copy = root.cloneNode(true) as HTMLElement;
  for (const d of copy.querySelectorAll("details:not([open])")) {
    for (const child of [...d.children]) if (child.tagName !== "SUMMARY") child.remove();
  }
  // A chart's axis labels aren't words to read.
  for (const el of copy.querySelectorAll(".sr-only, [data-axis]")) el.remove();
  return (copy.textContent ?? "").replace(/\s+/g, " ");
}

const all = (root: HTMLElement) => (root.textContent ?? "").replace(/\s+/g, " ");
const words = (s: string) => s.split(" ").filter((w) => /[A-Za-z]/.test(w)).length;

afterEach(() => vi.clearAllMocks());

describe("StepBothSources", () => {
  it("pairs each step group's agency figure with people's steps, for every group asked for", async () => {
    headlines.mockResolvedValue({ i140: I140, i485: I485 });
    summary.mockResolvedValue(SUMMARY);
    const root = await draw({ groups: ["i140", "i485"], here: "/uscis-processing-times" });
    // The sources switch is a group too, named by its own label: the step groups carry theirs in aria-label, and each list's chart is left out.
    const groups = [...root.querySelectorAll('[role="group"][aria-label]:not(.chart-tips)')];
    expect(groups.map((g) => g.getAttribute("aria-label"))).toEqual(["The I-140", "The I-485"]);
    // Each group holds both sources: the agency's card and people's rows.
    for (const g of groups) {
      expect(g.querySelector('[data-source-kind~="official"]'), g.getAttribute("aria-label")!).not.toBeNull();
      expect(g.querySelector('[data-source-kind="community"]'), g.getAttribute("aria-label")!).not.toBeNull();
    }
    expect(groups[0]!.textContent).toContain("I-140 filed to decided, premium");
    expect(groups[1]!.textContent).toContain("I-485 filed to biometrics");
  });

  it("keeps every figure in the page, the details in each row's fold", async () => {
    headlines.mockResolvedValue({ i140: I140, i485: I485 });
    summary.mockResolvedValue(SUMMARY);
    const root = await draw({ groups: ["i140", "i485"], here: "/uscis-processing-times" });
    const text = all(root);
    // The agency's figures: the figure, its date, the sentence behind it and its page.
    for (const s of [I140.value, I140.when, I140.note, I485.value, I485.when, I485.note]) expect(text).toContain(s);
    expect(root.querySelector('a[href="/uscis-processing-times/i-140"]')?.textContent).toBe("The I-140: the agency's figures");
    // People's: the count, the window, whose record, the median, the middle half, the move and the 6 months before.
    expect(text).toContain("79 cases finished in the last 6 months, self-reported.");
    expect(text).toContain("Median 64 days, the middle half 41 to 97 days.");
    expect(text).toContain("7 days slower than the 6 months before (57 days, 98 cases).");
    expect(text).toContain("Median 40 days, the middle half 28 to 50 days.");
    expect(text).toContain("11 days slower than the 6 months before (29 days, 2,646 cases).");
    // Each month's median and count, a thin month named as one.
    expect(text).toContain("Sep 2026: 60 days, 11 cases");
    expect(text).toContain("Oct 2026: 3 cases, too few for a median");
    expect(text).toContain("Nov 2026: 71 days, 14 cases");
    // The agency's wait on the steps that measure the same span, and only there.
    expect(text).toContain("USCIS's median: 3.9 months.");
    const premium = [...root.querySelectorAll("li")].find((li) => li.textContent?.includes("premium"))!;
    const bio = [...root.querySelectorAll("li")].find((li) => li.textContent?.includes("biometrics"))!;
    expect(premium.querySelectorAll("[data-mark]").length).toBe(1);
    expect(bio.querySelectorAll("[data-mark]").length).toBe(0);
    // A step people rarely report: its counts, never a figure.
    expect(text).toContain("I-485 filed to travel document");
    expect(text).toContain("12 ever reported");
    expect(text).toContain("A figure needs 5 cases finished in the last 12 months, and this step has 3.");
  });

  it("shows the figure, its date and the median at once, and keeps the rest shut", async () => {
    headlines.mockResolvedValue({ i140: I140, i485: I485 });
    summary.mockResolvedValue(SUMMARY);
    const root = await draw({ groups: ["i140", "i485"], here: "/uscis-processing-times" });
    const seen = facing(root);
    for (const s of ["3.9 months", "Quarter ended June 30, 2026", "290,705", "End of October 2026", "I-140 filed to decided, premium",
      "79 cases", "64 days", "7 days slower", "I-485 filed to biometrics", "1,219 cases", "40 days", "11 days slower"]) {
      expect(seen).toContain(s);
    }
    expect(seen).not.toContain("the middle half 41 to 97");
    expect(seen).not.toContain(I140.note);
    expect(seen).not.toContain("Sep 2026");
    // Every fold starts shut, and the picture carries no words of its own to a screen reader.
    expect(root.querySelectorAll("details[open]")).toHaveLength(0);
    for (const bar of root.querySelectorAll(".bg-chart-blue")) expect(bar.closest('[aria-hidden="true"]')).not.toBeNull();
    // Each step's row says its name and seven words more at most ("79 cases half done within 64 days 7 days slower"), and one more short line where another
    // source measures the same step ("USCIS's median: about 119 days"), where a
    // card said about 60: its count line, its median sentence, the 6 months before and each month's median.
    const rows = [...root.querySelectorAll('li[data-source-kind="community"]')];
    expect(rows).toHaveLength(3);
    for (const row of rows) {
      const name = row.querySelector(".font-heading")!.textContent!.replace(/\s+/g, " ");
      expect(words(facing(row as HTMLElement)) - words(name), name).toBeLessThanOrEqual(row.querySelector("[data-mark]") ? 11 : 7);
    }
  });

  it("adds only the agency's figures on a page that draws people's steps itself", async () => {
    headlines.mockResolvedValue({ i140: I140, i485: I485 });
    const root = await draw({ groups: ["i140", "i485"], reported: false, here: "/perm-processing-times" });
    expect(summary).not.toHaveBeenCalled();
    expect(all(root)).toContain("3.9 months");
    expect(all(root)).toContain(I485.note);
    expect(root.querySelector('[data-source-kind="community"]')).toBeNull();
  });

  it("says which side couldn't be read, and keeps the other", async () => {
    headlines.mockResolvedValue({ i140: I140 });
    summary.mockRejectedValue(new Error("connection reset"));
    const failed = await draw({ groups: ["i140"] });
    expect(all(failed)).toContain("3.9 months");
    expect(all(failed)).toContain("The cases people reported can't be read right now.");

    headlines.mockResolvedValue({});
    summary.mockResolvedValue(SUMMARY);
    const noAgency = await draw({ groups: ["i140"] });
    expect(all(noAgency)).toContain("This step's figures can't be read right now.");
    expect(all(noAgency)).toContain("I-140 filed to decided, premium");
  });

  it("draws every step people report, the family's I-130 included, when nobody has reported it yet", async () => {
    headlines.mockResolvedValue({});
    summary.mockResolvedValue({ ...SUMMARY, steps: [] });
    for (const g of REPORTED_GROUPS) expect(all(await draw({ groups: [g], gate: true, foldOnPhone: true })), g).toContain("go by the figure in the card");
  });

  it("links a figure's own page from everywhere but that page", async () => {
    headlines.mockResolvedValue({ i140: I140 });
    summary.mockResolvedValue(SUMMARY);
    const own = await draw({ groups: ["i140"], here: "/uscis-processing-times/i-140" });
    expect(own.querySelector('a[href="/uscis-processing-times/i-140"]')).toBeNull();
    expect(all(own)).toContain("Quarter ended June 30, 2026");
  });
});
