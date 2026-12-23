// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/** A citizenship case from a person's own file is the case the form would have made of the same facts. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { buildDefaultProfile } from "../lib/userDefaults";
import { N400_TEXT_FIELDS } from "../lib/perm/greenCard";
import { parseCaseImportFile } from "../../src/lib/import/caseImport";
import { toImportCaseArgs } from "../../src/lib/import/importArgs";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";

const FACTS: Record<string, string> = {
  caseBasis: "n400", residentSinceDate: "2021-02-03", naturalizationPath: "three", n400MarriageDate: "2019-05-04", n400SpouseCitizenDate: "2018-06-01",
  n400ReceiptNumber: "IOE0000000010", n400FilingDate: "2026-03-05", n400BiometricsDate: "2026-04-01", n400InterviewDate: "2026-11-02",
  n400ApprovalDate: "2026-11-02", n400OathDate: "2026-12-01", i485FieldOffice: "HOU",
};
const csv = (f: Record<string, string>) => new File([`${Object.keys(f).join(",")}\n${Object.values(f).join(",")}\n`], "mine.csv", { type: "text/csv" });

describe("an N-400 case from a file", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] });
    vi.stubEnv("N400_ROAD", "on");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  const bring = async (facts: Record<string, string>, more: Record<string, unknown> = {}) => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Person");
    await t.run((ctx) => ctx.db.insert("userProfiles", buildDefaultProfile(user.userId)));
    const read = await parseCaseImportFile(csv(facts));
    const answer = await user.mutation(api.cases.importCases, { cases: read.valid.map((c) => toImportCaseArgs({ ...c, ...more })) } as never);
    const [stored] = await t.run((ctx) => ctx.db.query("cases").collect());
    return { user, t, stored: stored as Record<string, unknown>, answer };
  };

  for (const [name, leave] of [["with the oath taken", []], ["filed and waiting", ["n400BiometricsDate", "n400InterviewDate", "n400ApprovalDate", "n400OathDate"]], ["approved", ["n400OathDate"]]] as const) {
    it(`${name}: every detail, and the stage, are the form's`, async () => {
      const facts = Object.fromEntries(Object.entries(FACTS).filter(([k]) => !(leave as readonly string[]).includes(k)));
      const { user, t, stored } = await bring(facts);
      expect(stored).toMatchObject(facts);
      const id = await user.mutation(api.cases.create, facts as never);
      const made = (await t.run((ctx) => ctx.db.get(id as never))) as Record<string, unknown>;
      const kept = (c: Record<string, unknown>) => Object.fromEntries([...N400_TEXT_FIELDS, "caseBasis", "i485FieldOffice", "caseStatus", "progressStatus"].map((f) => [f, c[f]]));
      expect(kept(stored)).toEqual(kept(made));
    });
  }

  it("names an order of days the form refuses", async () => {
    const { answer } = await bring({ ...FACTS, n400OathDate: "2026-10-01" });
    expect(answer.validationWarnings.flatMap((w) => w.errors.map((e) => e.ruleId))).toContain("V-N400-04");
  });

  it("keeps a stage the dates can't give: closed, set by hand, or named beside no day", async () => {
    const at = async (facts: Record<string, string>, more = {}) => {
      const { stored } = await bring({ caseBasis: "n400", ...facts }, more);
      return [stored.caseStatus, stored.progressStatus];
    };
    expect((await at({ n400FilingDate: "2026-03-05", caseStatus: "closed" }))[0]).toBe("closed");
    expect((await at({ n400FilingDate: "2026-03-05", progressStatus: "approved" }, { progressStatusOverride: true }))[1]).toBe("approved");
    expect((await at({ progressStatus: "filed" }))[1]).toBe("filed");
  });

  it("holds the other personal kinds to it too", async () => {
    vi.stubEnv("TPS_ROAD", "on");
    vi.stubEnv("OPT_ROAD", "on");
    expect((await bring({ caseBasis: "tps", tpsCountry: "LB", i821FilingDate: "2026-06-10" })).stored.progressStatus).toBe("filed");
    expect((await bring({ caseBasis: "opt", optFilingDate: "2026-08-03" })).stored.progressStatus).toBe("filed");
    expect((await bring({ caseBasis: "asylum", i589FilingDate: "2026-07-28" })).stored.progressStatus).toBe("filed");
  });

  it("is refused while its road is closed", async () => {
    vi.stubEnv("N400_ROAD", "off");
    await expect(bring(FACTS)).rejects.toThrow(/Naturalization|N-400|citizenship/i);
  });
});
