import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestContext } from "../../test-utils/convex";
import { POSTED_JSON, SUMMARY_BODIES } from "../../test-utils/step-figure-docs";
import { internal } from "../_generated/api";
import { OWN_CASE_ROLE } from "../lib/audience";
import { shortDate } from "../lib/months";
import { roadStepLines } from "../../src/lib/caseRoadView";
import { buildStepFigures } from "../../src/lib/caseStepFigures";
import { parseSummary, type PlaceSummary, type ReportedSummary } from "../../src/lib/reportedSummary";
import { parseUscisPosted } from "../../src/lib/uscisPosted";

/**
 * The Monday email's decision line, end to end: a waiting account's road on a pending I-485 says when it's likely
 * decided, in the sentence the case page shows, from the figures the app reads for that case (its basis and its field
 * office). The database is stubbed with the documents the site reads; the case's dates never reach the email's
 * arguments beyond that one line.
 */

vi.mock("resend", () => ({
  Resend: class {
    emails = { send: async () => ({ data: { id: "sent" }, error: null, headers: null }) };
  },
}));

const mirror = vi.hoisted(() => ({ broken: false, read: [] as string[] }));
const MONDAY = Date.parse("2026-12-14T15:00:00Z");
const TODAY = "2026-12-14";

vi.mock("../lib/publicMirror", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/publicMirror")>();
  return {
    ...real,
    one: async (sql: string, args: unknown[] = []) => {
      if (mirror.broken) throw new Error("database unreachable");
      if (sql.includes("perm_docs") && args.includes("uscis_posted_times")) return { json: POSTED_JSON };
      if (sql.includes("reported_summary")) {
        const key = String(args[0]);
        mirror.read.push(key);
        return SUMMARY_BODIES[key] ? { body: SUMMARY_BODIES[key] } : null;
      }
      return null;
    },
    rows: async () => {
      if (mirror.broken) throw new Error("database unreachable");
      return [];
    },
  };
});

const ENV = { AUTH_RESEND_KEY: "re_test", UNSUBSCRIBE_SECRET: "test-secret", EMAIL_DAILY_LIMIT: "1600" } as const;
const before = Object.fromEntries(Object.keys(ENV).map((k) => [k, process.env[k]]));
beforeAll(() => {
  Object.assign(process.env, ENV);
});
afterAll(() => {
  for (const [k, v] of Object.entries(before)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
});
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(MONDAY);
  mirror.broken = false;
  mirror.read = [];
});
afterEach(() => {
  vi.useRealTimers();
});

type Ctx = ReturnType<typeof createTestContext>;

/** A family I-485 filed in July at the Philadelphia field office, still pending. */
const FAMILY_I485 = {
  caseBasis: "family",
  caseStatus: "i485",
  greenCardPath: "adjustment",
  i485FilingDate: "2026-07-15",
  i485FieldOffice: "PHI",
} as const;

/** A verified account waiting on its own case, the weekly summary on, one live case of its own with `fields`. */
async function waiting(t: Ctx, fields: Record<string, unknown>): Promise<void> {
  await t.run(async (ctx) => {
    const email = "waiting@example.com";
    const id = await ctx.db.insert("users", { name: "Priya", email });
    await ctx.db.insert("authAccounts", { userId: id, provider: "password", providerAccountId: email, emailVerified: email });
    const now = Date.now();
    await ctx.db.insert("userProfiles", {
      userId: id, userType: "individual", fullName: "Priya", jobTitle: OWN_CASE_ROLE,
      emailNotificationsEnabled: true, smsNotificationsEnabled: false, pushNotificationsEnabled: false,
      urgentDeadlineDays: 7, reminderDaysBefore: [1, 3, 7, 14, 30], emailDeadlineReminders: true,
      emailStatusUpdates: false, emailRfeAlerts: true, emailWeeklyDigest: true, quietHoursEnabled: false,
      timezone: "America/New_York", calendarSyncEnabled: false, calendarSyncPwd: false, calendarSyncEta9089: false,
      calendarSyncI140: false, calendarSyncRfe: false, calendarSyncRfi: false, calendarSyncRecruitment: false,
      calendarSyncFilingWindow: false, googleCalendarConnected: false, gmailConnected: false, casesSortBy: "updatedAt",
      casesSortOrder: "desc", casesPerPage: 12, dismissedDeadlines: [], darkModeEnabled: false,
      autoDeadlineEnforcementEnabled: false, createdAt: now, updatedAt: now,
    } as never);
    await ctx.db.insert("cases", {
      userId: id, employerName: "", positionTitle: "", progressStatus: "filed", ownRoad: true, rfiEntries: [], rfeEntries: [],
      notes: [], isProfessionalOccupation: false, isFavorite: false, priorityLevel: "normal", tags: [], calendarSyncEnabled: false,
      documents: [], recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], createdAt: now, updatedAt: now,
      ...fields,
    } as never);
  });
}

