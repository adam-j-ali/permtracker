import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

/**
 * Every date rule, run from every day of four years (a leap day, four of each clock change, every month end and year
 * end) and in clocks on both sides of UTC. A rule that is a count of calendar days is checked against plain arithmetic
 * on day numbers; one that counts months, years or business days has to give the same answer in every zone.
 *
 * The suite's workers keep New York's clock, so each zone runs in a child process, as perm-time-zones.test.ts does.
 */
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
const PERM = path.join(ROOT, "convex/lib/perm");
const JITI = path.join(ROOT, "node_modules/jiti/lib/jiti-cli.mjs");
const dir = mkdtempSync(path.join(tmpdir(), "perm-days-"));
const probe = path.join(dir, "probe.ts");
const from = (file: string) => JSON.stringify(path.join(PERM, file));
writeFileSync(
  probe,
  `import { createHash } from "node:crypto";
import { calculateI140FilingDeadline } from ${from("calculators/i140.ts")};
import { calculateRFIDueDate } from ${from("calculators/rfi.ts")};
import { calculatePWDExpiration } from ${from("calculators/pwd.ts")};
import { calculateDenialReviewDeadline } from ${from("calculators/denialReview.ts")};
import { calculateJobOrderEnd, calculateNoticeOfFilingEnd } from ${from("calculators/recruitment.ts")};
import { rfeResponseDeadline } from ${from("calculators/rfeDeadline.ts")};
import { calculatePendingExtension } from ${from("calculators/f1Dates.ts")};
import { h2ThreeYearEnd, h2AppealDue, h2bApplicationWindow } from ${from("calculators/h2.ts")};
import { extensionFilingOpens, lcaFilingOpens, sixYearEnd } from ${from("calculators/h1b.ts")};
import { calculateH1bMaxOut } from ${from("calculators/h1bMaxOut.ts")};
import { n400EarliestFiling } from ${from("calculators/naturalization.ts")};
import { i751WindowDays } from ${from("calculators/conditionalResidence.ts")};
import { greenCardRenewalWindow } from ${from("calculators/greenCardRenewal.ts")};
import { k1MarriageDeadline } from ${from("calculators/k1Marriage.ts")};
import { eadRenewalOpens } from ${from("calculators/eadRenewal.ts")};
import { premiumDeadline } from ${from("calculators/premiumClock.ts")};
import { applyCascade } from ${from("cascade.ts")};
import { validateETA9089 } from ${from("validators/eta9089.ts")};
import { calculateFilingWindow, getFilingWindowStatus } from ${from("dates/filingWindow.ts")};
import { auditLetterDue } from ${from("deadlines/auditAnswer.ts")};
import { extractActiveDeadlines } from ${from("deadlines/extractActiveDeadlines.ts")};

const plus = (d: string, n: number) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);

// Each a count of calendar days: [the rule, the day it must give].
const counted: Record<string, [(d: string) => unknown, (d: string) => unknown]> = {
  jobOrder: [calculateJobOrderEnd, (d) => plus(d, 29)],
  i140: [calculateI140FilingDeadline, (d) => plus(d, 179)],
  rfi: [calculateRFIDueDate, (d) => plus(d, 30)],
  audit: [auditLetterDue, (d) => plus(d, 30)],
  denial: [calculateDenialReviewDeadline, (d) => plus(d, 30)],
  ead: [eadRenewalOpens, (d) => plus(d, -180)],
  i751: [i751WindowDays, (d) => ({ opens: plus(d, -90), lastDay: plus(d, -1), expires: d })],
  k1: [(d) => k1MarriageDeadline({ entered: d, today: plus(d, 30) }), (d) => ({ marryBy: plus(d, 89), daysLeft: 59, stage: "open" })],
  pendingExtension: [(d) => calculatePendingExtension({ i94Ends: d, extensionFiled: plus(d, -3) }).lastDay, (d) => plus(d, 239)],
  certification: [
    (d) => applyCascade({ eta9089_certification_date: d } as never, { field: "eta9089_certification_date", value: d }),
    (d) => ({ eta9089_certification_date: d, eta9089_expiration_date: plus(d, 179) }),
  ],
  // The day the cascade writes is the day the check expects, so a right date is never warned about.
  expirationCheck: [
    (d) => validateETA9089({ eta9089_filing_date: plus(d, -400), eta9089_certification_date: d, eta9089_expiration_date: plus(d, 179) } as never).warnings.map((w) => w.message),
    () => [],
  ],
  window: [
    (d) => { const w = calculateFilingWindow({ firstRecruitmentDate: d, lastRecruitmentDate: plus(d, 45) } as never); return [w?.opens, w?.closes]; },
    (d) => [plus(d, 75), plus(d, 180)],
  ],
  daysUntil: [
    (d) => extractActiveDeadlines({ caseStatus: "eta9089", progressStatus: "working", eta9089CertificationDate: d, eta9089ExpirationDate: plus(d, 179) } as never, plus(d, -10)).map((x) => [x.date, x.daysUntil]),
    (d) => [[plus(d, 179), 189]],
  ],
};

// Months, years and business days: the same everywhere.
const same: Record<string, (d: string) => unknown> = {
  pwd: calculatePWDExpiration,
  notice: calculateNoticeOfFilingEnd,
  rfe: (d) => rfeResponseDeadline({ noticeDate: d, responseDays: 84, mailed: true }),
  h2: (d) => [h2ThreeYearEnd(d), h2AppealDue(d), h2bApplicationWindow(d)],
  h1b: (d) => [lcaFilingOpens(d), extensionFilingOpens(d), sixYearEnd({ firstStatusDay: d, recapturedDays: 7 })],
  sixYears: (d) => calculateH1bMaxOut({ h1bStart: d, daysOutside: 10, permFiled: plus(d, 1500) }, plus(d, 1600)),
  n400: (d) => n400EarliestFiling({ residentSince: d, path: "five" }),
  renewal: (d) => greenCardRenewalWindow({ cardExpires: d, today: plus(d, -100) }),
  premium: (d) => premiumDeadline(d, 45),
};

const wrong: string[] = [];
const hash = createHash("sha256");
let days = 0;
for (let d = "2024-01-01"; d < "2028-03-15"; d = plus(d, 1)) {
  days++;
  for (const [name, [rule, want]] of Object.entries(counted)) {
    const got = JSON.stringify(rule(d)), right = JSON.stringify(want(d));
    if (got !== right && wrong.length < 10) wrong.push(name + " from " + d + ": " + got + ", not " + right);
  }
  for (const [name, rule] of Object.entries(same)) hash.update(name + d + JSON.stringify(rule(d)));
}

// Half past one in the morning Eastern on the day after the window closed: still the evening before in Los Angeles.
const at = Date.parse("2026-11-05T06:30:00Z");
const Real = Date;
globalThis.Date = class extends Real { constructor(...a: unknown[]) { if (a.length) super(...(a as [number])); else super(at); } static now() { return at; } } as DateConstructor;
const closing = (first: string) => getFilingWindowStatus({ firstRecruitmentDate: first, lastRecruitmentDate: plus(first, 40) } as never);
const after = closing(plus("2026-11-04", -180)), onDay = closing(plus("2026-11-05", -180));
console.log(JSON.stringify({ days, wrong, hash: hash.digest("hex"), after: after.status, onDay: [onDay.status, onDay.daysRemaining] }));
`,
);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Run {
  days: number;
  wrong: string[];
  hash: string;
  after: string;
  onDay: [string, number];
}
const ZONES = ["UTC", "America/New_York", "America/Los_Angeles", "Asia/Kolkata", "Pacific/Auckland"] as const;
const runs = new Map<string, Run>();

beforeAll(async () => {
  const run = promisify(execFile);
  await Promise.all(
    ZONES.map(async (tz) => {
      const { stdout } = await run(process.execPath, [JITI, probe], { env: { ...process.env, TZ: tz }, encoding: "utf8" });
      runs.set(tz, JSON.parse(stdout.trim().split("\n").at(-1) ?? "{}") as Run);
    }),
  );
}, 120_000);

describe.each(ZONES)("from every day of four years, in %s", (tz) => {
  it("counts calendar days exactly, across leap days, month ends and clock changes", () => {
    const got = runs.get(tz)!;
    expect(got.days).toBe(1535);
    expect(got.wrong).toEqual([]);
  });

  it("gives the same months, years and business days as in UTC", () => {
    expect(runs.get(tz)!.hash).toBe(runs.get("UTC")!.hash);
  });

  it("closes the ETA 9089's window with DOL's day, whatever the reader's clock says", () => {
    expect(runs.get(tz)!.after).toBe("closed");
    expect(runs.get(tz)!.onDay).toEqual(["open", 0]);
  });
});
