/**
 * What the review-stage components must actually put on the page.
 *
 * Every assertion here corresponds to a way this page could quietly mislead
 * somebody: a withheld figure rendered as a zero, a rare stage summarised
 * instead of shown, one of the funnel's two denominators quoted alone, or a
 * marker label printed away from the line it names.
 */
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { wilsonInterval } from "@convex/lib/wilson";

import type { ReviewStage, StageCohort, StageRecord } from "@/lib/db/rfi";
import { OccupationRates } from "../OccupationRates";
import { RfiOutcomes } from "../RfiOutcomes";
import { StageCensus } from "../StageCensus";
import { StageMonths, StageMonthsTable, tailEnd } from "../StageMonths";
import { StageGlossary } from "../StageGlossary";
import { StageAges, StageAgesTable } from "../StageAges";
import { isReviewStage, stageMeta } from "../stageMeta";

function stage(over: Partial<ReviewStage> & { status: string }): ReviewStage {
  return {
    cases: 100,
    employerNames: 40,
    topEmployer: "An Employer, LLC",
    topEmployerCases: 5,
    seenFrom: "2026-08-26",
    seenTo: "2026-08-26",
    ageBand: { p10: 341, median: 372, p90: 424, n: 100 },
    ...over,
  };
}

describe("stageMeta", () => {
  it("puts an unrecognised status in the review group, not the queue", () => {
    // DOL added `DENIED - BALCA DISMISSED` to this feed with one case while
    // the live-backlog query was being written. A new string defaulted into
    // the ordinary queue disappears inside a 94,000-case row; defaulted into
    // review it lands on the chart where somebody sees it.
    const m = stageMeta("SOME BRAND NEW STATUS");
    expect(m.group).toBe("review");
    expect(isReviewStage("SOME BRAND NEW STATUS")).toBe(true);
    expect(m.label).toBe("Some brand new status");
    expect(m.phrase).toBeTruthy();
  });

  it("gives every known stage a noun phrase that is not the shouted label", () => {
    // The first version of this test asserted the phrase held no run of three
    // capitals, and "open RFIs" is the correct phrase for RFI ISSUED. An
    // acronym inside a sentence is not shouting. What actually matters is that
    // the phrase is not the raw status string and is not fully upper-case.
    for (const status of ["RFI ISSUED", "APPLICATION ON HOLD", "BALCA APPEALS"]) {
      const m = stageMeta(status);
      expect(m.phrase).not.toBe(status);
      expect(m.phrase).not.toBe(m.phrase.toUpperCase());
    }
    expect(stageMeta("RFI ISSUED").phrase).toBe("open RFIs");
    expect(stageMeta("APPLICATION ON HOLD").phrase).toBe("applications on hold");
  });
});

describe("StageAges", () => {
  const stages = [
    stage({ status: "RFI ISSUED", cases: 905 }),
    stage({ status: "IN PROCESS", cases: 71, ageBand: null }),
  ];

  it("draws only the stages that have a publishable band", () => {
    const { container } = render(<StageAges stages={stages} />);
    expect(screen.getByText("RFI issued, 905 cases")).toBeInTheDocument();
    expect(container.textContent).not.toContain("In process");
  });

  it("says a figure is absent rather than printing a zero or a dash", () => {
    render(<StageAgesTable stages={stages} />);
    // A dash reads as "nothing here" and a zero reads as a measurement of
    // zero. Both are claims; this is not.
    const withheld = screen.getAllByText("not shown");
    expect(withheld.length).toBe(2); // median and range, for IN PROCESS
    const row = screen.getByText("In process").closest("tr");
    expect(within(row as HTMLElement).getAllByText("not shown")).toHaveLength(2);
  });

  it("keeps every stage in the table even when its band is withheld", () => {
    render(<StageAgesTable stages={stages} />);
    expect(screen.getByText("In process")).toBeInTheDocument();
    expect(screen.getByText("71")).toBeInTheDocument();
  });

  it("says the RFIs' day and the oldest stage's, and draws DOL's average on the same scale", () => {
    const old = stage({ status: "BALCA APPEALS", ageBand: { p10: 500, median: 744, p90: 900, n: 100 } });
    const { container } = render(<StageAges stages={[old, ...stages]} dolAverage={{ days: 186, label: "DOL's own average" }} />);
    expect(container.querySelector("[data-answer]")?.textContent).toMatch(/^Half of the open RFIs are past day 372 from filing, and half of the .* are past day 744\.$/);
    expect([...container.querySelectorAll<HTMLElement>("[data-tip] > span")].map((b) => b.style.width)).toEqual(["50%", "100%", "25%"]);
  });
});

