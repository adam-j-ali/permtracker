import { describe, expect, it } from "vitest";

import {
  calculateCapGap,
  calculatePWDExpiration,
  calculateRFIDueDate,
  greenCardRenewalWindow,
  i751FilingWindow,
  n400EarliestFiling,
  n400FirstFilingDay,
  n400RefileDay,
  n400TripsCheck,
  rfeResponseDeadline,
} from "@convex/lib/perm";
import { checkJobChange } from "@convex/lib/perm";
import { annualFeeDue, asylumClock } from "@/lib/asylumClock";
import { asylumCourtClock } from "@/lib/asylumCourtClock";
import { courtClockWords, runningLines, lineText, stoppedWords } from "@/lib/asylumClockWords";
import { presenceAnswer, unlawfulPresence } from "@/lib/unlawfulPresence";
import { CAP_GAP_NOTES } from "@/lib/calculatorRules";
import { eadExtension } from "@/lib/eadExtension";
import { permDeadlines } from "@/lib/permDeadlines";

import { calculateDates, DATE_CALCULATION_NAMES, type DatedDay, type DateCalculationName } from "../dateCalculations";

const TODAY = "2026-12-28";
// Two years of one line: EB2 India is current from January 2016, and F2A is held so the family lines are read too.
const months = Array.from({ length: 24 }, (_, i) => `${2015 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, "0")}`);
const BULLETINS = {
  employment: months.map((m) => ({ bulletinMonth: m, finalAction: { EB2: { india: m >= "2016-01" ? "C" : "01JAN13" } }, datesForFiling: {} })),
  family: months.map((m) => ({ bulletinMonth: m, finalAction: { F2A: { india: "C" } }, datesForFiling: {} })),
};
const run = (calculation: string, values: Record<string, string>) =>
  calculateDates(calculation, (name) => values[name] ?? "", TODAY, BULLETINS);
const answer = (calculation: string, values: Record<string, string>) => {
  const r = run(calculation, values);
  if (!r.ok) throw new Error(r.message);
  return r.data as { dates: DatedDay[]; summary: string | null; warnings: string[]; notice: string };
};

interface Case {
  normal: Record<string, string>;
  /** The day the rule gives for the normal ask, among the answer's dates. */
  expected: () => string;
  /** A leap day, a weekend, June 30 or the case with nothing to extend. */
  edge: [Record<string, string>, (a: ReturnType<typeof answer>) => void];
  refused: [Record<string, string>, string];
}

const first = (a: ReturnType<typeof answer>) => a.dates[0]?.date;
const filing = { determined: "2026-03-10", firstStep: "2026-04-01", lastStep: "2026-05-15" };
const gap = { requestedStart: "2027-10-01", filed: "2027-04-15", optEnds: "2027-06-30" };
const ead = { cardExpires: "2025-09-30", category: "c9", renewalReceived: "2025-09-10" };

const child = {
  birthDate: "2000-03-10",
  category: "EB2",
  country: "india",
  priorityDate: "2014-05-01",
  petitionFiled: "2015-02-01",
  petitionApproved: "2015-08-01",
  childFiled: "no",
};

