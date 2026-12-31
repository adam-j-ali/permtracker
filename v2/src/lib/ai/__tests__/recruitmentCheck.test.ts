import { describe, expect, it } from "vitest";

import { checkRecruitment } from "../recruitmentCheck";

/** Expected days are read off a calendar and the regulation, never off the function. */
const TODAY = "2026-12-24";
type Out = {
  error?: string;
  dates: { what: string; date: string; weekday: string; federalHoliday?: string; savedOnCase?: boolean }[];
  problems: string[];
  startBy: { what: string; date: string }[];
  filing?: { firstDay?: string; lastDay?: string; cantFile?: string };
  wageDetermination?: { expires: string; means: string };
};
const check = (sent: object, saved: Record<string, unknown> | null = null) => checkRecruitment(sent, saved, TODAY) as unknown as Out;

describe("recruitment dates checked before anyone saves them", () => {
  it("says a planned ad's weekday, and refuses one that isn't a Sunday", () => {
    expect(check({ sundayAdFirstDate: "2027-03-14" })).toMatchObject({ dates: [{ weekday: "Sunday" }], problems: [] });
    const monday = check({ sundayAdFirstDate: "2027-03-15" });
    expect(monday.dates[0]!.weekday).toBe("Monday");
    expect(monday.problems.join()).toMatch(/must be on a Sunday/);
  });

  it("names a federal holiday, and refuses a day that isn't on the calendar", () => {
    expect(check({ jobOrderStartDate: "2026-12-25" }).dates[0]!.federalHoliday).toMatch(/Christmas/);
    expect(check({ sundayAdFirstDate: "2027-02-30" }).error).toMatch(/isn't a day/);
    expect(check({}).error).toBeDefined();
  });

  it("holds the second ad to a Sunday unless it's a professional job's journal ad", () => {
    const ads = { sundayAdFirstDate: "2027-03-14", sundayAdSecondDate: "2027-03-24" };
    expect(check(ads).problems).toHaveLength(1);
    expect(check({ ...ads, sundayAdSecondInJournal: true }).problems).toHaveLength(1);
    expect(check({ ...ads, sundayAdSecondInJournal: true, isProfessionalOccupation: true }).problems).toEqual([]);
  });

  const DONE = {
    jobOrderStartDate: "2027-01-04",
    jobOrderEndDate: "2027-02-05",
    sundayAdFirstDate: "2027-01-10",
    sundayAdSecondDate: "2027-01-17",
    noticeOfFilingStartDate: "2027-01-04",
    noticeOfFilingEndDate: "2027-01-20",
  };

  it("gives the first and last day to file: 30 days after the last step, 180 after the first", () => {
    expect(check(DONE).filing).toMatchObject({ firstDay: "2027-03-07", lastDay: "2027-07-03" });
    expect(check({ ...DONE, sundayAdSecondDate: "2027-06-20" }).filing).toEqual({ cantFile: expect.stringContaining("The first would be Jul 20, 2027") });
  });

  it("never lets two ad dates alone read as a case that can be filed", () => {
    const { filing } = check({ sundayAdFirstDate: "2026-11-15", sundayAdSecondDate: "2026-11-22" }) as { filing: { cantFileYet?: string } };
    expect(filing.cantFileYet).toContain("the job order and the notice of filing");
    expect(check(DONE).filing).not.toHaveProperty("cantFileYet");
  });

  it("checks a date against the saved case, and the date sent wins over the saved one", () => {
    const out = check({ sundayAdSecondDate: "2027-01-24" }, { ...DONE, employerName: "Acme Corp", i485ReceiptNumber: "IOE0000000011" });
    expect(out.dates.filter((d) => !d.savedOnCase).map((d) => d.date)).toEqual(["2027-01-24"]);
    expect(out.dates).toHaveLength(6);
    expect(JSON.stringify(out)).not.toMatch(/Acme|IOE/);
  });

  it("says whether the wage determination still limits the filing, by when recruitment began", () => {
    const wage = { pwdDeterminationDate: "2026-12-01", pwdExpirationDate: "2027-06-30" };
    expect(check({ ...wage, jobOrderStartDate: "2027-06-28" }).wageDetermination!.means).toMatch(/no longer limits/);
    expect(check({ ...wage, jobOrderStartDate: "2026-11-30" }).wageDetermination!.means).toMatch(/filed on or before/);
    expect(check({ ...wage, jobOrderStartDate: "2027-07-01" }).wageDetermination!.means).toMatch(/no longer covers/);
  });

  it("works out the expiry of a new determination date instead of keeping the saved one", () => {
    const out = check({ pwdDeterminationDate: "2027-05-03" }, { pwdDeterminationDate: "2026-12-01", pwdExpirationDate: "2027-06-30" });
    expect(out.wageDetermination!.expires).toBe("2027-08-01");
  });
});
