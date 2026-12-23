/** perm_flow.md states the date rules in numbers. Each one here is read from its sentence and held to the code's. */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { calculatePWDExpiration } from "./calculators/pwd";
import { STEP_DEADLINE_CONFIGS } from "./calculators/recruitment";
import { AUDIT_ANSWER_DAYS, DENIAL_REVIEW_DAYS, ETA9089_EXPIRATION_DAYS, FILING_WINDOW_CLOSE_DAYS, FILING_WINDOW_WAIT_DAYS, JOB_ORDER_MIN_DAYS, NOTICE_MIN_BUSINESS_DAYS, RFI_DUE_DAYS } from "./constants";

const text = readFileSync(join(process.cwd(), "../perm_flow.md"), "utf8");

/** Every number a sentence gives, wherever the document says it, so two sentences can't disagree either. */
function said(pattern: RegExp): number[][] {
  const found = [...text.matchAll(pattern)].map((m) => m.slice(1).map(Number));
  expect(found.length, String(pattern)).toBeGreaterThan(0);
  return found;
}

describe("perm_flow.md and the code give the same days", () => {
  it.each([
    ["job order", 0, /Job order\b[^\n]*?(\d+) days after first recruitment or (\d+) days before pwded/g],
    ["notice of filing", 1, /Notice of filing\b[^\n]*?(\d+) days after first recruitment or (\d+) days before pwded/gi],
    ["first Sunday ad", 2, /1st Sunday\b[^\n]*?(\d+) days after first recruitment or (\d+) days before pwded/g],
    ["second Sunday ad", 3, /2nd Sunday\b[^\n]*?(\d+) days after first recruitment or (\d+) days before pwded/g],
  ])("the %s's last day", (_name, i, pattern) => {
    const { daysFromRecruitment, daysBeforePwd } = STEP_DEADLINE_CONFIGS[i]!;
    for (const pair of said(pattern)) expect(pair).toEqual([daysFromRecruitment, daysBeforePwd]);
  });

  it.each([
    ["the ETA 9089 window opens", /(\d+) days after last recruitment step/g, FILING_WINDOW_WAIT_DAYS],
    ["the ETA 9089 window closes", /(\d+) days (?:after|passes from) first recruitment step/g, FILING_WINDOW_CLOSE_DAYS],
    ["the notice's posting", /must be (\d+) business days/g, NOTICE_MIN_BUSINESS_DAYS],
    ["the job order's posting", /has to be posted for (\d+) days/g, JOB_ORDER_MIN_DAYS],
    ["the RFI's answer", /due (\d+) days from issue date/g, RFI_DUE_DAYS],
    ["the audit's answer", /due (\d+) calendar days from it/g, AUDIT_ANSWER_DAYS],
    ["the denial's review", /within (\d+) calendar days of that/g, DENIAL_REVIEW_DAYS],
    ["the certification's last day", /last day is the certification \+ (\d+)/g, ETA9089_EXPIRATION_DAYS],
  ])("%s", (_name, pattern, days) => {
    for (const [n] of said(pattern)) expect(n).toBe(days);
  });

  it("the PWD's expiration: 90 days from April 2 to June 30, else the next June 30", () => {
    expect(text).toContain("90 days if determine apr2-jun30, otherwise auto calculated upcoming jun30");
    expect(["2026-04-01", "2026-04-02", "2026-06-30", "2026-07-01"].map(calculatePWDExpiration)).toEqual(["2026-06-30", "2026-07-01", "2026-09-28", "2027-06-30"]);
  });
});