/** The roads in the Monday emails the run scheduled. */
const scheduledRoads = (t: Ctx) =>
  t.run(async (ctx) =>
    (await ctx.db.system.query("_scheduled_functions").collect())
      .filter((job) => job.name.includes("sendWeeklyDigestEmail"))
      .map((job) => (job.args[0] as { digestContent: { roads?: Record<string, unknown>[] } }).digestContent.roads ?? []),
  );

describe("the Monday email's decision line", () => {
  it("dates a family I-485 from its office's family reports, in the case page's own sentence", async () => {
    const t = createTestContext();
    await waiting(t, FAMILY_I485);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [roads] = await scheduledRoads(t);
    expect(roads).toHaveLength(1);
    const road = roads![0]!;
    // No family category, so the visa step can't be read: it stays under way beside the I-485.
    expect(road.step).toBe("Now: Visa availability and I-485");
    // The case page's road, from the figures /api/step-estimates builds for ?office=PHI&basis=family.
    const figures = buildStepFigures({
      posted: parseUscisPosted(POSTED_JSON),
      sample: null,
      summary: parseSummary<ReportedSummary>(SUMMARY_BODIES.family),
      today: TODAY,
      office: { code: "PHI", name: "Philadelphia", summary: parseSummary<PlaceSummary>(SUMMARY_BODIES["office-family:PHI"]) },
    });
    const onScreen = roadStepLines(figures, FAMILY_I485, (d) => shortDate(d) ?? d, TODAY).i485;
    expect(onScreen).toBe("A decision is likely any day now, and by Apr 1, 2027, based on 9 people's reported cases at Philadelphia.");
    expect(road.notes).toEqual([onScreen]);
    // Family figures only: never the employment ones, the office's or everyone's.
    expect(mirror.read).toContain("office-family:PHI");
    expect(mirror.read).toContain("family");
    expect(mirror.read).not.toContain("office:PHI");
    expect(mirror.read).not.toContain("all");
    expect(road).not.toHaveProperty("decision");
    expect(road).not.toHaveProperty("caseNumber");
  });

  it("still sends the email, without the line, when the documents can't be read", async () => {
    mirror.broken = true;
    const t = createTestContext();
    await waiting(t, FAMILY_I485);
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [roads] = await scheduledRoads(t);
    expect(roads).toHaveLength(1);
    expect(roads![0]!.step).toBe("Now: Visa availability and I-485");
    expect(roads![0]).not.toHaveProperty("notes");
    expect(roads![0]).not.toHaveProperty("decision");
  });

  it("says how the estimate moved since the last email that gave one, once its switch is on", async () => {
    const t = createTestContext();
    await waiting(t, FAMILY_I485);
    const kept = () => t.run((ctx) => ctx.db.query("emailedEstimates").collect());
    const notes = async () => (await scheduledRoads(t)).slice(-1)[0]![0]!.notes as string[];

    // Off: nothing kept, nothing said.
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect(await kept()).toEqual([]);

    vi.stubEnv("ESTIMATE_MOVED_OPEN", "on");
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [first] = await kept();
    expect(first).toMatchObject({ step: "i485", to: "2027-04-01", on: TODAY });
    expect(await notes()).toHaveLength(1);

    // The same range again says nothing more.
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect(await notes()).toHaveLength(1);

    await t.run((ctx) => ctx.db.patch(first!._id, { to: "2027-02-20", on: "2026-12-07" }));
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    expect((await notes())[1]).toMatch(/^This estimate moved later\. Now: .* to Apr 1, 2027\. In our Monday, December 7 email: .* to Feb 20, 2027\.$/);
    expect((await kept())[0]).toMatchObject({ to: "2027-04-01", on: TODAY });
    vi.unstubAllEnvs();
  });

  it("says nothing for a decided step", async () => {
    const t = createTestContext();
    await waiting(t, { ...FAMILY_I485, i485ApprovalDate: "2026-12-10" });
    await t.action(internal.scheduledJobs.sendWeeklyDigest, {});
    const [roads] = await scheduledRoads(t);
    expect(roads).toHaveLength(1);
    expect(roads![0]).not.toHaveProperty("notes");
    expect(mirror.read).toEqual([]);
  });
});
