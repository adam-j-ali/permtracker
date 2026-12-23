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

describe("making and editing a job description template", () => {
  setupSchedulerTests();

  it("logs its id, which fields changed and its use, never a word of it", async () => {
    const t = createTestContext();
    const { ctx: user } = await createAuthenticatedContext(t, "User 1");
    const id = await user.mutation(api.jobDescriptionTemplates.create, { name: "Example role", description: "Example duties" });
    await user.mutation(api.jobDescriptionTemplates.update, { id, name: "Example role", description: "Example duties, revised" });
    await finishScheduledFunctions(t);
    const logged = await t.run(async (ctx) => (await ctx.db.query("auditLogs").collect()).filter((r) => r.tableName === "jobDescriptionTemplates"));
    expect(logged.map((r) => [r.action, r.documentId])).toEqual([["create", id], ["update", id]]);
    expect(JSON.stringify(logged)).not.toMatch(/Example/);
    const [made, edited] = logged.map((r) => r.changes ?? []);
    expect(made).toContainEqual({ field: "name" });
    expect(made).toContainEqual({ field: "usageCount", newValue: "0" });
    expect(edited!.map((c) => c.field)).toContain("description");
    expect(edited!.map((c) => c.field)).not.toContain("name");
    expect(edited).toContainEqual({ field: "usageCount", newValue: "0" });
  });
});
