/** How an account found the site: what's kept, who may be saved, and what switching analytics off removes. */
import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";
import { foundUsLine } from "../lib/foundUs";
import { cleanVisit, FOUND_US_DAYS } from "../lib/visit";
import { MS_PER_DAY } from "../lib/time";

async function account() {
  const t = createTestContext();
  const authT = await createAuthenticatedContext(t, "Test User");
  const profileId = (await authT.mutation(api.users.ensureUserProfile, {}))!;
  const found = async () => (await authT.query(api.users.currentUserProfile, {}))?.foundUs;
  return { t, authT, profileId, found };
}

const VISIT = { site: "www.google.com", page: "/perm-case-status", firstDay: "2026-12-12", visitDays: 3 };

describe("what a visit may hold", () => {
  it("drops an address, a search, a number and a key page, whoever sent them", () => {
    expect(
      cleanVisit({
        site: "evil.example/?q=private",
        page: "/perm-case-status/G-100-26001-000001?case=x#y",
        campaign: "G-100-26001-000001",
        firstDay: "yesterday",
        visitDays: 1.5,
      }),
    ).toEqual({ site: "evil.example", page: "/perm-case-status/[redacted]" });
    expect(cleanVisit({ page: "/share/recruitment/abc", site: "permtracker.app" })).toEqual({});
  });
});

describe("the owner's sentence", () => {
  it("says the site, the first page, the day and the days after", () => {
    expect(foundUsLine(VISIT)).toBe("Found us through Google, first page: PERM case status, first visit Dec 12, back on 2 other days.");
  });

  it("says it isn't known when nothing is", () => {
    expect(foundUsLine(undefined)).toBe("How they found us: not known.");
    expect(foundUsLine({ heard: "skipped" })).toBe("How they found us: not known.");
    expect(foundUsLine({ heard: "friend" })).toBe("Their answer to how they heard of us: A friend or colleague.");
  });
});

describe("saving it on the account", () => {
  setupSchedulerTests();

  it("saves once, then keeps the first", async () => {
    const { t, authT, found } = await account();
    await authT.mutation(api.foundUs.saveVisit, VISIT);
    await authT.mutation(api.foundUs.saveVisit, { ...VISIT, site: "reddit.com" });
    expect((await found())?.site).toBe("www.google.com");
    await finishScheduledFunctions(t);
  });

  it("saves nothing for an account with usage analytics off, or one past signing up", async () => {
    const off = await account();
    await off.authT.mutation(api.users.setAnalyticsOff, { off: true });
    await off.authT.mutation(api.foundUs.saveVisit, VISIT);
    expect(await off.found()).toBeUndefined();

    const old = await account();
    await old.t.run((ctx) => ctx.db.patch(old.profileId, { createdAt: Date.now() - (FOUND_US_DAYS + 1) * MS_PER_DAY }));
    await old.authT.mutation(api.foundUs.saveVisit, VISIT);
    expect(await old.found()).toBeUndefined();
    await finishScheduledFunctions(off.t);
    await finishScheduledFunctions(old.t);
  });

  it("forgets the visit, but not the answer, when analytics is switched off", async () => {
    const { t, authT, found } = await account();
    await authT.mutation(api.foundUs.saveVisit, VISIT);
    await authT.mutation(api.foundUs.answerHeard, { heard: "group" });
    await authT.mutation(api.users.setAnalyticsOff, { off: true });
    expect(await found()).toEqual({ heard: "group" });
    await finishScheduledFunctions(t);
  });

  it("keeps the first answer to the question", async () => {
    const { t, authT, found } = await account();
    await authT.mutation(api.foundUs.answerHeard, { heard: "skipped" });
    await authT.mutation(api.foundUs.answerHeard, { heard: "google" });
    expect((await found())?.heard).toBe("skipped");
    await finishScheduledFunctions(t);
  });
});