const asylumAsk = { filed: "2026-08-01" };
const presenceAsk = { cameIn: "dated", from: "2025-03-01", left: "2026-04-06", noneOfThese: "yes" };
const layoff = {
  stage: "i140-approved",
  i140Approved: "2026-08-01",
  withdrawn: "no",
  i485: "pending",
  i485Filed: "2026-09-01",
  status: "h1b",
  reason: "laid-off",
  lastDay: "2026-12-01",
  newJob: "same-similar",
};
const CASES: Record<DateCalculationName, Case> = {
  cspa_age: {
    normal: child,
    expected: () => "2016-01-01",
    // A February 29 birthday turns 21 on February 28.
    edge: [{ ...child, birthDate: "2000-02-29" }, (a) => expect(first(a)).toBe("2021-02-28")],
    refused: [{ ...child, childFiled: "" }, "Send childFiled"],
  },
  perm_filing: {
    normal: filing,
    expected: () =>
      permDeadlines({ pwdDate: filing.determined, firstRecruitment: filing.firstStep, lastRecruitment: filing.lastStep })!.rows[0]!.date,
    edge: [
      { determined: filing.determined, firstStep: filing.firstStep },
      (a) => {
        expect(a.dates.map((d) => d.label)).not.toContain("Ready to file the ETA-9089");
        expect(a.warnings).toContain("Send lastStep to get the first day the application can be filed.");
      },
    ],
    refused: [{}, "Send determined"],
  },
  pwd_validity: {
    normal: { determined: "2026-03-10" },
    expected: () => calculatePWDExpiration("2026-03-10"),
    // Issued in the window where the determination runs 90 days rather than to June 30.
    edge: [{ determined: "2026-05-15" }, (a) => expect(first(a)).toBe(calculatePWDExpiration("2026-05-15"))],
    refused: [{ determined: "2026-02-30" }, "real day"],
  },
  perm_audit: {
    normal: { letterDate: "2026-06-02" },
    expected: () => calculateRFIDueDate("2026-06-02"),
    edge: [{ letterDate: "2028-01-30" }, (a) => expect(first(a)).toBe(calculateRFIDueDate("2028-01-30"))],
    refused: [{ received: "2026-06-02" }, "Send letterDate"],
  },
  uscis_rfe: {
    normal: { noticeDate: "2026-06-02", responseDays: "84", mailed: "yes" },
    expected: () => rfeResponseDeadline({ noticeDate: "2026-06-02", responseDays: 84, mailed: true }).due,
    // Thirty days from here is a Saturday, so it moves to the next business day.
    edge: [
      { noticeDate: "2026-06-04", responseDays: "30", mailed: "no" },
      (a) => expect(first(a)).toBe(rfeResponseDeadline({ noticeDate: "2026-06-04", responseDays: 30, mailed: false }).due),
    ],
    refused: [{ noticeDate: "2026-06-02", responseDays: "84" }, "Send mailed"],
  },
  cap_gap: {
    normal: gap,
    expected: () => calculateCapGap(gap).until,
    edge: [
      { ...gap, optEnds: "2027-10-15" },
      (a) => {
        expect(a.dates).toEqual([]);
        expect(a.summary).toBe(CAP_GAP_NOTES.noGap);
      },
    ],
    refused: [{ requestedStart: "2027-10-01", filed: "2027-04-15" }, "Send optEnds"],
  },
  i751_window: {
    normal: { cardExpires: "2027-06-30" },
    expected: () => i751FilingWindow({ cardExpires: "2027-06-30", today: TODAY }).opens,
    edge: [{ cardExpires: "2028-02-29" }, (a) => expect(first(a)).toBe(i751FilingWindow({ cardExpires: "2028-02-29", today: TODAY }).opens)],
    refused: [{ cardExpires: "June 2027" }, "real day"],
  },
  green_card_renewal: {
    normal: { cardExpires: "2027-06-30" },
    expected: () => greenCardRenewalWindow({ cardExpires: "2027-06-30", today: TODAY }).opens,
    edge: [{ cardExpires: "2028-02-29" }, (a) => expect(first(a)).toBe(greenCardRenewalWindow({ cardExpires: "2028-02-29", today: TODAY }).opens)],
    refused: [{}, "Send cardExpires"],
  },
  citizenship_early_filing: {
    normal: { residentSince: "2022-03-10", basis: "five_years" },
    expected: () => n400EarliestFiling({ residentSince: "2022-03-10", path: "five" }).earliest,
    edge: [
      { residentSince: "2024-02-29", basis: "five_years" },
      (a) => expect(first(a)).toBe(n400EarliestFiling({ residentSince: "2024-02-29", path: "five" }).earliest),
    ],
    refused: [{ residentSince: "2022-03-10" }, "Send basis"],
  },
  citizenship_trips: {
    normal: { filingOn: "2027-03-10", basis: "five_years", trips: "2025-06-01:2025-06-20" },
    expected: () => n400TripsCheck({ path: "five", filingOn: "2027-03-10", trips: [{ left: "2025-06-01", returned: "2025-06-20" }] }).periodStart,
    // A trip of over a year breaks residence, so the answer gives both days it can file again.
    edge: [
      { filingOn: "2027-03-10", basis: "married_three_years", trips: "2025-01-05:2026-02-05" },
      (a) => {
        const trip = { left: "2025-01-05", returned: "2026-02-05" };
        expect(a.dates.map((d) => d.date)).toEqual(expect.arrayContaining([
          n400RefileDay("three", trip),
          n400FirstFilingDay({ path: "three", from: "2027-03-10", trips: [trip], unpresumed: true }),
        ]));
        expect(a.summary).toBe("A trip of a year or more breaks your residence.");
      },
    ],
    refused: [{ filingOn: "2027-03-10", basis: "five_years", trips: "2025-06-20:2025-06-01" }, "day left:day back"],
  },
  work_permit_extension: {
    normal: ead,
    expected: () => {
      const v = eadExtension({ cardExpires: ead.cardExpires, renewalReceived: ead.renewalReceived, category: "C09", sameCategory: true, i94Until: null });
      return v.kind === "extended" ? v.through : ead.cardExpires;
    },
    // No renewal filed, so nothing is extended and only the card's own day is given.
    edge: [{ cardExpires: ead.cardExpires, category: "c9" }, (a) => expect(a.dates.map((d) => d.date)).toEqual([ead.cardExpires])],
    refused: [{ cardExpires: ead.cardExpires }, "Send category"],
  },
  annual_asylum_fee: {
    normal: { filed: "2025-03-01" },
    expected: () => annualFeeDue("2025-03-01", TODAY),
    edge: [{ filed: "2024-02-29" }, (a) => expect(first(a)).toBe(annualFeeDue("2024-02-29", TODAY))],
    refused: [{ filed: "2027-01-01" }, "after today"],
  },
  asylum_clock: {
    normal: asylumAsk,
    expected: () => asylumClock({ filedOn: asylumAsk.filed, today: TODAY }).applyOn!,
    edge: [{ filed: "2026-08-01", stoppedAt: "90" }, (a) => expect(a.dates.map((d) => d.label)).toEqual(["Filed"])],
    refused: [{ filed: "2027-01-01" }, "after today"],
  },
  unlawful_presence: {
    normal: presenceAsk,
    expected: () => {
      const r = unlawfulPresence({ cameIn: "dated", from: presenceAsk.from, left: presenceAsk.left, stops: [], today: TODAY });
      return r?.kind === "bar" ? r.through! : "";
    },
    // Anything on the list that's true, or unsure, gets no date.
    edge: [{ ...presenceAsk, noneOfThese: "no" }, (a) => expect([a.dates, a.summary?.startsWith("Ask an immigration attorney")]).toEqual([[], true])],
    refused: [{ cameIn: "dated", from: "2025-03-01", left: "no" }, "Send noneOfThese"],
  },
  job_change: {
    normal: layoff,
    expected: () => "2027-01-30",
    edge: [{ ...layoff, i485Filed: "under-180", i140Approved: "under-180" }, (a) => expect(a.dates.map((d) => d.label)).toEqual(["The 60 days end, at the latest, on"])],
    refused: [{ ...layoff, newJob: "" }, "Send newJob"],
  },
};

