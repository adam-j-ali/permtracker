// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * A new case keeps every detail it was given. `create` takes a field by name and stores fields by name, so one named in
 * the first list alone would be accepted and lost: the person sees "Case created" and their dates are gone.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { CASE_CREATE_FIELDS } from "../cases";
import { PERSONAL_ONLY_FIELDS } from "../lib/perm/greenCard";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";

const OPEN = ["TPS_ROAD", "DACA_ROAD", "N400_ROAD", "O1_ROAD", "OPT_ROAD", "I751_ROAD", "H4_ROAD", "K1_ROAD", "FIRM_ROADS_OPEN"];

const ROADS: Record<string, { sent: Record<string, unknown>; stage?: string }> = {
  tps: { sent: { caseBasis: "tps", tpsCountry: "LB", i821FilingDate: "2026-06-10", i821BiometricsDate: "2026-07-08" }, stage: "filed" },
  daca: { sent: { caseBasis: "daca", dacaRequestType: "renewal", i821dFilingDate: "2026-10-05", dacaExpirationDate: "2027-04-20" }, stage: "filed" },
  asylum: { sent: { caseBasis: "asylum", i589FilingDate: "2026-07-28", asylumOffice: "ZHN" }, stage: "filed" },
  n400: { sent: { caseBasis: "n400", n400FilingDate: "2026-08-03", n400BiometricsDate: "2026-08-28" }, stage: "filed" },
  i751: { sent: { caseBasis: "i751", i751FilingDate: "2026-08-03" }, stage: "filed" },
  opt: { sent: { caseBasis: "opt", optFilingDate: "2026-08-03" }, stage: "filed" },
};

describe("a new case keeps what it was given", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] });
    for (const name of OPEN) vi.stubEnv(name, "on");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  for (const [road, { sent, stage }] of Object.entries(ROADS)) {
    it(`${road}: every detail is on the stored case, and its stage follows them`, async () => {
      const t = createTestContext();
      const user = await createAuthenticatedContext(t, "Person");
      const id = (await user.mutation(api.cases.create, sent as never)) as Id<"cases">;
      const stored = await t.run((ctx) => ctx.db.get(id));
      expect(stored).toMatchObject(sent);
      if (stage) expect(stored?.progressStatus).toBe(stage);
    });
  }

  it("names every personal field in the arguments it takes", () => {
    expect(PERSONAL_ONLY_FIELDS.filter((f) => !CASE_CREATE_FIELDS.includes(f))).toEqual([]);
  });
});
