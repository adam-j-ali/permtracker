import { describe, expect, it } from "vitest";

import { api } from "./_generated/api";
import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../test-utils/convex";

describe("deleting a job description template", () => {
  setupSchedulerTests();

  it.each(["remove", "hardDelete"] as const)("%s leaves its name and text out of the change log", async (how) => {
    const t = createTestContext();
    const { ctx: user, userId } = await createAuthenticatedContext(t, "User 1");
    const id = await user.run((ctx) =>
      ctx.db.insert("jobDescriptionTemplates", { userId, name: "Example role", description: "Example duties", usageCount: 2, createdAt: 5, updatedAt: 5 }),
    );
    await user.mutation(api.jobDescriptionTemplates[how], { id });
    await finishScheduledFunctions(t);
    const logged = await t.run(async (ctx) => (await ctx.db.query("auditLogs").collect()).filter((r) => r.tableName === "jobDescriptionTemplates"));
    expect(logged).toHaveLength(1);
    expect(logged[0]).toMatchObject({ userId, action: "delete", documentId: id });
    expect(JSON.stringify(logged)).not.toMatch(/Example/);
  });
});
