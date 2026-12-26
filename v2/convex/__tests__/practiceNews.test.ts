import { afterEach, describe, expect, it, vi } from "vitest";

import { createTestContext, setupSchedulerTests } from "../../test-utils/convex";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { joinsPractice, practiceNews, roleWords } from "../lib/practiceNews";

const HOUR = 3_600_000;
const NOW = Date.parse("2026-12-25T17:00:00Z");
const facts = { accountMadeAt: NOW - HOUR, firstCaseAt: null, rolePicked: false, now: NOW };

describe("what the owner is told about an attorney-side account", () => {
  it("speaks only of the side that files or manages cases", () => {
    for (const role of ["Immigration Attorney", "Paralegal", "HR Professional", "Employer/Petitioner", "Managing cases"]) {
      expect(practiceNews({ jobTitle: role }, facts).account, role).toBe(true);
    }
    for (const role of ["Waiting on my own case", "Other", undefined]) {
      expect(practiceNews({ jobTitle: role }, { ...facts, firstCaseAt: NOW, rolePicked: true }), String(role)).toEqual({ account: false, firstCase: false });
    }
  });

  it("never announces an old account or an old first case, unless the side was picked just now", () => {
    const old = { ...facts, accountMadeAt: NOW - 30 * 24 * HOUR, firstCaseAt: NOW - 20 * 24 * HOUR };
    expect(practiceNews({ jobTitle: "Paralegal" }, old)).toEqual({ account: false, firstCase: false });
    expect(practiceNews({ jobTitle: "Paralegal" }, { ...old, rolePicked: true })).toEqual({ account: true, firstCase: false });
    expect(practiceNews({ jobTitle: "Paralegal" }, { ...old, firstCaseAt: NOW - HOUR })).toEqual({ account: false, firstCase: true });
  });

  it("reads a change of job inside the same side as no news", () => {
    expect(joinsPractice("Managing cases", "Immigration Attorney")).toBe(false);
    expect(joinsPractice("Waiting on my own case", "Paralegal")).toBe(true);
    expect(joinsPractice(undefined, "HR Professional")).toBe(true);
    expect(roleWords("Employer/Petitioner")).toBe("an employer");
    expect(roleWords("Senior counsel")).toBe('"Senior counsel"');
  });
});

describe("the look that tells it", () => {
  setupSchedulerTests();
  afterEach(() => vi.unstubAllEnvs());

  type T = ReturnType<typeof createTestContext>;
  const tells = (t: T) =>
    t.run(async (ctx) =>
      (await ctx.db.system.query("_scheduled_functions").collect()).filter((j) => j.name.includes("practiceNews:tell")).map((j) => j.args[0] as Record<string, unknown>),
    );
  async function account(t: T, email = "new@example.com", jobTitle = "Paralegal", proven = true): Promise<Id<"users">> {
    const userId = await t.run((ctx) => ctx.db.insert("users", { email, name: "New" }));
    await t.run((ctx) => ctx.db.insert("authAccounts", { userId, provider: "password", providerAccountId: "x", ...(proven ? { emailVerified: email } : {}) }));
    const profileId = await t.mutation(internal.users.ensureUserProfileInternal, { userId });
    await t.run((ctx) => ctx.db.patch(profileId, { jobTitle }));
    return userId;
  }
  const addCase = (t: T, userId: Id<"users">, isSample: boolean) =>
    t.run((ctx) =>
      ctx.db.insert("cases", {
        userId, isSample, employerName: "Secret Employer", beneficiaryIdentifier: "Secret Worker", positionTitle: "Secret Job", caseStatus: "pwd", progressStatus: "working",
        priorityLevel: "normal", isFavorite: false, isPinned: false, isProfessionalOccupation: true, recruitmentApplicantsCount: 0, additionalRecruitmentMethods: [], tags: [],
        documents: [], calendarSyncEnabled: false, createdAt: Date.now(), updatedAt: Date.now(),
      }),
    );
  const look = (t: T, userId: Id<"users">) => t.mutation(internal.practiceNews.look, { userId, rolePicked: false });

  it("tells the account once, then its first real case once, naming nothing of the case", async () => {
    const t = createTestContext();
    const userId = await account(t);
    await addCase(t, userId, true);
    expect(await look(t, userId)).toEqual({ account: true, firstCase: false });
    expect(await look(t, userId)).toEqual({ account: false, firstCase: false });
    await addCase(t, userId, false);
    expect(await look(t, userId)).toEqual({ account: false, firstCase: true });
    await addCase(t, userId, false);
    expect(await look(t, userId)).toEqual({ account: false, firstCase: false });
    const said = await tells(t);
    expect(said.map((a) => a.kind)).toEqual(["account", "first-case"]);
    expect(JSON.stringify(said)).not.toMatch(/Secret/);
  });

  it("says nothing of our own account, or of an address nobody has proven", async () => {
    vi.stubEnv("OWNER_INBOXES", "one@example.org, Ours@example.com");
    const t = createTestContext();
    expect(await look(t, await account(t, "ours@example.com"))).toEqual({ account: false, firstCase: false });
    expect(await look(t, await account(t, "stranger@example.com", "Paralegal", false))).toEqual({ account: false, firstCase: false });
    expect(await tells(t)).toEqual([]);
  });

  it("pushes no name, address or typed role to the phone, and pushes nothing at night", async () => {
    vi.stubEnv("NTFY_TOPIC", "a-topic-for-tests");
    const sent = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("ok"));
    const t = createTestContext();
    const news = { kind: "account" as const, name: "Jane Doe", email: "jane@firm.example", role: "Counsel at Doe Law", company: "Doe Law", madeAt: NOW, google: true };
    vi.setSystemTime(NOW);
    await t.action(internal.practiceNews.tell, news);
    const pushes = () => sent.mock.calls.filter(([url]) => String(url).startsWith("https://ntfy.sh/"));
    expect(pushes()).toHaveLength(1);
    expect(JSON.stringify(pushes()[0])).not.toMatch(/Jane|Doe|firm\.example/);
    vi.setSystemTime(Date.parse("2026-12-26T08:00:00Z"));
    await t.action(internal.practiceNews.tell, news);
    expect(pushes()).toHaveLength(1);
    sent.mockRestore();
  });
});
