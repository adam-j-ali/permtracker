import { describe, expect, it } from "vitest";

import { calculatePWDExpiration, rfeResponseDeadline } from "@convex/lib/perm";

import { calculateDates, DATE_CALCULATION_NAMES } from "../dateCalculations";

const TODAY = "2026-12-28";
const ask = (values: Record<string, string>) => (name: string) => values[name] ?? "";
const run = (calculation: string, values: Record<string, string>) => calculateDates(calculation, ask(values), TODAY);

/** One ask that works for each calculation, so none ships without reaching its rule. */
const WORKING: Record<string, Record<string, string>> = {
  perm_filing: { determined: "2026-03-10", firstStep: "2026-04-01", lastStep: "2026-05-15" },
  pwd_validity: { determined: "2026-03-10" },
  perm_audit: { received: "2026-06-02" },
  uscis_rfe: { noticeDate: "2026-06-02", responseDays: "84", mailed: "yes" },
  cap_gap: { requestedStart: "2027-10-01", filed: "2027-04-15", optEnds: "2027-06-30" },
  i751_window: { cardExpires: "2027-06-30" },
  green_card_renewal: { cardExpires: "2027-06-30" },
  citizenship_early_filing: { residentSince: "2022-03-10", basis: "five_years" },
  work_permit_extension: { cardExpires: "2025-09-30", category: "c9", renewalReceived: "2025-09-10" },
  annual_asylum_fee: { filed: "2025-03-01" },
};

describe("the date calculations behind /v1/dates and calculate_date", () => {
  it("has a working ask for each, and each says its rules aren't legal advice", () => {
    expect(Object.keys(WORKING).sort()).toEqual([...DATE_CALCULATION_NAMES].sort());
    for (const [name, values] of Object.entries(WORKING)) {
      const r = run(name, values);
      expect(r.ok, `${name}: ${r.ok ? "" : r.message}`).toBe(true);
      if (!r.ok) continue;
      expect((r.data.dates as unknown[]).length, name).toBeGreaterThan(0);
      expect(r.data.notice, name).toContain("isn't legal advice");
    }
  });

  it("answers the days the site's own rules give", () => {
    const pwd = run("pwd_validity", WORKING.pwd_validity!);
    expect(pwd.ok && (pwd.data.dates as { date: string }[])[0]!.date).toBe(calculatePWDExpiration("2026-03-10"));
    const rfe = run("uscis_rfe", WORKING.uscis_rfe!);
    expect(rfe.ok && (rfe.data.dates as { date: string }[])[0]!.date).toBe(rfeResponseDeadline({ noticeDate: "2026-06-02", responseDays: 84, mailed: true }).due);
    const ead = run("work_permit_extension", WORKING.work_permit_extension!);
    expect(ead.ok && ead.data.summary).toContain("Extended through");
  });

  it("takes the same values packed into one string", () => {
    const packed = run("perm_filing", { values: "determined=2026-03-10&firstStep=2026-04-01&lastStep=2026-05-15" });
    expect(packed).toEqual(run("perm_filing", WORKING.perm_filing!));
  });

  it("refuses a missing or unreal date rather than guessing one", () => {
    for (const [values, said] of [
      [{}, "Send determined"],
      [{ determined: "2026-02-30" }, "real day"],
      [{ determined: "next month" }, "real day"],
    ] as const) {
      const r = run("pwd_validity", values);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toContain(said);
    }
    expect(run("uscis_rfe", { noticeDate: "2026-06-02", responseDays: "84" }).ok).toBe(false);
    expect(run("constructor", {}).ok).toBe(false);
  });
});
