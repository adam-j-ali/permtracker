// @vitest-environment edge-runtime
/// <reference types="vite/client" />
/**
 * A sheet with dates and no stage column: each case is stored at the stage the form gives the same facts, from the file
 * to the stored case. A stage the file names is kept.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import { createAuthenticatedContext, createTestContext } from "../../test-utils/convex";
import { parseCaseImportFile } from "../../src/lib/import/caseImport";
import { toImportCaseArgs } from "../../src/lib/import/importArgs";

const csv = (facts: Record<string, string>) => {
  const row = { employerName: "Acme Test Co", beneficiaryIdentifier: "A. B.", positionTitle: "Engineer", ...facts };
  return new File([`${Object.keys(row).join(",")}\n${Object.values(row).join(",")}\n`], "cases.csv", { type: "text/csv" });
};

const PWD = { pwdFilingDate: "2025-03-03", pwdDeterminationDate: "2025-09-08", pwdExpirationDate: "2026-06-30" };
const RECRUITED = {
  ...PWD,
  jobOrderStartDate: "2025-10-01", jobOrderEndDate: "2025-11-05",
  sundayAdFirstDate: "2025-10-05", sundayAdSecondDate: "2025-10-12",
  noticeOfFilingStartDate: "2025-10-01", noticeOfFilingEndDate: "2025-10-16",
};
const FILED = { ...RECRUITED, eta9089FilingDate: "2025-12-15" };
const CERTIFIED = { ...FILED, eta9089CertificationDate: "2026-09-10", eta9089ExpirationDate: "2027-03-08" };

const SHEETS: Record<string, Record<string, string>> = {
  "nothing yet": {},
  "wage request filed": { pwdFilingDate: "2026-09-08" },
  "wage determination in": PWD,
  "recruitment under way": { ...PWD, jobOrderStartDate: "2025-10-01" },
  "recruitment done": RECRUITED,
  "ETA 9089 filed": FILED,
  "ETA 9089 certified": CERTIFIED,
  "ETA 9089 denied": { ...FILED, eta9089DenialDate: "2026-12-10" },
  "I-140 filed": { ...CERTIFIED, i140FilingDate: "2026-10-01" },
  "I-140 approved": { ...CERTIFIED, i140FilingDate: "2026-10-01", i140ApprovalDate: "2026-11-02" },
  "I-485 filed": { ...CERTIFIED, i140FilingDate: "2026-10-01", i140ApprovalDate: "2026-11-02", i485FilingDate: "2026-11-20" },
  "NIW with nothing yet": { ebCategory: "EB-2-NIW" },
  "NIW filed": { ebCategory: "EB-2-NIW", i140FilingDate: "2026-10-01" },
};

describe("an import with no stage column", () => {
  beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-12-22T17:00:00Z"), toFake: ["Date"] }));
  afterEach(() => void vi.useRealTimers());

  const bring = async (facts: Record<string, string>) => {
    const t = createTestContext();
    const user = await createAuthenticatedContext(t, "Firm");
    const read = await parseCaseImportFile(csv(facts));
    await user.mutation(api.cases.importCases, { cases: read.valid.map((c) => toImportCaseArgs(c as Record<string, unknown>)) });
    const [stored] = await t.run((ctx) => ctx.db.query("cases").collect());
    return { t, user, stage: [stored!.caseStatus, stored!.progressStatus] };
  };

  it.each(Object.entries(SHEETS))("%s: the stage is the form's", async (_name, facts) => {
    const { t, user, stage } = await bring(facts);
    const id = await user.mutation(api.cases.create, { employerName: "Acme Test Co", beneficiaryIdentifier: "C. D.", positionTitle: "Engineer", ...facts } as never);
    const made = (await t.run((ctx) => ctx.db.get(id as never))) as unknown as { caseStatus: string; progressStatus: string };
    expect(stage).toEqual([made.caseStatus, made.progressStatus]);
  });

  it("moves with the dates, so the comparison above isn't of two defaults", async () => {
    expect((await bring(FILED)).stage).toEqual(["eta9089", "filed"]);
    expect((await bring(RECRUITED)).stage[0]).not.toBe("pwd");
  });

  it("keeps the stage and progress a file names, whatever its dates say", async () => {
    expect((await bring({ ...FILED, caseStatus: "recruitment", progressStatus: "working" })).stage).toEqual(["recruitment", "working"]);
    expect((await bring({ ...FILED, caseStatus: "Closed" })).stage[0]).toBe("closed");
    expect((await bring({ ...FILED, caseStatus: "recruitment" })).stage).toEqual(["recruitment", "working"]);
    expect((await bring({ ...FILED, progressStatus: "rfi_rfe" })).stage).toEqual(["eta9089", "rfi_rfe"]);
  });

  it("follows the dates when the stage column holds a word that's no stage here", async () => {
    expect((await bring({ ...FILED, caseStatus: "Pending with DOL" })).stage).toEqual(["eta9089", "filed"]);
  });

  it("follows the dates for a stage named without its progress", async () => {
    expect((await bring({ ...FILED, caseStatus: "ETA 9089" })).stage).toEqual(["eta9089", "filed"]);
  });
});