describe("StageCensus", () => {
  it("prints the contents of a stage too small to summarise", () => {
    const records: StageRecord[] = [
      {
        status: "SUPERVISED RECRUITMENT",
        employer: "The White House",
        jobTitle: "Wisdom",
        filingMonth: "2026-07",
      },
    ];
    render(
      <StageCensus
        stages={[stage({ status: "SUPERVISED RECRUITMENT", cases: 2, ageBand: null })]}
        smallRecords={records}
        smallMax={20}
      />,
    );
    // Showing the rows beats a curated exclusion list: the reader gets the
    // same evidence, and it keeps working for the next odd record.
    expect(screen.getByText(/The White House/)).toBeInTheDocument();
    expect(screen.getByText(/Wisdom/)).toBeInTheDocument();
  });

  it("names the dominant employer beside a concentrated count", () => {
    render(
      <StageCensus
        stages={[
          stage({
            status: "APPLICATION ON HOLD",
            cases: 1789,
            employerNames: 7,
            topEmployer: "Cognizant Technology Solutions US Corporation",
            topEmployerCases: 1768,
          }),
        ]}
        smallRecords={[]}
        smallMax={20}
      />,
    );
    // "1,789 applications on hold" reads as a programme-wide pattern. It is
    // one company, and a reader who is not told that has been misled by a
    // true number.
    expect(
      screen.getByText(/Cognizant Technology Solutions US Corporation/),
    ).toBeInTheDocument();
    expect(screen.getByText(/1,768 of these/)).toBeInTheDocument();
  });

  it("never rounds a rare stage down to nothing", () => {
    const { container } = render(
      <StageCensus
        stages={[
          stage({ status: "ANALYST REVIEW", cases: 94_432 }),
          stage({ status: "REQUEST FOR REVIEW", cases: 2, ageBand: null }),
        ]}
        smallRecords={[]}
        smallMax={20}
      />,
    );
    // 2 in 94,434 is 0.002%, which `toFixed(1)` renders as "0.0%".
    expect(container.textContent).toContain("under 0.1%");
    expect(container.textContent).not.toMatch(/\b0\.0%/);
  });
});

describe("RfiOutcomes", () => {
  const funnel = {
    totalTracked: 211_719,
    everIssued: 3213,
    resolved: 2151,
    certified: 1799,
    denied: 210,
    withdrawn: 142,
    stillOpen: 1062,
    medianDaysToDecision: 33,
    observedAt: 1,
    source: "test",
  };

  it("states both denominators, because the flattering one is quotable alone", () => {
    const { container } = render(<RfiOutcomes funnel={funnel} />);
    const text = container.textContent ?? "";
    expect(text).toContain("84%"); // of the RFIs that reached a decision
    expect(text).toContain("56%"); // of every RFI ever issued
    expect(text).toContain("1,062"); // the ones with no decision yet
  });

  it("sizes every segment against the same denominator so the rows nest", () => {
    const { container } = render(<RfiOutcomes funnel={funnel} />);
    const widths = [...container.querySelectorAll<HTMLElement>("div[style*='width']")]
      .map((el) => parseFloat(el.style.width))
      .filter((n) => Number.isFinite(n));
    // Normalising the outcome row to its own 100% would put certified at 83.6
    // and turn the funnel into two unrelated bar charts.
    expect(widths).toContainEqual(expect.closeTo((1799 / 3213) * 100, 3));
    expect(widths).toContainEqual(expect.closeTo((2151 / 3213) * 100, 3));
  });

  it("gives the four outcomes four colours, not one at four opacities", () => {
    const { container } = render(<RfiOutcomes funnel={funnel} />);
    const fills = new Set(
      [...container.querySelectorAll<HTMLElement>("[style*='background-color']")]
        .map((el) => el.style.backgroundColor)
        .filter(Boolean),
    );
    expect(fills.size).toBeGreaterThanOrEqual(4);
  });

  it("paints the segments in the soft chart colours, each edged in ink for 3:1", () => {
    // Round 3 (Oct 15 2026): no grey or black in charts. The soft fills sit
    // under the WCAG 1.4.11 graphic floor on their own, so the shapes take
    // their contrast from ink: every segment ends in a 2px ink rule
    // (--border is #141414 in light, and #6B6B6B at 3.5:1 on dark), inside a
    // 2px ink frame.
    const { container } = render(<RfiOutcomes funnel={funnel} />);
    const segs = [...container.querySelectorAll<HTMLElement>("[style*='background-color']")].filter((el) =>
      el.className.includes("border-r-2"),
    );
    expect(segs.length).toBe(4);
    for (const el of segs) expect(el.style.backgroundColor).toMatch(/var\(--chart-(green|red|orange|yellow|purple)\)/);
    for (const el of segs) expect(el.className).toMatch(/border-border/);
    const frames = [...container.querySelectorAll<HTMLElement>(".border-foreground.border-2")];
    expect(frames.length).toBeGreaterThan(0);
  });

  it("names every segment in its hover detail, because hue cannot be the only channel", () => {
    // Certified (#1D8229) against no-decision-yet (#B45309) is 1.02:1 — the
    // two are separable by hue and by nothing else, and four categories cannot
    // be spread across a luminance ramp without one landing on the page.
    // The names ride ChartTips' data-tip (hover, tap and arrow keys), not a
    // native title, which a phone never shows.
    const { container } = render(<RfiOutcomes funnel={funnel} />);
    const titles = [...container.querySelectorAll("[data-tip]")].map((e) =>
      e.getAttribute("data-tip"),
    );
    for (const label of ["Certified", "Denied", "Withdrawn", "No decision yet"]) {
      expect(titles.some((t) => t?.startsWith(label))).toBe(true);
    }
  });
});

