import { describe, expect, it } from "vitest";

import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { createTestContext } from "../../test-utils/convex";

/**
 * An H-1B case's AC21 reading comes from the same person's green card case in the same account (cases.ts,
 * greenCardForPerson): the person is the identifier without case or the spaces around it, another account's cases are
 * never read, and only the H-1B case's owner gets an answer.
 */
type T = ReturnType<typeof createTestContext>;

async function caseFor(t: T, userId: Id<"users">, extra: Record<string, unknown> = {}) {
  return t.run((ctx) =>
    ctx.db.insert("cases", {
      userId,
      employerName: "Acme",
      beneficiaryIdentifier: "Jane D.",
      positionTitle: "Engineer",
      caseStatus: "i140",
      progressStatus: "working",
      rfiEntries: [],
      rfeEntries: [],
      notes: [],
      isProfessionalOccupation: false,
      isFavorite: false,
      priorityLevel: "normal",
      tags: [],
      calendarSyncEnabled: false,
      documents: [],
      recruitmentApplicantsCount: 0,
      additionalRecruitmentMethods: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...extra,
    } as never),
  );
}

const user = (t: T, email: string) => t.run((ctx) => ctx.db.insert("users", { email }));
const as = (t: T, userId: Id<"users">) => t.withIdentity({ subject: userId });

const GREEN_CARD = {
  employerName: "Acme Robotics",
  beneficiaryIdentifier: "  jane d. ",
  ebCategory: "EB-2",
  countryOfBirth: "IN",
  eta9089FilingDate: "2024-05-01",
  i140FilingDate: "2025-09-15",
  i140ApprovalDate: "2025-10-20",
};

describe("the green card case an H-1B case reads for AC21", () => {
  it("is the same person's in the same account, with the dates and line the reading needs", async () => {
    // Arrange
    const t = createTestContext();
    const me = await user(t, "a@example.com");
    const h1b = await caseFor(t, me, { caseType: "h1b", caseStatus: "pwd" });
    const gc = await caseFor(t, me, GREEN_CARD);
    await caseFor(t, me, { beneficiaryIdentifier: "John R.", eta9089FilingDate: "2020-01-02" });
    // Act
    const got = await as(t, me).query(api.cases.greenCardForPerson, { id: h1b });
    // Assert
    expect(got).toEqual({
      _id: gc,
      employerName: "Acme Robotics",
      beneficiaryIdentifier: "  jane d. ",
      caseStatus: "i140",
      ebCategory: "EB-2",
      countryOfBirth: "IN",
      eta9089FilingDate: "2024-05-01",
      i140FilingDate: "2025-09-15",
      i140ApprovalDate: "2025-10-20",
    });
  });

  it("never reads another account's case for the same person", async () => {
    const t = createTestContext();
    const me = await user(t, "a@example.com");
    const other = await user(t, "b@example.com");
    const h1b = await caseFor(t, me, { caseType: "h1b", caseStatus: "pwd" });
    await caseFor(t, other, GREEN_CARD);
    expect(await as(t, me).query(api.cases.greenCardForPerson, { id: h1b })).toBeNull();
    // And the other account can't read through someone else's H-1B case.
    expect(await as(t, other).query(api.cases.greenCardForPerson, { id: h1b })).toBeNull();
  });

  it("answers nothing for a green card case, a deleted match, a case that names nobody, or a signed-out reader", async () => {
    const t = createTestContext();
    const me = await user(t, "a@example.com");
    const gc = await caseFor(t, me, GREEN_CARD);
    expect(await as(t, me).query(api.cases.greenCardForPerson, { id: gc })).toBeNull();

    const h1b = await caseFor(t, me, { caseType: "h1b", caseStatus: "pwd" });
    await t.run((ctx) => ctx.db.patch(gc, { deletedAt: Date.now() }));
    expect(await as(t, me).query(api.cases.greenCardForPerson, { id: h1b })).toBeNull();

    const unnamed = await caseFor(t, me, { caseType: "h1b", caseStatus: "pwd", beneficiaryIdentifier: "" });
    await caseFor(t, me, { beneficiaryIdentifier: "" });
    expect(await as(t, me).query(api.cases.greenCardForPerson, { id: unnamed })).toBeNull();

    expect(await t.query(api.cases.greenCardForPerson, { id: h1b })).toBeNull();
    expect(await as(t, me).query(api.cases.greenCardForPerson, { id: "not-a-case-id" })).toBeNull();
  });
});
