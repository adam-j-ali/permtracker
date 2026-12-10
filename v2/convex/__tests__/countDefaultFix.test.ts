import { describe, expect, it } from "vitest";
import { createTestContext } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import { buildDefaultProfile } from "../lib/userDefaults";

describe("the one pass for profiles that missed the counting default", () => {
  it("switches counting on for an account made from Dec 10 with nothing set, and leaves a choice alone", async () => {
    const t = createTestContext();
    const ids = await t.run(async (ctx) => {
      const unset = await ctx.db.insert("users", { email: "a@example.test" });
      const chose = await ctx.db.insert("users", { email: "b@example.test" });
      await ctx.db.insert("userProfiles", buildDefaultProfile(unset));
      await ctx.db.insert("userProfiles", { ...buildDefaultProfile(chose), countCaseDates: false });
      return { unset, chose };
    });
    const r = await t.mutation(internal.countDefaultFix.applyCountDefault, {});
    expect(r.switched).toBe(1);
    const profiles = await t.run((ctx) => ctx.db.query("userProfiles").collect());
    expect(profiles.find((p) => p.userId === ids.unset)!.countCaseDates).toBe(true);
    expect(profiles.find((p) => p.userId === ids.chose)!.countCaseDates).toBe(false);
  });
});
