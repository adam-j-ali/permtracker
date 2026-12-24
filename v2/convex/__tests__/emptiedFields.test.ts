import { beforeEach, describe, expect, it, vi } from "vitest";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { api } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { importCases, update } from "../cases";

/**
 * An emptied box is a cleared field, whichever part of the app sent it and whether it came as null, "" or spaces. An
 * empty string kept on a case reads as a value to anything that asks only whether the field is there.
 */
type ArgJson = { type: string; value: Record<string, { fieldType: { type: string; value?: { type: string }[] } }> };
const updateArgs = JSON.parse((update as unknown as { exportArgs(): string }).exportArgs()) as ArgJson;
const clearableText = Object.entries(updateArgs.value)
  .filter(([, f]) => f.fieldType.type === "union" && ["null", "string"].every((t) => f.fieldType.value?.some((m) => m.type === t)))
  .map(([name]) => name);

const BASE = { employerName: "Acme Corp", beneficiaryIdentifier: "J.D.", positionTitle: "Engineer" };
const TYPED = {
  internalCaseNumber: "A-1",
  socCode: "15-1252",
  socTitle: "Software Developers",
  recruitmentNotes: "Ran both ads",
  sundayAdNewspaper: "The Times",
  jobOrderState: "NY",
  pwdFilingDate: "2026-01-05",
  pwdDeterminationDate: "2026-06-01",
  pwdWageLevel: "Level II",
};
const EMPTIED = Object.fromEntries(Object.keys(TYPED).map((f) => [f, ""]));

async function signedIn() {
  const t = createTestContext();
  const user = await createAuthenticatedContext(t);
  const read = (id: Doc<"cases">["_id"]) => t.run(async (ctx) => (await ctx.db.get(id)) as unknown as Record<string, unknown>);
  return { user, read, t };
}

describe("an emptied field is cleared", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-15T17:00:00Z") });
    return () => vi.useRealTimers();
  });

  it("on an edit, for a date and for words", async () => {
    const { user, read } = await signedIn();
    const id = await user.mutation(api.cases.create, { ...BASE, ...TYPED });
    await user.mutation(api.cases.update, { id, ...EMPTIED, internalCaseNumber: "   " });
    const after = await read(id);
    for (const f of Object.keys(TYPED)) expect(after, f).not.toHaveProperty(f);
    // Worked out from the determination date, so it goes with it.
    expect(after).not.toHaveProperty("pwdExpirationDate");
  });

  it("for every text field an edit can clear", async () => {
    expect(clearableText.length).toBeGreaterThan(80);
    const { user, read } = await signedIn();
    const id = await user.mutation(api.cases.create, BASE);
    await user.mutation(api.cases.update, { id, ...Object.fromEntries(clearableText.map((f) => [f, ""])) });
    const after = await read(id);
    expect(clearableText.filter((f) => after[f] !== undefined)).toEqual([]);
  });

  it("in the preview the assistant shows before an edit", async () => {
    const { user } = await signedIn();
    const id = await user.mutation(api.cases.create, { ...BASE, ...TYPED });
    const blank = await user.query(api.cases.previewUpdate, { id, ...EMPTIED });
    const cleared = await user.query(api.cases.previewUpdate, { id, ...Object.fromEntries(Object.keys(TYPED).map((f) => [f, null])) });
    expect(blank).toEqual(cleared);
    expect(blank.valid).toBe(true);
  });

  it("on a new case and an imported one", async () => {
    const { user, read, t } = await signedIn();
    const id = await user.mutation(api.cases.create, { ...BASE, ...EMPTIED });
    const made = await read(id);
    for (const f of Object.keys(TYPED)) expect(made, f).not.toHaveProperty(f);

    expect(importCases).toBeDefined();
    await user.mutation(api.cases.importCases, { cases: [{ ...BASE, beneficiaryIdentifier: "K.L.", ...EMPTIED }] });
    const imported = await t.run(async (ctx) => (await ctx.db.query("cases").collect()).find((c) => c.beneficiaryIdentifier === "K.L."));
    for (const f of Object.keys(TYPED)) expect(imported, f).not.toHaveProperty(f);
  });

  it("but the employer, the job title and the person's name are kept as empty text, which every case holds", async () => {
    const { user, read } = await signedIn();
    const id = await user.mutation(api.cases.create, BASE);
    await user.mutation(api.cases.update, { id, employerName: "", positionTitle: "", beneficiaryIdentifier: "" });
    expect(await read(id)).toMatchObject({ employerName: "", positionTitle: "", beneficiaryIdentifier: "" });
  });
});
