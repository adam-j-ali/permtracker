/**
 * The account's own list of numbers in Settings: only its own, a followed number only once its address is proved, "on"
 * only where a change is really emailed, and a removal that ends the emails unless another case still needs them.
 */
import { describe, expect, it } from "vitest";

import { createAuthenticatedContext, createTestContext, finishScheduledFunctions, setupSchedulerTests } from "../../test-utils/convex";
import { api } from "../_generated/api";

setupSchedulerTests();

const PERM = "G-100-23213-123456";
const WAGE = "P-100-23001-654321";
const RECEIPT = "LIN5590000001";
const FOLLOWED = "G-100-24001-999999";
const CASE = {
  employerName: "Acme Robotics",
  positionTitle: "Engineer",
  caseNumber: PERM,
  pwdCaseNumber: WAGE,
  eta9089FilingDate: "2023-08-01",
  i140FilingDate: "2024-06-01",
  i140ReceiptNumber: RECEIPT,
};
const PAGE = { page: 1, perPage: 25 };

async function owner(verified = true, name = "Owner", t = createTestContext()) {
  const user = await createAuthenticatedContext(t, name);
  const email = await t.run(async (ctx) => {
    const u = (await ctx.db.get(user.userId))!;
    if (verified) await ctx.db.insert("authAccounts", { userId: user.userId, provider: "google", providerAccountId: u.email! });
    return u.email!.toLowerCase();
  });
  return { t, user, email };
}

const follow = (t: ReturnType<typeof createTestContext>, email: string, caseNumber: string) =>
  t.run((ctx) =>
    ctx.db.insert("caseStatusAlerts", { email, caseNumber, createdAt: 1, confirmedAt: 2 }),
  );
const follows = (t: ReturnType<typeof createTestContext>) => t.run((ctx) => ctx.db.query("caseStatusAlerts").collect());

describe("an account's own numbers", () => {
  it("answers null signed out, and never another account's", async () => {
    const { t, user } = await owner();
    await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    expect(await t.query(api.accountNumbers.list, PAGE)).toBeNull();

    const { user: other } = await owner(true, "Other", t);
    expect((await other.query(api.accountNumbers.list, PAGE))!.rows).toEqual([]);
    const caseId = (await user.query(api.accountNumbers.list, PAGE))!.rows[0]!.caseId;
    await expect(other.mutation(api.accountNumbers.remove, { caseId, number: PERM })).rejects.toThrow();
  });

  it("says email is on for the number the case watches, and only for that one", async () => {
    const { t, user } = await owner();
    const id = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const emails = async () => Object.fromEntries((await user.query(api.accountNumbers.list, PAGE))!.rows.map((r) => [r.number, r.email]));

    expect(await emails()).toEqual({ [WAGE]: "off", [PERM]: "on", [RECEIPT]: "off" });
    await user.mutation(api.cases.setWatchEnabled, { id, enabled: false });
    expect((await emails())[PERM]).toBe("off");
  });

  it("shows a number followed by email only once the address is proved", async () => {
    for (const verified of [true, false]) {
      const { t, user, email } = await owner(verified);
      await follow(t, email, FOLLOWED);
      const got = (await user.query(api.accountNumbers.list, PAGE))!;
      expect(got.rows.map((r) => [r.number, r.email, r.caseId]), String(verified)).toEqual(verified ? [[FOLLOWED, "on", null]] : []);
    }
  });

  it("finds a number by any part of it, its case's name or its kind", async () => {
    const { t, user } = await owner();
    await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    const found = async (search: string) => (await user.query(api.accountNumbers.list, { ...PAGE, search }))!.rows.map((r) => r.number);
    expect(await found("123456")).toEqual([PERM]);
    expect(await found("wage")).toEqual([WAGE]);
    expect(await found("acme")).toHaveLength(3);
    expect(await found("nothing like it")).toEqual([]);

    // The person's own cases are found by the name they're listed under.
    const theirs = await user.mutation(api.cases.create, { employerName: "", positionTitle: "", i485ReceiptNumber: "IOE0000000002" });
    await finishScheduledFunctions(t);
    await t.run((ctx) => ctx.db.patch(theirs, { householdRole: "spouse" }));
    expect(await found("spouse")).toEqual(["IOE0000000002"]);
  });

  it("takes a removed number off its case and ends its emails, and leaves the case's dates", async () => {
    const { t, user, email } = await owner();
    const caseId = await user.mutation(api.cases.create, CASE);
    await finishScheduledFunctions(t);
    await follow(t, email, PERM);
    await follow(t, email, FOLLOWED);

    await user.mutation(api.accountNumbers.remove, { caseId, number: PERM });
    await finishScheduledFunctions(t);
    const c = (await t.run((ctx) => ctx.db.get(caseId)))!;
    // With the PERM number gone, the case watches its wage request again.
    expect([c.caseNumber, c.pwdCaseNumber, c.eta9089FilingDate]).toEqual([WAGE, WAGE, "2023-08-01"]);
    expect((await user.query(api.accountNumbers.list, PAGE))!.rows.map((r) => r.number)).toEqual([WAGE, RECEIPT, FOLLOWED]);
    expect((await follows(t)).filter((f) => f.unsubscribedAt === undefined).map((f) => f.caseNumber)).toEqual([FOLLOWED]);
  });

  it("keeps the emails while another case still holds the number", async () => {
    const { t, user, email } = await owner();
    const first = await user.mutation(api.cases.create, CASE);
    await user.mutation(api.cases.create, { ...CASE, employerName: "Globex" });
    await finishScheduledFunctions(t);
    await follow(t, email, PERM);

    await user.mutation(api.accountNumbers.remove, { caseId: first, number: PERM });
    expect((await follows(t))[0]!.unsubscribedAt).toBeUndefined();
  });
});
