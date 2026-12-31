import { describe, expect, it } from "vitest";

import { approvalCard, medianDaysCard, waitCard, yearTrend, type EntityStanding } from "@/components/entities/EntityPageParts";
import { rateReliability } from "@/components/tools/EntityContext";
import { MIN_DECIDED_FOR_MEDIAN } from "@/lib/entityPayload";
import { parseTimesDoc, shownWait, waitLines, type TimesDoc } from "@/lib/entityTimes";

const yr = (fy: number, n: number) => ({ fy, certified: n, denied: 0, withdrawn: 0 });

describe("yearTrend", () => {
  it("compares the last two complete fiscal years, leaving out a partial one", () => {
    expect(yearTrend([yr(2024, 288), yr(2025, 653), yr(2026, 937)], 2026)).toEqual({ text: "Up 127% in FY2025", dir: "up", tone: "info" });
  });

  it("says a drop, and calls a change under 5% level", () => {
    expect(yearTrend([yr(2024, 100), yr(2025, 60)], null)).toEqual({ text: "Down 40% in FY2025", dir: "down", tone: "info" });
    expect(yearTrend([yr(2024, 100), yr(2025, 103)], null)?.dir).toBe("level");
  });

  it("says nothing over a gap year or a base too small for a share", () => {
    expect(yearTrend([yr(2022, 100), yr(2025, 60)], null)).toBeUndefined();
    expect(yearTrend([yr(2024, 12), yr(2025, 60)], null)).toBeUndefined();
    expect(yearTrend([yr(2025, 60)], null)).toBeUndefined();
  });
});

describe("approvalCard", () => {
  it("reads above the field as good and below as bad, naming the field's rate", () => {
    expect(approvalCard(rateReliability(1859, 4, 3.2), 3.2).trend).toEqual({ text: "Above the field's 96.8%", dir: "up", tone: "good" });
    expect(approvalCard(rateReliability(900, 100, 3.2), 3.2).trend).toMatchObject({ dir: "down", tone: "bad" });
  });

  it("draws no chip when the rate is withheld", () => {
    expect(approvalCard(rateReliability(3, 0, 3.2), 3.2).trend).toBeUndefined();
  });

  it("carries the certified and denied counts in its note, where the certified figure used to stand alone", () => {
    const card = approvalCard(rateReliability(1859, 4, 3.2), 3.2, { certified: 1859, denied: 4 });
    expect(card.v).toBe("99.8%");
    expect(card.sub).toBe("1,859 certified, 4 denied");
    // Withheld, the counts still show, and say why there's no rate.
    expect(approvalCard(rateReliability(3, 0, 3.2), 3.2, { certified: 3, denied: 0 }).sub).toBe(
      "3 certified, 0 denied: too few to rate",
    );
    // Without counts the note is as before.
    expect(approvalCard(rateReliability(1859, 4, 3.2), 3.2).sub).toBe("of 1,863 decided");
  });
});

describe("medianDaysCard", () => {
  const standing = (daysDelta: number | null, fieldDays: number | null): EntityStanding => ({
    reliability: rateReliability(500, 5, 3.2),
    inCohort: true,
    daysDelta,
    fieldDays,
    thinMedian: false,
  });

  it("calls a wait within 5% of the field's near it, in a neutral chip", () => {
    expect(medianDaysCard(482, standing(16, 466)).trend).toEqual({ text: "Near the field's 466", dir: "level", tone: "neutral" });
  });

  it("shows no median when nothing was certified or denied, whatever the withdrawals' days", () => {
    const none: EntityStanding = { reliability: rateReliability(0, 0, 3.2), inCohort: false, daysDelta: null, fieldDays: 466, thinMedian: true };
    expect(medianDaysCard(10, none)).toMatchObject({ v: "—", sub: "No decisions yet" });
  });

  it("calls a much longer wait bad and a much shorter one good", () => {
    expect(medianDaysCard(600, standing(134, 466)).trend).toMatchObject({ text: "134 slower than the field's 466", tone: "bad" });
    expect(medianDaysCard(300, standing(-166, 466)).trend).toMatchObject({ text: "166 faster than the field's 466", tone: "good" });
  });
});

describe("the 12-month waits", () => {
  const everyone = { n: 190847, p25: 304, p50: 386, p75: 487 };
  const doc: TimesDoc = {
    asOf: "2026-12-14",
    windowDays: 365,
    floor: 10,
    employers: { from: "2025-12-15", through: "2026-12-14", filesThrough: "2026-09-30", sweepThrough: "2026-12-14", everyone },
    files: { from: "2025-10-01", through: "2026-09-30", everyone: { n: 164892, p25: 361, p50: 443, p75: 496 } },
    pwd: { from: "2025-10-01", through: "2026-09-30", everyone: { n: 170077, p25: 85, p50: 95, p75: 121 } },
  };
  const own = { perm: { n: 1203, p25: 380, p50: 412, p75: 450 }, pwd: { n: 9, p25: null, p50: null, p75: null } };

  it("gives an employer the sweep's window and a firm or a job the files' own, each against everyone's over it", () => {
    expect(waitLines("employer", own, doc).perm).toMatchObject({ through: "2026-12-14", sweep: true, everyone });
    expect(waitLines("attorney", own, doc).perm).toMatchObject({ through: "2026-09-30", sweep: false, everyone: { p50: 443 } });
    expect(waitLines("occupation", own, doc).pwd).toMatchObject({ from: "2025-10-01", through: "2026-09-30" });
    expect(waitLines("employer", null, doc)).toEqual({ perm: null, pwd: null });
    expect(waitLines("employer", { perm: null, pwd: null }, doc)).toEqual({ perm: null, pwd: null });
  });

  it("shows the median, what the slowest quarter took, the count and the window, against everyone's", () => {
    const card = waitCard("perm", waitLines("employer", own, doc).perm!);
    expect(card).toMatchObject({ v: "412", sub: "Half took this or less, and a quarter took over 450. 1,203 decided in the 12 months to Dec 14, 2026" });
    expect(card.trend).toMatchObject({ text: "26 slower than everyone's 386", tone: "bad" });
  });

  it("shows a count under the floor as small, and none as none, with no median and no comparison", () => {
    const thin = waitCard("pwd", waitLines("employer", own, doc).pwd!);
    expect(thin).toMatchObject({ v: "—", sub: "9 issued in the 12 months to Sep 30, 2026, too few to say" });
    expect(thin.trend).toBeUndefined();
    const none = waitCard("perm", { ...waitLines("employer", own, doc).perm!, own: { n: 0, p25: null, p50: null, p75: null } });
    expect(none).toMatchObject({ v: "—", sub: "None decided in the 12 months to Dec 14, 2026" });
  });

  it("never prints a stored median under the floor", () => {
    expect(shownWait({ n: MIN_DECIDED_FOR_MEDIAN - 1, p25: 1, p50: 2, p75: 3 })).toBeNull();
    expect(shownWait({ n: MIN_DECIDED_FOR_MEDIAN, p25: 1, p50: 2, p75: 3 })).toBe(2);
  });

  it("reads the build's document whole, or not at all", () => {
    expect(parseTimesDoc(JSON.stringify(doc))).toMatchObject(doc);
    expect(parseTimesDoc(JSON.stringify({ ...doc, pwd: undefined }))).toBeNull();
    expect(parseTimesDoc("{not json")).toBeNull();
  });
});
