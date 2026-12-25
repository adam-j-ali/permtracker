/**
 * The case page's window is the edit page's: before the first step, the wage determination's own days (the time to
 * begin); after it, the first step to the day recruitment has to be complete by. It once showed the determination's
 * days under the name "Recruitment window", so the two pages gave one case two windows.
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { buildDeadlineInput, calculateFilingWindowFromCase, calculateRecruitmentWindowFromCase, extractActiveDeadlines, getReadyToFileDate, getWaitingPeriod } from "@/lib/perm";
import { fmtISODate, fmtISOShort } from "../case-detail-utils";
import type { CaseDetailData } from "../case-detail-types";
import { RecruitmentTab } from "../RecruitmentTab";

vi.mock("convex/react", () => ({ useQuery: () => [], useMutation: () => vi.fn(), useAction: () => vi.fn() }));
vi.mock("../recruitment/ApplicantLog", () => ({ ApplicantLog: () => null }));
vi.mock("../recruitment/RecruitmentProof", () => ({ RecruitmentProof: () => null }));
vi.mock("../recruitment/RecruitmentReportCard", () => ({ RecruitmentReportCard: () => null }));
vi.mock("../recruitment/ShareWithClient", () => ({ ShareWithClient: () => null }));

const PWD = { _id: "c1", pwdDeterminationDate: "2026-03-02", pwdExpirationDate: "2027-02-26" };
const BEGUN = { ...PWD, jobOrderStartDate: "2026-05-04" };
const DONE = {
  ...BEGUN,
  jobOrderEndDate: "2026-06-05",
  sundayAdFirstDate: "2026-05-10",
  sundayAdSecondDate: "2026-05-17",
  noticeOfFilingStartDate: "2026-05-04",
  noticeOfFilingEndDate: "2026-05-19",
  isProfessionalOccupation: false,
};
const show = (c: object) => render(<RecruitmentTab caseData={c as unknown as CaseDetailData} />);

describe("the recruitment window on the case page", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-06-15T16:00:00Z"));
  });
  afterEach(() => vi.useRealTimers());

  it("before the first step, shows the days recruitment has to begin inside", () => {
    show(PWD);
    expect(screen.getByText("Time to begin recruitment")).toBeInTheDocument();
    expect(screen.queryByText("Recruitment window")).toBeNull();
    expect(document.body.textContent).toContain(fmtISODate("2027-02-26"));
  });

  it("after it, runs from the first step to the day the edit page counts", () => {
    show(BEGUN);
    const closes = calculateRecruitmentWindowFromCase(BEGUN)!.closes;
    expect(screen.getByText("Recruitment window")).toBeInTheDocument();
    expect(document.body.textContent).toContain(fmtISOShort(closes));
    expect(document.body.textContent).toContain(fmtISOShort("2026-05-04"));
    expect(document.body.textContent).not.toContain(fmtISODate("2027-02-26"));
  });

  it("names each weekday holiday inside the notice's posting, and the weekends alone when there's none", () => {
    show({ ...DONE, noticeOfFilingStartDate: "2026-11-23", noticeOfFilingEndDate: "2026-12-08" });
    expect(document.body.textContent).toContain("Weekends don't count, and neither does Thanksgiving (Nov 26).");
    cleanup();
    show(DONE);
    expect(document.body.textContent).toContain("Weekends don't count.");
    expect(document.body.textContent).not.toContain("and neither");
  });

  it("greys the weekends and holidays on the notice's calendar, each with its reason, and no other day", () => {
    show({ ...DONE, noticeOfFilingStartDate: "2026-11-23", noticeOfFilingEndDate: "2026-12-08" });
    const november = document.querySelector(".nof-calendar")!;
    const square = (day: number) => [...november.querySelectorAll(".nof-day:not(.empty)")][day - 1]!;
    for (const [day, why] of [[26, "Thanksgiving (Holiday)"], [28, "Saturday"], [29, "Sunday"]] as const) {
      expect(square(day)).toHaveClass("weekend");
      expect(square(day)).toHaveAttribute("data-tooltip", why);
      expect(square(day)).toHaveTextContent(why);
    }
    expect(square(27)).toHaveClass("posted");
    expect(square(20)).toHaveClass("outside");
    expect(square(20)).not.toHaveClass("weekend");
  });

  it("says complete once every step is done, even past the window's end", () => {
    vi.setSystemTime(new Date("2026-12-15T17:00:00Z"));
    show(DONE);
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(screen.queryByText("Expired")).toBeNull();
  });

  it("ticks nothing before its last day is over, and counts the notice's own business days", () => {
    // Entered ahead: the ads are out, the notice is up through May 19 and the job order runs to June 5.
    vi.setSystemTime(new Date("2026-05-19T16:00:00Z"));
    const { unmount } = show(DONE);
    expect(screen.getAllByText("Done")).toHaveLength(1);
    expect(document.body.textContent).toContain("12 business days, May 4 to May 19, 2026");
    expect(screen.queryByText("Complete")).toBeNull();
    expect(document.body.textContent).toContain("(Projected)");
    unmount();
    vi.setSystemTime(new Date("2026-05-20T16:00:00Z"));
    show(DONE);
    expect(screen.getAllByText("Done")).toHaveLength(2);
  });

  it("waits for a professional job's last additional step, and leaves the filing window's days alone", () => {
    const c = {
      ...DONE,
      isProfessionalOccupation: true,
      additionalRecruitmentMethods: [
        { method: "job_fair", date: "2026-05-12" },
        { method: "radio_ad", date: "2026-05-13" },
        { method: "employer_website", startDate: "2026-05-04", endDate: "2026-07-20" },
      ],
    };
    // The job order's end, June 5, opens the window on July 5; the website posting is still up.
    expect(calculateFilingWindowFromCase(c as never)!.opens).toBe("2026-07-05");
    expect(getReadyToFileDate(c)).toBe("2026-07-21");
    expect(getWaitingPeriod(c as never, "2026-07-10")).toEqual({ opensOn: "2026-07-21", daysLeft: 11 });
    const ready = extractActiveDeadlines(buildDeadlineInput(c as never), "2026-07-10").find((d) => d.type === "filing_window_opens");
    expect(ready?.date).toBe("2026-07-21");

    vi.setSystemTime(new Date("2026-07-10T16:00:00Z"));
    const { unmount } = show(c);
    expect(screen.queryByText("Complete")).toBeNull();
    expect(document.body.textContent).toContain(fmtISODate("2026-07-21"));
    unmount();
    vi.setSystemTime(new Date("2026-07-21T16:00:00Z"));
    show(c);
    expect(screen.getByText("Complete")).toBeInTheDocument();
    expect(document.body.textContent).toContain(`Last step ended ${fmtISODate("2026-07-20")}`);
  });
});
