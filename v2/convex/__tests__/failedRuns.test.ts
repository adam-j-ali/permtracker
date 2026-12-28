import { describe, expect, it } from "vitest";
import { createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import crons from "../crons";

describe("a background run that fails", () => {
  setupSchedulerTests();

  it("is recorded once", async () => {
    const t = createTestContext();
    await t.mutation(internal.failedRuns.start, { name: "failedRuns:look", args: { hours: "refused" } });
    await finishScheduledFunctions(t);
    expect(await t.mutation(internal.failedRuns.look, { hours: 1 })).toBe(1);
    await finishScheduledFunctions(t);
    expect(await t.mutation(internal.failedRuns.look, { hours: 1 })).toBe(0);
    const [row, ...more] = await t.run((ctx) => ctx.db.query("systemErrors").collect());
    expect(more).toEqual([]);
    expect(row).toMatchObject({ source: "cron", operation: expect.stringContaining("failedRuns") });
  });

  it("is looked for page after page from one fixed time", async () => {
    const t = createTestContext();
    await t.run(async (ctx) => {
      for (let i = 0; i < 1001; i++) await ctx.scheduler.runAfter(3_600_000, internal.failedRuns.look, { hours: 0 });
    });
    const from = Date.now() - 3_600_000;
    await t.mutation(internal.failedRuns.look, { hours: 1 });
    const nexts = await t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).flatMap((r) => (r.args[0]?.next ? [r.args[0].next] : [])),
    );
    expect(nexts).toEqual([{ since: from, cursor: expect.any(String) }]);
  });

  it("can be any job in crons.ts, since each starts through the scheduler", () => {
    const jobs = Object.values(crons.crons);
    expect(jobs.length).toBeGreaterThan(60);
    for (const job of jobs) {
      expect(job.name).toBe("failedRuns:start");
      expect(job.args).toEqual([{ name: expect.stringMatching(/^\w+:\w+$/), args: expect.any(Object) }]);
    }
  });
});
