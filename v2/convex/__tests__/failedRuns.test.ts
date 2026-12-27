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

  it("can be any job in crons.ts, since each starts through the scheduler", () => {
    const jobs = Object.values(crons.crons);
    expect(jobs.length).toBeGreaterThan(60);
    for (const job of jobs) {
      expect(job.name).toBe("failedRuns:start");
      expect(job.args).toEqual([{ name: expect.stringMatching(/^\w+:\w+$/), args: expect.any(Object) }]);
    }
  });
});