describe("OccupationRates", () => {
  const cut = {
    from: "2025-05",
    to: "2025-09",
    filed: 52_690,
    rfi: 894,
    baseline: 1.7,
    withheld: 4,
    rows: [
      {
        title: "NAIL TECHNICIAN / NAIL TECH ASSISTANT",
        rfi: 15,
        rfiEmployers: 10,
        filed: 51,
        filedEmployers: 22,
        rate: 29.41,
        ci: { lo: 18.6, hi: 43.1 },
      },
      {
        title: "SOFTWARE ENGINEER",
        rfi: 14,
        rfiEmployers: 12,
        filed: 1848,
        filedEmployers: 656,
        rate: 0.76,
        ci: { lo: 0.5, hi: 1.3 },
      },
    ],
  };

  it("puts the population on every row and the field rate above them", () => {
    const { container } = render(<OccupationRates cut={cut} />);
    const text = container.textContent ?? "";
    expect(text).toContain("1.70%");
    expect(text).toContain("15 of 51 reviewed");
    expect(text).toContain("that DOL has reviewed");
    expect(text).toContain("10 employers");
  });

  it("says how many titles were withheld and why", () => {
    const { container } = render(<OccupationRates cut={cut} />);
    const text = container.textContent ?? "";
    expect(text).toContain("4 more");
    expect(text).toContain("five distinct");
  });

  it("prints an interval, because 15-of-51 and 14-of-1848 are not equally solid", () => {
    const { container } = render(<OccupationRates cut={cut} />);
    const text = container.textContent ?? "";
    // The one Wilson interval: the plain plus-or-minus goes below zero exactly
    // where these rates live. Two intervals, one per row, and the small-n row must be wider.
    expect(text.match(/95% interval/g) ?? []).toHaveLength(2);
    const width = (k: number, n: number) => {
      const ci = wilsonInterval(k, n)!;
      return ci.hi - ci.lo;
    };
    expect(width(15, 51)).toBeGreaterThan(width(14, 1848));
  });

  it("keeps a below-baseline row visible instead of collapsing it to nothing", () => {
    const { container } = render(<OccupationRates cut={cut} />);
    // 0.76 against a 29.41 maximum is 2.6% of the track. Without a pixel
    // floor the bar is sub-pixel and reads as "no data".
    const bars = [...container.querySelectorAll<HTMLElement>("span[style*='width']")];
    expect(bars.every((b) => b.style.width.includes("max("))).toBe(true);
  });
});