describe("the question tools give their pages' own answers", () => {
  it("counts the asylum clock and says it in the calculator's sentences", () => {
    const clock = asylumClock({ filedOn: asylumAsk.filed, today: TODAY });
    const [first, second] = runningLines(clock, TODAY);
    expect(answer("asylum_clock", asylumAsk).summary).toBe(`${first.map(lineText).join("")} ${lineText(second)}`);
    expect(answer("asylum_clock", { ...asylumAsk, stoppedAt: "90" }).summary).toContain(stoppedWords(asylumClock({ filedOn: asylumAsk.filed, today: TODAY, stoppedAt: 90 })));
    const hearings = [{ id: "0", date: "2026-10-01", kind: "master" as const, adjournment: "02" }];
    const court = courtClockWords(asylumCourtClock({ filedOn: asylumAsk.filed, today: TODAY, hearings })!);
    expect(answer("asylum_clock", { ...asylumAsk, hearings: "2026-10-01:02" }).summary).toBe(`${court.answer} ${court.detail}`);
    expect(answer("asylum_clock", { ...asylumAsk, hearings: "2026-10-01" }).summary).toContain("Add the adjournment code");
  });

  it("refuses asylum input it can't count, and more hearings than it reads", () => {
    const said = (values: Record<string, string>) => {
      const r = run("asylum_clock", { ...asylumAsk, ...values });
      return r.ok ? "" : r.message;
    };
    expect(said({ filed: "1949-12-31" })).toContain("between");
    expect(said({ cardExpires: "2036-12-29" })).toContain("between");
    expect(said({ hearings: "2036-12-29:02" })).toContain("between");
    expect(said({ hearings: "2026-10-01:ZZ" })).toContain("day:code");
    expect(said({ hearings: Array(101).fill("2026-10-01:02").join(",") })).toContain("at most 100");
    expect(said({ daysSoFar: "10", stoppedAt: "20" })).toContain("one of");
    expect(said({ daysSoFar: "900" })).toContain("more days than have passed");
    expect(said({ remanded: "2026-10-01" })).toContain("judge decided");
  });

  it("says the unlawful presence verdict the calculator says, and keeps its limits", () => {
    const r = unlawfulPresence({ cameIn: "dated", from: presenceAsk.from, left: presenceAsk.left, stops: [], today: TODAY })!;
    const said = presenceAnswer(r, presenceAsk.left)!;
    expect(answer("unlawful_presence", presenceAsk).summary).toBe([said.verdict, ...said.more].join(" "));
    // D/S gets no date, whatever else is sent.
    expect(answer("unlawful_presence", { cameIn: "ds" }).dates).toEqual([]);
    const no = run("unlawful_presence", { ...presenceAsk, left: "2027-01-01" });
    expect(no.ok ? "" : no.message).toContain("in the future");
  });

  it("gives the job change check's own findings and steps", () => {
    const page = checkJobChange({
      today: TODAY,
      stage: "i140-approved",
      i140Approved: { on: layoff.i140Approved },
      withdrawn: "no",
      i485: "pending",
      i485Filed: { on: layoff.i485Filed },
      status: "h1b",
      reason: "laid-off",
      lastDay: layoff.lastDay,
      newJob: "same-similar",
    });
    const got = run("job_change", layoff);
    if (!got.ok) throw new Error(got.message);
    expect(got.data.findings).toMatchObject(page.findings.map((f) => ({ headline: f.headline, detail: f.detail })));
    expect((got.data.steps as { text: string }[]).map((s) => s.text)).toEqual(page.steps.map((s) => s.text));
    expect((got.data.dates as DatedDay[]).map((d) => d.date)).toEqual(page.dates.map((d) => d.on));
  });
});

