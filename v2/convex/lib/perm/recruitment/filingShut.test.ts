/** A case that can't be filed never reads as one that can, and says which day passed and what it needs. */
import { describe, expect, it } from "vitest";

import { cantFileLine, filingShut } from "./filingShut";

/** Every step a professional job needs, the first on Aug 18, 2026: 180 days on is Feb 14, 2027. */
const steps = {
  jobOrderStartDate: "2026-08-18",
  jobOrderEndDate: "2026-09-16",
  noticeOfFilingStartDate: "2026-08-18",
  noticeOfFilingEndDate: "2026-09-01",
  sundayAdFirstDate: "2026-08-23",
  sundayAdSecondDate: "2026-08-30",
  isProfessionalOccupation: true,
  additionalRecruitmentMethods: [
    { method: "employer_website", startDate: "2026-08-20", endDate: "2026-09-19" },
    { method: "job_website", startDate: "2026-08-21", endDate: "2026-09-20" },
    { method: "job_fair", date: "2026-08-28" },
  ],
};
const TODAY = "2026-12-27";

describe("recruitment that began after the wage determination expired", () => {
  const late = { ...steps, pwdDeterminationDate: "2026-04-20", pwdExpirationDate: "2026-07-19" };
  const line =
    "The wage determination expired Jul 19, 2026, before recruitment began on Aug 18, 2026, so the ETA 9089 can't be filed on that determination. The case needs a new wage determination, and new recruitment unless the ETA 9089 is filed by Feb 14, 2027.";

  it("can't be filed on any day, the steps finished or not", () => {
    expect(cantFileLine(late, TODAY)).toBe(line);
    expect(cantFileLine({ ...late, sundayAdSecondDate: "" }, TODAY)).toBe(line);
    expect(cantFileLine(late, "2026-08-18")).toBe(line);
  });

  it("needs both once the recruitment is too old for a new determination", () => {
    expect(cantFileLine(late, "2027-02-14")).toContain("unless the ETA 9089 is filed by Feb 14, 2027");
    expect(cantFileLine(late, "2027-02-15")).toMatch(/The case needs a new wage determination and new recruitment\.$/);
  });

  it("has nothing to say once the ETA 9089 is filed", () => {
    expect(filingShut({ ...late, eta9089FilingDate: "2026-12-01" }, TODAY)).toBeNull();
  });
});

describe("recruitment that began while the determination was valid", () => {
  const inside = { ...steps, pwdDeterminationDate: "2026-07-20", pwdExpirationDate: "2026-10-18" };

  it("can still be filed after the determination expires, through the 180th day", () => {
    expect(cantFileLine(inside, TODAY)).toBeNull();
    expect(cantFileLine(inside, "2027-02-14")).toBeNull();
  });

  it("needs new recruitment after the 180th day, and a new determination only when the old one has expired", () => {
    expect(cantFileLine(inside, "2027-02-15")).toBe(
      "The filing window closed Feb 14, 2027, 180 days after the first recruitment step. If the ETA 9089 was filed by then, add the filing day. If not, the case needs a new wage determination and new recruitment.",
    );
    expect(cantFileLine({ ...inside, pwdExpirationDate: "2027-06-30" }, "2027-02-15")).toMatch(/the case needs new recruitment\.$/);
  });

  it("says when the 30 days after the last step run past the 180th day", () => {
    const slow = { ...inside, pwdExpirationDate: "2027-06-30", sundayAdSecondDate: "2027-01-17" };
    expect(cantFileLine(slow, TODAY)).toBe(
      "These dates leave no day to file the ETA 9089. The first would be Feb 16, 2027, and the last is Feb 14, 2027. The case needs new recruitment.",
    );
  });
});

describe("recruitment that began before DOL issued the determination", () => {
  const early = { ...steps, pwdDeterminationDate: "2026-09-10", pwdExpirationDate: "2026-12-09" };

  it("can be filed through the expiry, and not after", () => {
    expect(cantFileLine(early, "2026-12-09")).toBeNull();
    expect(cantFileLine(early, "2026-12-10")).toBe(
      "The wage determination expired Dec 9, 2026. Recruitment began Aug 18, 2026, before DOL issued the determination, so the ETA 9089 had to be filed by the expiration day. If so, add the filing day. If not, the case needs a new wage determination, and new recruitment unless the ETA 9089 is filed by Feb 14, 2027.",
    );
  });

  it("says so ahead of the expiry when the 30 days won't be over by then", () => {
    expect(cantFileLine({ ...early, pwdExpirationDate: "2026-10-10" }, "2026-10-01")).toBe(
      "These dates leave no day to file the ETA 9089. The first would be Oct 16, 2026, and the last is Oct 10, 2026. The case needs a new wage determination, and new recruitment unless the ETA 9089 is filed by Feb 14, 2027.",
    );
  });
});

describe("a determination whose issue day isn't entered", () => {
  const undated = { ...steps, pwdExpirationDate: "2026-10-31" };

  it("asks for the day, which may leave the case free to file", () => {
    expect(cantFileLine(undated, "2026-10-31")).toBeNull();
    expect(cantFileLine(undated, TODAY)).toBe(
      "The wage determination expired Oct 31, 2026, and DOL's issue day isn't entered. Add that day: if recruitment began on or after the issue day, the ETA 9089 can still be filed.",
    );
  });

  it("no longer asks once the steps are too old either way", () => {
    expect(filingShut(undated, "2027-02-15")).toMatchObject({ why: "too-old", on: "2027-02-14" });
  });
});

describe("before any step", () => {
  const waiting = { pwdDeterminationDate: "2026-04-20", pwdExpirationDate: "2026-07-19", noticeOfFilingStartDate: "2026-07-01" };

  it("never says to start recruitment on a determination that has expired; a notice of filing alone doesn't begin it", () => {
    expect(cantFileLine(waiting, "2026-07-19")).toBeNull();
    expect(cantFileLine(waiting, "2026-07-20")).toBe(
      "The PWD expired Jul 19, 2026, and no recruitment step is entered. If the first one began by then, enter its date. If not, the case needs a new wage determination.",
    );
  });

  it("has nothing to say of a case with no determination yet", () => {
    expect(cantFileLine({}, TODAY)).toBeNull();
  });
});