describe("StageMonths", () => {
  const cohorts: StageCohort[] = [
    { month: "2025-08", filed: 9677, stages: { "RFI ISSUED": 249 } },
    { month: "2025-09", filed: 13_629, stages: { "RFI ISSUED": 324 } },
    { month: "2025-10", filed: 1616, stages: { "RFI ISSUED": 4 } },
  ];

  it("says where half the stage's cases were filed, and prints the tallest month's count alone", () => {
    const { container } = render(<StageMonths cohorts={cohorts} statuses={["RFI ISSUED"]} now="2025-08" />);
    expect(container.querySelector("[data-answer]")?.textContent).toBe("324 of the 577 open RFIs were filed in September 2025.");
    const printed = [...container.querySelectorAll('span[aria-hidden="true"]')].map((s) => s.textContent?.trim()).filter(Boolean);
    expect(printed).toEqual(["324"]);
    expect(container.textContent).toContain("Lime is August 2025");
  });

  it("draws a long tail of near-empty months as one column, up to one case in twenty", () => {
    expect(tailEnd([0, 1, 1, 1, 1, 96], 1, 100)).toBe(5);
    expect(tailEnd([3, 1, 1, 95], 0, 100)).toBe(3);
    expect(tailEnd([1, 1, 98], 0, 100)).toBe(0);
    expect(tailEnd([4, 4, 4, 88], 0, 100)).toBe(0);
  });

  it("keeps every exact count in the table, which ships in the same HTML", () => {
    const { container } = render(
      <StageMonthsTable cohorts={cohorts} statuses={["RFI ISSUED"]} />,
    );
    const text = container.textContent ?? "";
    for (const n of ["249", "324", "4", "9,677", "13,629"]) {
      expect(text).toContain(n);
    }
  });
});

describe("StageMonthsTable pages", () => {
  it("shows the filing months a page at a time, every month kept in the page", () => {
    const cohorts: StageCohort[] = Array.from({ length: 30 }, (_, i) => ({
      month: `20${23 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`,
      filed: 1000 + i,
      stages: { "RFI ISSUED": i + 1 },
    }));
    const { container } = render(<StageMonthsTable cohorts={cohorts} statuses={["RFI ISSUED"]} />);
    const body = container.querySelector('tbody[id^="paged-"]');
    expect(body?.children).toHaveLength(30);
    const rules = [...container.querySelectorAll("style")].map((s) => s.textContent ?? "").join(" ");
    expect(rules).toContain(`#${body?.id} > :nth-child(n+26) { display: none; }`);
    expect(screen.getByRole("navigation", { name: "Pages of filing months" })).toBeInTheDocument();
  });
});

describe("StageGlossary counts", () => {
  /**
   * A count and its date have to come from the same measurement.
   *
   * Measured on the live site: the hub stamped RFI ISSUED's 965 cases
   * "August 30, 2026" while the stage's own page stamped the same 965
   * "August 27, 2026", because the hub used the latest `seenTo` across ALL
   * stages and the leaf used this stage's own. One number, two dates, two
   * pages that link to each other - the same defect the shared count was
   * written to prevent, moved onto the stamp.
   */
  it("dates each count from that stage's own observation, not a global one", () => {
    render(
      <StageGlossary
        auditQueue={null}
        counts={{ "RFI ISSUED": 965 }}
        asOf="2026-08-30"
        asOfByStatus={{ "RFI ISSUED": "2026-08-27" }}
      />,
    );
    // Read aloud whole; shown as the number with its short date under it.
    expect(screen.getByText("965").parentElement?.textContent).toContain("965 cases, as of August 27, 2026");
    expect(screen.getByText("Aug 27")).toBeInTheDocument();
    expect(screen.queryByText(/August 30, 2026/)).toBeNull();
    expect(screen.queryByText("Aug 30")).toBeNull();
  });

  it("falls back to the census date for a stage with no observation of its own", () => {
    // A stage holding nothing today returns no row, so it has no `seenTo`.
    // It still gets a real zero and a real date rather than a bare number.
    render(
      <StageGlossary
        auditQueue={null}
        counts={{ "PENDING AUDIT RESPONSE": 0 }}
        asOf="2026-08-30"
        asOfByStatus={{}}
      />,
    );
    expect(screen.getByText("0").parentElement?.textContent).toContain("0 cases, as of August 30, 2026");
    expect(screen.getByText("Aug 30")).toBeInTheDocument();
  });

  it("links a stage's cases from inside its entry, never from the row's toggle", () => {
    render(
      <StageGlossary
        auditQueue={null}
        counts={{ "RFI ISSUED": 965, "PENDING AUDIT RESPONSE": 0 }}
        asOf="2026-08-30"
      />,
    );
    // A link inside a <summary> is a control inside a control (axe:
    // nested-interactive), so the count is text and the list is linked below.
    const links = screen.getAllByRole("link", { name: "List the cases at this stage" });
    expect(links).toHaveLength(1);
    // The link target must be the route `generateStaticParams` produces.
    expect(links[0]).toHaveAttribute("href", "/perm-rfi-audit/rfi-issued");
    expect(links[0]!.closest("summary")).toBeNull();
    for (const summary of document.querySelectorAll("summary")) {
      expect(summary.querySelector("a, button, input")).toBeNull();
    }
  });
});
