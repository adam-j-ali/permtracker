import { describe, expect, it } from "vitest";

import { decidedTimeline, type DecidedRecord } from "@/lib/decidedTimeline";

const BASE: DecidedRecord = {
  receivedDate: "2025-08-20",
  decisionDate: "2026-06-10",
  status: "Certified",
  jobOrderStart: "2025-05-01",
  jobOrderEnd: "2025-06-02",
  paper1: "The Boston Globe",
  ad1: "2025-05-04",
  paper2: "The Boston Globe",
  ad2: "2025-05-11",
  recrSteps: null,
  pwd: { number: "P-100-25001-000001", filed: "2024-11-01", determined: "2025-03-14", level: "II", wage: 98000, unit: "Year", expires: null },
};

const keys = (r: DecidedRecord) => decidedTimeline(r).steps.map((s) => s.key);

describe("a decided case's own dates", () => {
  it("runs from the wage request to the decision, in date order", () => {
    expect(keys(BASE)).toEqual(["pwd-filed", "pwd-determined", "job-order", "ad1", "ad2", "pwd-expires", "quiet", "filed", "decided"]);
  });

  it("ends the quiet period 30 days after the last step, and counts the filing from there", () => {
    const t = decidedTimeline(BASE);
    // The job order's end, Jun 2, is the last step: the window opens Jul 2.
    expect(t.readyOn).toBe("2025-07-02");
    expect(t.filedAfterReady).toBe(49);
    expect(t.steps.find((s) => s.key === "filed")?.detail).toBe("49 days after the first day it could be");
  });

  it("never counts a mailed application's filing from the day DOL typed it in", () => {
    const t = decidedTimeline({ ...BASE, receivedDate: "2026-04-20", mailed: true });
    expect(t.filedAfterReady).toBeNull();
    expect(t.steps.find((s) => s.key === "filed")?.label).not.toContain("filed");
  });

  it("dates the wage's last day by the central rule when DOL's file prints none", () => {
    // A March determination runs to June 30 of the same year (calculatePWDExpiration).
    expect(decidedTimeline(BASE).steps.find((s) => s.key === "pwd-expires")?.date).toBe("2025-06-30");
    expect(decidedTimeline(BASE).steps.find((s) => s.key === "pwd-expires")?.detail).toBeUndefined();
  });

  it("shows the determination's own last day when DOL's file lists the day before it, as the file does", () => {
    const listed = { ...BASE, pwd: { ...BASE.pwd!, expires: "2025-06-29" } };
    const step = decidedTimeline(listed).steps.find((s) => s.key === "pwd-expires");
    expect(step?.date).toBe("2025-06-30");
    expect(step?.detail).toBeUndefined();
  });

  it("keeps a date in DOL's file that differs by more than that day, and says whose it is", () => {
    const printed = { ...BASE, pwd: { ...BASE.pwd!, expires: "2025-07-15" } };
    const step = decidedTimeline(printed).steps.find((s) => s.key === "pwd-expires");
    expect(step?.date).toBe("2025-07-15");
    expect(step?.detail).toBe("As DOL's wage file lists it");
  });

  it("names the wage and its level, and the additional steps by DOL's own names", () => {
    const t = decidedTimeline({ ...BASE, recrSteps: JSON.stringify({ job_fair: ["2025-05-20", "2025-05-20"], employer_website: ["2025-05-05", "2025-06-20"] }) });
    expect(t.steps.find((s) => s.key === "pwd-determined")?.detail).toMatch(/^Level II, \$98,000/);
    expect(t.steps.find((s) => s.key === "step-job_fair")?.label).toBe("Job fairs");
    expect(t.steps.find((s) => s.key === "step-employer_website")?.until).toBe("2025-06-20");
    // A professional job: the latest-dated additional step (the website, to Jun 20) is excepted
    // (656.17(e)(1)(ii)), so the job order's end, Jun 2, is still the last step.
    expect(t.readyOn).toBe("2025-07-02");
  });

  it("colours the decision by what DOL decided", () => {
    const tone = (status: string) => decidedTimeline({ ...BASE, status }).steps.find((s) => s.key === "decided")?.tone;
    expect(tone("Certified - Expired")).toBe("certified");
    expect(tone("Denied")).toBe("denied");
    expect(tone("Withdrawn")).toBe("withdrawn");
  });

  it("leaves out what the record lacks, without inventing a date", () => {
    const bare: DecidedRecord = { ...BASE, pwd: null, jobOrderStart: null, jobOrderEnd: null, ad1: null, ad2: null, recrSteps: "not json" };
    const t = decidedTimeline(bare);
    expect(t.steps.map((s) => s.key)).toEqual(["filed", "decided"]);
    expect(t.readyOn).toBeNull();
    expect(t.filedAfterReady).toBeNull();
  });

  it("names each ad by what DOL's file says it was", () => {
    const label = (r: DecidedRecord, key: string) => decidedTimeline(r).steps.find((s) => s.key === key)?.label;
    // The file says nothing: the usual two Sunday ads.
    expect(label(BASE, "ad2")).toBe("Second Sunday ad");
    // The second ad in a professional journal, as the rule allows for a professional job.
    const journal = { ...BASE, sundayEdition: "Y", secondAdType: "Professional Journal" };
    expect(label(journal, "ad1")).toBe("First Sunday ad");
    expect(label(journal, "ad2")).toBe("Professional journal ad");
    // A paper with no Sunday edition is never called a Sunday ad.
    const weekday = { ...BASE, sundayEdition: "N", secondAdType: "Newspaper of General Circulation" };
    expect(label(weekday, "ad1")).toBe("First newspaper ad");
    expect(label(weekday, "ad2")).toBe("Second newspaper ad");
    expect(label({ ...weekday, ad2: null }, "ad1")).toBe("Newspaper ad");
  });

  it("one Sunday ad is called that", () => {
    expect(decidedTimeline({ ...BASE, ad2: null }).steps.find((s) => s.key === "ad1")?.label).toBe("Sunday ad");
  });
});