describe("the date calculations behind /v1/dates and calculate_date", () => {
  it.each(DATE_CALCULATION_NAMES)("%s gives its rule's day, holds its edge and refuses what it can't use", (name) => {
    const c = CASES[name];
    const a = answer(name, c.normal);
    expect(a.dates.map((d) => d.date)).toContain(c.expected());
    expect(a.notice).toContain("isn't legal advice");
    c.edge[1](answer(name, c.edge[0]));
    const no = run(name, c.refused[0]);
    expect(no.ok ? "" : no.message).toContain(c.refused[1]);
  });

  it("refuses trips and filing days the count can't answer", () => {
    const base = { filingOn: "2027-03-10", basis: "five_years" };
    const said = (values: Record<string, string>) => {
      const r = run("citizenship_trips", { ...base, ...values });
      return r.ok ? "" : r.message;
    };
    expect(said({ trips: "2027-03-01:9999-01-01" })).toContain("back from by filingOn");
    expect(said({ filingOn: "1949-12-31" })).toContain("Send filingOn");
    expect(said({ filingOn: "2036-12-29" })).toContain("Send filingOn");
    expect(said({ filingOn: "2036-12-28" })).toBe("");
    const trips = (n: number) => Array.from({ length: n }, (_, i) => {
      const day = new Date(Date.UTC(2022, 3, 1 + i * 3)).toISOString().slice(0, 10);
      return `${day}:${day}`;
    }).join(",");
    expect(said({ trips: trips(100) })).toBe("");
    expect(said({ trips: trips(101) })).toContain("at most 100 trips");
    expect(said({ trips: "x".repeat(5000) })).toContain("at most 100 trips");
  });

  it("names whatever the CSPA age turns on that wasn't sent, and assumes none of it", () => {
    for (const name of Object.keys(child)) {
      const r = run("cspa_age", { ...child, [name]: "" });
      expect(r.ok ? "" : r.message, name).toContain(`Send ${name}`);
    }
    const former = run("cspa_age", { ...child, childFiled: "2025-01-10" });
    expect(former.ok ? "" : former.message).toContain("send chart");
    expect(run("cspa_age", { ...child, childFiled: "2025-01-10", chart: "datesForFiling" }).ok).toBe(true);
    // A pending petition doesn't turn on whether the child has filed.
    expect(run("cspa_age", { ...child, petitionApproved: "pending", childFiled: "" }).ok).toBe(true);
    const early = run("cspa_age", { ...child, petitionApproved: "2015-01-01" });
    expect(early.ok ? "" : early.message).toContain("before the receipt date");
  });

  it("says which bulletin month the CSPA answer used", () => {
    const r = run("cspa_age", child);
    expect(r).toMatchObject({ ok: true, data: { bulletin: { usedMonth: "2016-01", readThrough: "2016-12" } } });
  });

  it("says status only when the OPT had ended before the filing", () => {
    const a = answer("cap_gap", { ...gap, filed: "2027-07-10" });
    expect(a.dates[0]!.label).toBe("Status extended until");
    expect(a.warnings).toContain(CAP_GAP_NOTES.optEnded);
  });

  it("a rural area with no Sunday newspaper gets the calculator's own day for the first ad", () => {
    const asked = { pwdDate: filing.determined, firstRecruitment: filing.firstStep, lastRecruitment: filing.lastStep, noSundayPaper: true };
    expect(answer("perm_filing", { ...filing, noSundayPaper: "yes" }).dates.map((d) => d.date)).toEqual(permDeadlines(asked)!.rows.map((r) => r.date));
    expect(run("perm_filing", { ...filing, noSundayPaper: "maybe" })).toMatchObject({ ok: false, status: 400 });
  });

  it("takes values packed into one string, and refuses a name the calculation doesn't take", () => {
    expect(run("perm_filing", { values: new URLSearchParams(filing).toString() })).toEqual(run("perm_filing", filing));
    const r = run("perm_filing", { values: "determined=2026-03-10&laststep=2026-05-15" });
    expect(r.ok ? "" : r.message).toContain("doesn't take laststep. It takes: determined, firstStep, lastStep, noSundayPaper.");
    expect(run("constructor", {}).ok).toBe(false);
  });
});
