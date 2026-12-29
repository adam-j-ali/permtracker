/**
 * A form shared on its own (lib/formTimeline.ts): what a save keeps, what a public row can and can't say,
 * that none is ever among the green card timelines, and that nothing takes or shows one while its switch is off.
 *
 * @module
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({ open: true, office: true, status: true, other: false }));
vi.mock("../lib/formTimelineSwitches", async (importOriginal) => {
  const real = await importOriginal<typeof import("../lib/formTimelineSwitches")>();
  return Object.defineProperties({ ...real }, {
    AFTER_CARD_TIMELINES_OPEN: { enumerable: true, get: () => gate.open },
    AFTER_CARD_OFFICE_OPEN: { enumerable: true, get: () => gate.office },
    STATUS_TIMELINES_OPEN: { enumerable: true, get: () => gate.status },
    OTHER_FORM_TIMELINES_OPEN: { enumerable: true, get: () => gate.other },
  });
});

import { finishScheduledNow, settleScheduled, trackedTestContext as createTestContext } from "../../test-utils/convexSettle";
import { api, internal } from "../_generated/api";
import type { TimelineWire } from "../communityTimelines";
import { formFields, inFormOrder, toFormRow } from "../lib/formTimeline";
import { forItsGroup, isGreenCardTimeline, reviewFlags, timelineTextFields, validateTimeline, type TimelineInput } from "../lib/communityTimeline";

const TODAY = "2026-12-26";
const I751 = { category: "i751", afterFiledOn: "2024-01-10", afterBiometricsOn: "2024-02-01", afterInterviewOn: "2026-03-05", afterApprovedOn: "2026-04-02", afterOffice: "NEW" } as const;
const N400 = { ...I751, category: "n400", afterOathOn: "2026-04-20" } as const;
const TPS = {
  category: "tps", afterFiledOn: "2025-01-10", afterBiometricsOn: "2025-02-10", afterRfeOn: "2025-06-02", afterPermitFiledOn: "2025-01-10",
  afterPermitApprovedOn: "2025-05-01", afterApprovedOn: "2026-02-03", afterRound: "first", afterCountry: "SV",
} as const;
const DACA = { category: "daca", afterFiledOn: "2026-06-01", afterBiometricsOn: "2026-06-20", afterPermitApprovedOn: "2026-08-03", afterApprovedOn: "2026-08-03", afterRound: "renewal" } as const;
const originalFetch = global.fetch;

beforeEach(() => {
  gate.open = gate.office = gate.status = true;
  gate.other = false;
  vi.useFakeTimers({ now: new Date(`${TODAY}T17:00:00Z`), toFake: ["Date"] });
  global.fetch = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
});
afterEach(async () => {
  await settleScheduled();
  vi.useRealTimers();
  global.fetch = originalFetch;
});

const check = (over: TimelineInput, base: TimelineInput = N400) => validateTimeline({ ...base, ...over }, TODAY);
type T = ReturnType<typeof createTestContext>;
const hex = (n: number) => n.toString(16).padStart(64, "0");
const save = (t: T, input: Record<string, unknown>, person = 1, more: Record<string, unknown> = {}) =>
  t.mutation(internal.communityTimelines.save, { editKeyHash: hex(person), ipHash: hex(person + 1000), input: input as TimelineWire, ...more });
const approveAll = (t: T) =>
  t.run(async (ctx) => {
    for (const r of await ctx.db.query("communityTimelines").collect()) await ctx.db.patch(r._id, { status: "approved" });
  });

describe("the rules", () => {
  it("takes each form's own fields, and an oath on an N-400 alone", () => {
    expect(check({})).toEqual({ ok: true, value: { public: false, ...N400 } });
    expect(check({ afterOathOn: "2026-04-20" }, I751)).toEqual({ ok: true, value: { public: false, ...I751 } });
    expect(check({ afterFiledOn: null, afterBiometricsOn: null, afterInterviewOn: null, afterApprovedOn: null, afterOathOn: null })).toMatchObject({ code: "no-dates" });
  });

  it.each([
    [{ afterBiometricsOn: "2024-01-09" }, "afterBiometricsOn"],
    [{ afterInterviewOn: "2024-01-09" }, "afterInterviewOn"],
    [{ afterApprovedOn: "2026-03-04" }, "afterApprovedOn"],
    [{ afterOathOn: "2026-04-01" }, "afterOathOn"],
    [{ afterApprovedOn: null, afterOathOn: null, afterDeniedOn: "2026-03-04" }, "afterDeniedOn"],
    [{ afterDeniedOn: "2026-04-02" }, "afterDeniedOn"],
    [{ afterApprovedOn: null, afterDeniedOn: "2026-04-02" }, "afterDeniedOn"],
  ])("refuses days that can't stand together: %j", (over, field) => {
    expect(check(over)).toMatchObject({ ok: false, code: "form-days", field });
  });

  it("refuses a day to come, a day that isn't one and an office not on the list", () => {
    for (const day of ["2026-12-27", "2026-02-30"]) expect(check({ afterOathOn: day })).toMatchObject({ code: "date" });
    expect(check({ afterOffice: "newark" })).toMatchObject({ code: "choice", field: "afterOffice" });
  });

  it("takes a TPS and a DACA case's own fields, and no other form's", () => {
    for (const own of [TPS, DACA]) expect(check({}, own)).toEqual({ ok: true, value: { public: false, ...own } });
    const extra = { afterOffice: "NEW", afterInterviewOn: "2026-06-25", afterOathOn: "2026-09-01", afterCountry: "SV", afterPermitFiledOn: "2026-06-01" };
    expect(check(extra, DACA)).toEqual({ ok: true, value: { public: false, ...DACA } });
    expect(check({ afterRound: "first", afterCountry: "SV", afterRfeOn: "2024-03-01" }, N400)).toEqual({ ok: true, value: { public: false, ...N400 } });
    expect(check({ afterCountry: "FR" }, TPS)).toMatchObject({ code: "choice", field: "afterCountry" });
    expect(check({ afterRound: "third" }, DACA)).toMatchObject({ code: "choice", field: "afterRound" });
  });

  it.each([
    [{ afterRfeOn: "2025-01-09" }, "afterRfeOn"],
    [{ afterApprovedOn: "2025-06-01" }, "afterApprovedOn"],
    [{ afterPermitFiledOn: "2025-01-09" }, "afterPermitFiledOn"],
    [{ afterPermitFiledOn: "2025-05-02" }, "afterPermitApprovedOn"],
    [{ afterDeniedOn: "2026-02-03" }, "afterDeniedOn"],
  ])("refuses a TPS case's days that can't stand together: %j", (over, field) => {
    expect(check(over, TPS)).toMatchObject({ ok: false, code: "form-days", field });
  });

  it("takes a TPS work permit approved before the TPS is, or filed after it", () => {
    expect(check({ afterPermitFiledOn: "2026-03-01", afterPermitApprovedOn: "2026-05-01" }, TPS).ok).toBe(true);
  });

  it("holds an approval for a look only when it's sooner than that form's cases are", () => {
    const flagged = (base: TimelineInput, afterApprovedOn: string) =>
      reviewFlags({ public: false, ...base, afterBiometricsOn: undefined, afterRfeOn: undefined, afterApprovedOn } as Parameters<typeof reviewFlags>[0]).length > 0;
    expect([flagged(DACA, "2026-06-15"), flagged(DACA, "2026-06-16")]).toEqual([true, false]);
    expect([flagged(TPS, "2025-02-08"), flagged(TPS, "2025-02-09")]).toEqual([true, false]);
  });

  it("keeps none of its fields on a green card timeline, and sends none of a green card's with it", () => {
    const kept = validateTimeline({ ...N400, category: "eb2", i140FiledOn: "2025-01-02" }, TODAY);
    expect(kept.ok && Object.keys(kept.value).filter((k) => k.startsWith("after"))).toEqual([]);
    expect(forItsGroup({ ...I751, afterOathOn: "2026-04-20", country: "india", greenCardOn: "2022-01-02", public: true })).toEqual({ ...I751, public: true });
    expect(Object.keys(forItsGroup({ ...N400, category: "f2a" })).filter((k) => k.startsWith("after"))).toEqual([]);
  });

  it("is no green card timeline", () => {
    expect([I751, N400, TPS, DACA, { category: "asylum" }].map(isGreenCardTimeline)).toEqual([false, false, false, false, false]);
    expect([{ category: "eb2" }, { category: "f2a" }, {}].map(isGreenCardTimeline)).toEqual([true, true, true]);
  });
});

const I539 = { category: "i539", afterFiledOn: "2025-01-10", afterApprovedOn: "2025-09-02", afterStatus: "h4", afterPremium: "no", afterOffice: "NEW" } as const;

describe("every other form", () => {
  it("saves nothing while its switch is off", async () => {
    const t = createTestContext();
    expect(await save(t, { ...I539, public: true })).toMatchObject({ ok: false });
    expect(await t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect()).length)).toBe(0);
    expect(await t.query(api.communityTimelines.afterCard, { form: "i539" })).toEqual({ open: false, rows: [] });
  });

  it("never lists a waiver or an I-730, whatever a save asks, and still counts it", async () => {
    gate.other = true;
    const t = createTestContext();
    const waivers = ["i601", "i601a", "i730"] as const;
    let person = 0;
    for (const category of waivers) for (let n = 0; n < 12; n++) await save(t, { category, afterFiledOn: "2025-01-10", afterApprovedOn: "2025-09-02", public: true }, ++person);
    await approveAll(t);
    expect(await t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect()).some((r) => r.public))).toBe(false);
    for (const form of waivers) {
      expect(await t.query(api.communityTimelines.afterCard, { form })).toEqual({ open: false, rows: [] });
      expect(toFormRow({ category: form, afterFiledOn: "2025-01-10", afterApprovedOn: "2025-09-02" }, TODAY)).toBeNull();
    }
    expect(await t.query(internal.communityTimelines.exportForms, {})).toHaveLength(36);
  });

  it("names a visa class only once five listed timelines name it, and gives no date or premium", async () => {
    gate.other = true;
    const t = createTestContext();
    const told = { officeOnRow: true };
    for (let n = 1; n <= 6; n++) await save(t, { ...I539, public: true }, n, told);
    for (let n = 7; n <= 10; n++) await save(t, { ...I539, afterStatus: "l2", public: true }, n, told);
    await approveAll(t);
    const list = await t.query(api.communityTimelines.afterCard, { form: "i539" });
    expect(list.rows.map((r) => r.visaClass).sort()).toEqual([...Array(6).fill("h4"), ...Array(4).fill(undefined)]);
    expect(JSON.stringify(list)).not.toMatch(/\d{4}-\d{2}|premium|"no"|l2/);
  });
});

describe("a public row", () => {
  it("gives days from filing, and never a date, a month, an office or the filing itself", () => {
    const row = toFormRow(N400, TODAY)!;
    expect(row).toEqual({
      steps: [{ id: "afterBiometricsOn", day: 22 }, { id: "afterInterviewOn", day: 785 }, { id: "afterApprovedOn", day: 813 }, { id: "afterOathOn", day: 831 }],
    });
    expect(JSON.stringify(row)).not.toMatch(/\d{4}-\d{2}|NEW/);
    expect(toFormRow(N400, TODAY, { office: "NEW" })).toEqual({ ...row, office: "NEW" });
  });

  it("gives a TPS case's days in the order they came, and never its country, the permit's filing or an unasked-for first time", () => {
    const row = toFormRow(TPS, TODAY)!;
    expect(row).toEqual({
      steps: [{ id: "afterBiometricsOn", day: 31 }, { id: "afterPermitApprovedOn", day: 111 }, { id: "afterRfeOn", day: 143 }, { id: "afterApprovedOn", day: 389 }],
    });
    expect(JSON.stringify(row)).not.toMatch(/\d{4}-\d{2}|SV|first/);
    // A permit given with the decision comes before it, so the row's newest step is the decision.
    expect(toFormRow(DACA, TODAY)!.steps.map((s) => s.id)).toEqual(["afterBiometricsOn", "afterPermitApprovedOn", "afterApprovedOn"]);
  });

  it("holds a step until it would be past had the filing been its month's last day", () => {
    // Filed November 10, so 20 days before its month's end: biometrics on December 1 shows from December 21.
    const t = { category: "i751", afterFiledOn: "2026-11-10", afterBiometricsOn: "2026-12-01" };
    expect(toFormRow(t, "2026-12-20")).toBeNull();
    expect(toFormRow(t, "2026-12-21")).toEqual({ steps: [{ id: "afterBiometricsOn", day: 21 }] });
    // A newer step stays out with no mark in its place.
    expect(toFormRow({ ...t, afterInterviewOn: "2026-12-20" }, TODAY)!.steps.map((s) => s.id)).toEqual(["afterBiometricsOn"]);
  });

  it("shows nothing for one with no filing day, or filed this month", () => {
    expect(toFormRow({ ...N400, afterFiledOn: undefined }, TODAY)).toBeNull();
    expect(toFormRow({ category: "n400", afterFiledOn: "2026-12-01", afterBiometricsOn: "2026-12-20" }, TODAY)).toBeNull();
  });
});

describe("a list's order", () => {
  it("is by what the rows say: the furthest along first, the quickest of those first", () => {
    const row = (days: Record<string, number>) => ({ steps: Object.entries(days).map(([id, day]) => ({ id: id as "afterFiledOn", day })) });
    const sorted = [
      row({ afterInterviewOn: 700, afterApprovedOn: 720, afterOathOn: 760 }),
      row({ afterBiometricsOn: 30, afterApprovedOn: 400 }),
      row({ afterApprovedOn: 1100 }),
      row({ afterDeniedOn: 200 }),
      row({ afterBiometricsOn: 20 }),
      row({ afterBiometricsOn: 105 }),
    ];
    expect(inFormOrder([...sorted].reverse())).toEqual(sorted);
    expect(inFormOrder([3, 0, 5, 1, 4, 2].map((i) => sorted[i]!))).toEqual(sorted);
  });
});

describe("the save and the reads", () => {
  it("stores its own fields alone, whatever else was sent, and refuses a PERM case", async () => {
    const t = createTestContext();
    const more = { country: "china", route: "adjustment", fieldOffice: "SFV", greenCardOn: "2025-01-02", public: true, accountEvents: [{ on: "2025-02-02", form: "i485", code: "FTA0" }] };
    expect(await save(t, { ...N400, ...more }, 1, { readerConsentAt: Date.now() })).toMatchObject({ ok: true, status: "pending" });
    const row = await t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect())[0]!);
    const system = ["_id", "_creationTime", "editKeyHash", "ipHash", "createdAt", "updatedAt", "status"];
    expect(Object.fromEntries(Object.entries(row).filter(([k]) => !system.includes(k)))).toEqual({ ...N400, public: true });
    expect(await save(t, N400, 2, { caseNumber: "G-100-00000-000000" })).toMatchObject({ ok: false, message: expect.stringMatching(/N-400 has no PERM case/) });
  });

  it("lists from ten people, never naming an office, and leaves out private and unreviewed ones", async () => {
    const t = createTestContext();
    const list = () => t.query(api.communityTimelines.afterCard, { form: "i751" });
    for (let n = 1; n <= 9; n++) await save(t, { ...I751, public: true }, n);
    await save(t, { ...I751, public: false }, 20);
    await save(t, { ...N400, public: true }, 21);
    await approveAll(t);
    await save(t, { ...I751, public: true }, 22);
    expect(await list()).toEqual({ open: false, rows: [] });
    await approveAll(t);
    const open = await list();
    expect(open.rows).toHaveLength(10);
    expect(JSON.stringify(open)).not.toMatch(/\d{4}-\d{2}|[0-9a-f]{64}|NEW/);
    expect(await t.query(api.communityTimelines.afterCard, { form: "n400" })).toEqual({ open: false, rows: [] });
  });

  it("names an office on a row once five people who were told it could have listed it, and never on one saved before", async () => {
    const t = createTestContext();
    const list = () => t.query(api.communityTimelines.afterCard, { form: "i751" });
    const told = { officeOnRow: true };
    // Ten people on the list, all at one office, saved when the form said the list doesn't show it.
    for (let n = 1; n <= 10; n++) await save(t, { ...I751, public: true }, n);
    // Four more, told that it can. None of the rest is a fifth: the same person again, a private one, and an N-400.
    for (let n = 11; n <= 14; n++) await save(t, { ...I751, public: true }, n, told);
    await save(t, { ...I751, public: true }, 15, { ...told, ipHash: hex(1011) });
    await save(t, { ...I751, public: false }, 16, told);
    await save(t, { ...N400, public: true }, 17, told);
    await approveAll(t);
    expect((await list()).rows).toHaveLength(15);
    expect(JSON.stringify(await list())).not.toContain("NEW");
    // One of the ten saves again, told this time: six rows name it, and the other nine never do.
    await save(t, { ...I751, public: true }, 1, told);
    await approveAll(t);
    const offices = (await list()).rows.map((r) => r.office);
    expect([offices.filter((o) => o === "NEW").length, offices.filter((o) => o === undefined).length]).toEqual([6, 9]);
    // A save from a page opened before the sentence takes it off again.
    await save(t, { ...I751, public: true }, 1);
    await approveAll(t);
    expect(JSON.stringify(await list())).not.toContain("NEW");
  });

  it("says a first request or a renewal on a row once five people's listed timelines say the same, and never a country", async () => {
    const t = createTestContext();
    const rounds = async () => (await t.query(api.communityTimelines.afterCard, { form: "tps" })).rows.map((r) => r.round);
    for (let n = 1; n <= 6; n++) await save(t, { ...TPS, afterRound: "renewal", public: true }, n);
    for (let n = 7; n <= 10; n++) await save(t, { ...TPS, public: true }, n);
    // No fifth first-timer: the same person again, a private one, and a DACA case.
    await save(t, { ...TPS, public: true }, 11, { ipHash: hex(1007) });
    await save(t, { ...TPS, public: false }, 12);
    await save(t, { ...DACA, afterRound: "first", public: true }, 13);
    await approveAll(t);
    expect((await rounds()).sort()).toEqual([...Array(6).fill("renewal"), ...Array(5).fill(undefined)]);
    await save(t, { ...TPS, public: true }, 14);
    await approveAll(t);
    expect((await rounds()).filter((r) => r === "first")).toHaveLength(6);
    expect(JSON.stringify(await t.query(api.communityTimelines.afterCard, { form: "tps" }))).not.toMatch(/SV|\d{4}-\d{2}|[0-9a-f]{64}/);
    expect(await t.query(api.communityTimelines.afterCard, { form: "daca" })).toEqual({ open: false, rows: [] });
  });

  it("names none while the office's own switch is off, and none saved then once it's back on", async () => {
    const t = createTestContext();
    const list = async () => JSON.stringify(await t.query(api.communityTimelines.afterCard, { form: "i751" }));
    for (let n = 1; n <= 10; n++) await save(t, { ...I751, public: true }, n, { officeOnRow: true });
    await approveAll(t);
    expect(await list()).toContain("NEW");
    gate.office = false;
    expect(await list()).not.toContain("NEW");
    for (let n = 1; n <= 10; n++) await save(t, { ...I751, public: true }, n, { officeOnRow: true });
    await approveAll(t);
    gate.office = true;
    expect(await list()).toContain('"open":true');
    expect(await list()).not.toContain("NEW");
  });

  it("keeps the form's word about the office only from a save that sends it", { timeout: 45_000 }, async () => {
    const t = createTestContext();
    const post = (more: Record<string, unknown>) =>
      t.fetch("/timeline/save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: "a".repeat(64), ...I751, public: true, ...more }) });
    const kept = () => t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect()).map((r) => r.officeOnRow ?? null));
    expect((await post({ officeOnRow: true })).status).toBe(200);
    expect(await kept()).toEqual([true]);
    await post({ officeOnRow: "yes" });
    expect(await kept()).toEqual([null]);
    await post({ officeOnRow: true, afterOffice: null });
    expect(await kept()).toEqual([null]);
  });

  it("is in no green card list, count or export, nor in the asylum one", async () => {
    const t = createTestContext();
    for (let n = 1; n <= 12; n++) await save(t, { ...(n % 2 ? I751 : N400), public: true }, n);
    await approveAll(t);
    const board = await t.query(api.communityTimelines.board, {});
    expect([board.total, board.shared, board.rows, board.offices]).toEqual([0, 0, [], []]);
    expect(board.recent?.steps.every((s) => s.count === null)).toBe(true);
    expect((await t.query(api.communityTimelines.office, { office: "NEW" })).total).toBe(0);
    expect(await t.query(internal.communityTimelines.exportForMerge, {})).toEqual([]);
    expect(await t.query(internal.communityTimelines.exportDetails, {})).toEqual([]);
    expect(await t.query(internal.communityTimelines.exportAsylum, {})).toEqual([]);
    const own = await t.query(internal.communityTimelines.exportForms, {});
    expect(own).toHaveLength(12);
    // The days alone: no office, and nothing about who.
    expect([...new Set(own.flatMap((r) => Object.keys(r)))].sort()).toEqual(["approvedOn", "biometricsOn", "filedOn", "form", "id", "interviewOn", "oathOn", "updatedAt"]);
  });

  it("sends the totals a TPS and a DACA case's days, first time or renewal and country, and a permit once", async () => {
    const t = createTestContext();
    await save(t, TPS, 1);
    await save(t, DACA, 2);
    await approveAll(t);
    const sent = async () => (await t.query(internal.communityTimelines.exportForms, {})).map(({ id: _id, updatedAt: _at, ...r }) => r);
    const tps = { form: "tps", filedOn: "2025-01-10", biometricsOn: "2025-02-10", rfeOn: "2025-06-02", approvedOn: "2026-02-03", round: "first", country: "SV" };
    expect(await sent()).toEqual([
      { ...tps, permitFiledOn: "2025-01-10", permitApprovedOn: "2025-05-01" },
      { form: "daca", filedOn: "2026-06-01", biometricsOn: "2026-06-20", permitApprovedOn: "2026-08-03", approvedOn: "2026-08-03", round: "renewal" },
    ]);
    // The same permit on that person's green card timeline is already in the totals from there; the rest of the case isn't.
    await save(t, { category: "f2a", greenCardOn: "2026-06-02", papers: [{ kind: "ead-tps-first", filedOn: "2025-01-10", decidedOn: "2025-05-01" }] }, 3, { ipHash: hex(1001) });
    await approveAll(t);
    expect((await sent())[0]).toEqual(tps);
  });

  it("sends the totals one timeline of a form for each connection, the fullest", async () => {
    const t = createTestContext();
    const one = { ipHash: hex(1001) };
    const bare = { category: "n400", afterFiledOn: "2025-05-05" };
    await save(t, bare, 1, one);
    await save(t, N400, 2, one);
    await save(t, { ...I751, category: "i751" }, 4, { ipHash: hex(1002) });
    await approveAll(t);
    const own = await t.query(internal.communityTimelines.exportForms, {});
    expect(own.map((r) => [r.form, r.oathOn])).toEqual([["i751", undefined], ["n400", N400.afterOathOn]]);
    // The same N-400 on that person's green card timeline is already in the totals from there; their I-751 isn't.
    await save(t, { category: "f2a", greenCardOn: "2020-01-02", papers: [{ kind: "n400", filedOn: N400.afterFiledOn, decidedOn: N400.afterOathOn }] }, 5, one);
    await approveAll(t);
    expect((await t.query(internal.communityTimelines.exportForms, {})).map((r) => r.form)).toEqual(["i751"]);
  });

  it("refreshes the form's page when a listed one is changed, hidden or removed, and no page for a private one", async () => {
    vi.stubEnv("REVALIDATE_SECRET", "test-secret");
    const bodies: unknown[] = [];
    global.fetch = (async (_url: unknown, init: { body: string }) => {
      bodies.push(JSON.parse(init.body));
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const t = createTestContext();
    await save(t, { ...I751, public: true }, 1);
    await save(t, { ...N400, public: false }, 2);
    await approveAll(t);
    await finishScheduledNow(t);
    expect(bodies).toEqual([]);
    const said = async (act: () => Promise<unknown>) => {
      bodies.length = 0;
      await act();
      await finishScheduledNow(t);
      return bodies.slice();
    };
    const own = { offices: [], forms: ["i751"] };
    const id = await t.run(async (ctx) => (await ctx.db.query("communityTimelines").collect()).find((r) => r.category === "i751")!._id);
    expect(await said(() => t.mutation(internal.communityTimelines.hide, { id, hidden: true }))).toEqual([own]);
    await t.mutation(internal.communityTimelines.hide, { id, hidden: false });
    await finishScheduledNow(t);
    // Taken off the list by an edit: the page still shows it until it's refreshed.
    expect(await said(() => save(t, { ...I751, public: false }, 1))).toEqual([own]);
    await save(t, { ...I751, public: true }, 1);
    await finishScheduledNow(t);
    expect(await said(() => t.mutation(internal.communityTimelines.remove, { editKeyHash: hex(1) }))).toEqual([own]);
    expect(await said(() => t.mutation(internal.communityTimelines.remove, { editKeyHash: hex(2) }))).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("tells the owner's email its form and how many days it holds, never a day, its office or its country", async () => {
    const t = createTestContext();
    await save(t, N400);
    await save(t, TPS, 2);
    expect((await t.query(internal.communityTimelines.waitingForOwner, {})).map((w) => w.line).sort()).toEqual(["Form N-400, 5 dates", "TPS (Form I-821), 6 dates"]);
  });
});

describe("while its switch is off", () => {
  it("is refused, its fields dropped, and no read answers with one saved before", async () => {
    const t = createTestContext();
    for (let n = 1; n <= 10; n++) await save(t, { ...I751, public: true }, n);
    await approveAll(t);
    gate.open = gate.status = false;
    expect(timelineTextFields().filter((f) => (formFields() as readonly string[]).includes(f))).toEqual([]);
    expect(await save(t, N400, 30)).toMatchObject({ ok: false });
    expect(await t.query(api.communityTimelines.afterCard, { form: "i751" })).toEqual({ open: false, rows: [] });
    expect(await t.query(internal.communityTimelines.exportForms, {})).toEqual([]);
  });

  it("leaves TPS and DACA out on their own, and the other two as they were", async () => {
    const t = createTestContext();
    for (let n = 1; n <= 10; n++) await save(t, { ...TPS, public: true }, n);
    await save(t, N400, 20);
    await approveAll(t);
    gate.status = false;
    const taken = timelineTextFields() as readonly string[];
    for (const f of ["afterRfeOn", "afterPermitFiledOn", "afterPermitApprovedOn", "afterRound", "afterCountry"]) expect(taken).not.toContain(f);
    expect(taken).toContain("afterOathOn");
    for (const own of [TPS, DACA]) expect(await save(t, own, 30)).toMatchObject({ ok: false });
    expect(await t.query(api.communityTimelines.afterCard, { form: "tps" })).toEqual({ open: false, rows: [] });
    expect((await t.query(internal.communityTimelines.exportForms, {})).map((r) => r.form)).toEqual(["n400"]);
  });
});
