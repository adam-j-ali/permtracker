/**
 * A denied I-140 or I-485, and an I-130's own interview, on a shared timeline (lib FIGURE_DATES). While a switch is off a
 * save that carries its day is refused and nothing is written. While on, a listed timeline's row shows the day as
 * days from its first step, never the date, and an author with a denial isn't counted as still waiting.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";

const flag = vi.hoisted(() => ({ open: false }));
vi.mock("../lib/communityTimeline", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/communityTimeline")>();
  return {
    ...real,
    get DENIED_DATES_OPEN() {
      return flag.open;
    },
    get I130_INTERVIEW_OPEN() {
      return flag.open;
    },
    get CONSULATE_STEPS_OPEN() {
      return flag.open;
    },
    get INTERVIEW_SCHEDULED_OPEN() {
      return flag.open;
    },
    get NOID_OPEN() {
      return flag.open;
    },
  };
});

const args = (n: number, input: Record<string, unknown>) => ({
  editKeyHash: n.toString(16).padStart(64, "0"),
  ipHash: (n + 12288).toString(16).padStart(64, "0"),
  input: { public: true, ...input },
});
const DENIED = { category: "eb2-niw", route: "adjustment", i140FiledOn: "2025-01-10", i140DeniedOn: "2025-09-01" };
type T = ReturnType<typeof createTestContext>;
const approveAll = (t: T) =>
  t.run(async (ctx) => {
    for (const r of await ctx.db.query("communityTimelines").take(20)) await ctx.db.patch(r._id, { status: "approved" });
  });

const originalFetch = global.fetch;
beforeEach(() => {
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  // A save schedules the owner's notice: let it finish under this file's fetch stub (convexSettle.ts).
  await settleScheduled();
  flag.open = false;
  global.fetch = originalFetch;
});

describe("the days with a rule of their own", () => {
  it("show the consulate's steps on the board as days, only for a timeline its author listed", async () => {
    flag.open = true;
    const t = createTestContext();
    for (let n = 1; n < 13; n++) {
      const filed = `2025-01-${n + 9}`;
      const input = { category: "eb3", route: "consular", i140FiledOn: filed, interviewOn: "2026-03-02", consularAdminProcessingOn: "2026-03-02", holdReason: "public-charge", greenCardOn: "2026-05-01", usEntryOn: "2026-06-10", public: n > 1 };
      expect(await t.mutation(internal.communityTimelines.save, args(n, input))).toMatchObject({ ok: true });
    }
    await approveAll(t);
    const page = await t.query(api.communityTimelines.board, {});
    const entries = page.rows.map((r) => r.stops.find((s) => s.id === "usEntryOn")?.fromStart);
    expect(entries).toHaveLength(11);
    // January 10 is the private one's: 516 days before June 10, 2026.
    expect(entries).not.toContain(516);
    expect(entries).toContain(515);
    expect(JSON.stringify(page)).not.toMatch(/public-charge|2026-0[356]-\d\d/);
    flag.open = false;
    expect(JSON.stringify((await t.query(api.communityTimelines.board, {})).rows)).not.toContain("usEntryOn");
  });

  it("are refused while their switches are off, and nothing is written", async () => {
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, args(1, DENIED))).ok).toBe(false);
    const family = { category: "f2a", route: "adjustment", i130FiledOn: "2025-01-10", i130InterviewOn: "2025-09-01" };
    expect((await t.mutation(internal.communityTimelines.save, args(2, family))).ok).toBe(false);
    expect(await t.run((ctx) => ctx.db.query("communityTimelines").take(5))).toHaveLength(0);
  });

  it("list a denied timeline like any other, its denial as days, and keep it out of who's waiting", async () => {
    flag.open = true;
    const t = createTestContext();
    expect(await t.mutation(internal.communityTimelines.save, args(1, DENIED))).toMatchObject({ ok: true });
    for (let n = 2; n < 13; n++) {
      await t.mutation(internal.communityTimelines.save, args(n, { category: "eb2-niw", route: "adjustment", i140FiledOn: `2025-02-${n + 10}` }));
    }
    await approveAll(t);
    const rows = await t.query(internal.communityTimelines.exportForMerge, {});
    const denied = rows.filter((r) => r.i140DeniedOn !== undefined);
    expect(denied).toMatchObject([{ public: true, i140DeniedOn: "2025-09-01" }]);
    const page = await t.query(api.communityTimelines.board, {});
    expect(page).toMatchObject({ total: 12, shared: 12 });
    expect(page.rows).toHaveLength(12);
    expect(page.rows.flatMap((r) => r.stops.filter((s) => s.id === "i140DeniedOn").map((s) => s.fromStart))).toEqual([234]);
    expect(page.waiting.byStage.reduce((a, s) => a + s.count, 0)).toBe(11);
    expect(JSON.stringify(page)).not.toContain("2025-09-01");
  });

  it("send the day an interview was scheduled to the figures alone, and to the lists as days", async () => {
    const told = { category: "eb2", route: "adjustment", i485FiledOn: "2025-01-10", fieldOffice: "HAR", interviewScheduledOn: "2025-08-01", interviewOn: "2025-09-03" };
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, args(1, told))).ok).toBe(false);
    flag.open = true;
    for (let n = 1; n < 13; n++) expect(await t.mutation(internal.communityTimelines.save, args(n, n === 1 ? told : { ...told, interviewScheduledOn: null }))).toMatchObject({ ok: true });
    await approveAll(t);
    expect((await t.query(internal.communityTimelines.exportForMerge, {})).filter((r) => r.interviewScheduledOn)).toMatchObject([{ interviewScheduledOn: "2025-08-01" }]);
    const lists = [await t.query(api.communityTimelines.board, {}), await t.query(api.communityTimelines.office, { office: "HAR" })];
    expect(lists.map((l) => JSON.stringify(l).split("interviewScheduledOn").length - 1)).toEqual([1, 1]);
    expect(JSON.stringify(lists)).not.toMatch(/2025-0[89]-\d\d/);
    flag.open = false;
    expect(JSON.stringify([await t.query(internal.communityTimelines.exportForMerge, {}), (await t.query(api.communityTimelines.board, {})).rows])).not.toContain("interviewScheduledOn");
  });

  it("tell the figures which notice came, and how it ended only for one of intent to deny", async () => {
    const said = { category: "eb2", i140FiledOn: "2025-01-10", rfeForm: "i140", rfeNotice: "noid", rfeOutcome: "denied", moreRfes: [{ form: "i485", notice: "rfe", outcome: "approved" }, { form: "i485", outcome: "approved" }] };
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, args(1, said))).ok).toBe(false);
    flag.open = true;
    expect(await t.mutation(internal.communityTimelines.save, args(1, said))).toMatchObject({ ok: true });
    await approveAll(t);
    const sent = async () => (await t.query(internal.communityTimelines.exportForMerge, {}))[0]!;
    expect(await sent()).toMatchObject({ rfeNotice: "noid", rfeOutcome: "denied", moreRfes: [{ form: "i485", notice: "rfe" }, { form: "i485" }] });
    expect(JSON.stringify(await sent())).not.toContain("approved");
    const mine = async () => JSON.stringify(await t.query(internal.communityTimelines.mine, { editKeyHash: args(1, said).editKeyHash }));
    expect(await mine()).toContain('"rfeNotice":"noid"');
    flag.open = false;
    expect(`${JSON.stringify(await sent())}${await mine()}`).not.toMatch(/notice|noid/i);
  });

  it("send the consulate's steps to the figures and never a date of them to the board, and clear them on an edit", async () => {
    const steps = { consularAdminProcessingOn: "2026-03-03", holdReason: "documents", consularDocumentsSentOn: "2026-03-20", passportReturnedOn: "2026-05-06", usEntryOn: "2026-06-10" };
    const abroad = { category: "eb3", route: "consular", interviewOn: "2026-03-02", greenCardOn: "2026-05-01", nvcWelcomeLetterOn: "2025-08-02", nvcFeesPaidOn: "2025-08-09" };
    const t = createTestContext();
    expect((await t.mutation(internal.communityTimelines.save, args(1, { ...abroad, ...steps }))).ok).toBe(false);
    flag.open = true;
    expect(await t.mutation(internal.communityTimelines.save, args(1, { ...abroad, ...steps }))).toMatchObject({ ok: true });
    await approveAll(t);
    expect(await t.query(internal.communityTimelines.exportForMerge, {})).toMatchObject([{ ...steps, nvcWelcomeLetterOn: "2025-08-02", nvcFeesPaidOn: "2025-08-09" }]);
    const page = JSON.stringify(await t.query(api.communityTimelines.board, {}));
    for (const day of ["2026-03-03", "2026-03-20", "2026-05-06", "2026-06-10"]) expect(page).not.toContain(day);
    flag.open = false;
    expect((await t.query(internal.communityTimelines.exportForMerge, {}))[0]).not.toHaveProperty("usEntryOn");
    flag.open = true;
    await t.mutation(internal.communityTimelines.save, args(1, abroad));
    const row = await t.run((ctx) => ctx.db.query("communityTimelines").first());
    expect(row?.holdReason).toBeUndefined();
    expect(row?.usEntryOn).toBeUndefined();
  });
});
