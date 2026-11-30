import { describe, expect, it } from "vitest";

import { allowedExtensionIds, orderSummaries, redirectFor, summarizeCase, type CaseForExtension } from "./extensionLink";

const base: CaseForExtension = {
  _id: "case1",
  employerName: "Acme Corp",
  positionTitle: "Engineer",
  caseStatus: "i485",
  progressStatus: "filed",
};

describe("allowedExtensionIds", () => {
  it("reads the comma list and drops anything that isn't an extension id", () => {
    expect(allowedExtensionIds(undefined)).toEqual([]);
    expect(allowedExtensionIds(" abcdefghijklmnopabcdefghijklmnop ,zz, ABCDEFGHIJKLMNOPABCDEFGHIJKLMNOP")).toEqual([
      "abcdefghijklmnopabcdefghijklmnop",
    ]);
  });
  it("hands a token back only through Chrome's own address for that extension", () => {
    expect(redirectFor("abcdefghijklmnopabcdefghijklmnop")).toBe("https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/connected");
  });
});

describe("summarizeCase", () => {
  it("names the stage as the app does and lists only real receipts, tidied", () => {
    const s = summarizeCase(
      { ...base, i140ReceiptNumber: "IOE-000-000-0012", eadReceiptNumber: "not a receipt", apReceiptNumber: "msc3590012345" },
      "2026-11-29",
      true,
    );
    expect(s.stage).toBe("I-485");
    expect(s.progress).toBe("Filed");
    expect(s.receipts).toEqual([
      { form: "I-140", receipt: "IOE0000000012" },
      { form: "I-131", receipt: "MSC3590012345" },
    ]);
  });

  it("watches only a case with a DOL number that isn't the sample, and only while both switches are on", () => {
    expect(summarizeCase(base, "2026-11-29", true)).toMatchObject({ watchable: false, watching: false, caseNumber: null });
    const numbered = { ...base, caseNumber: "G-100-26001-123456" };
    expect(summarizeCase(numbered, "2026-11-29", true)).toMatchObject({ watchable: true, watching: true });
    expect(summarizeCase({ ...numbered, watchEnabled: false }, "2026-11-29", true).watching).toBe(false);
    expect(summarizeCase(numbered, "2026-11-29", false).watching).toBe(false);
    expect(summarizeCase({ ...numbered, isSample: true }, "2026-11-29", true)).toMatchObject({ watchable: false, sample: true });
  });

  it("puts the case on its bulletin line once it has a category and a chargeability", () => {
    expect(summarizeCase(base, "2026-11-29", true).bulletinLine).toBeNull();
    expect(summarizeCase({ ...base, ebCategory: "EB-3-skilled", countryOfBirth: "PH" }, "2026-11-29", true).bulletinLine).toEqual({
      category: "EB3",
      country: "philippines",
    });
    expect(summarizeCase({ ...base, ebCategory: "EB-2", chargeabilityCountry: "BR" }, "2026-11-29", true).bulletinLine).toEqual({
      category: "EB2",
      country: "worldwide",
    });
  });

  it("gives an open case's soonest deadline from the dashboard's own list, and a closed one none", () => {
    const pwd = { ...base, caseStatus: "pwd", progressStatus: "filed", pwdDeterminationDate: "2026-10-01", pwdExpirationDate: "2027-06-30" } as CaseForExtension;
    const open = summarizeCase(pwd, "2026-11-29", true);
    expect(open.open).toBe(true);
    expect(open.nextDeadline).toMatchObject({ label: "PWD expiration", date: "2027-06-30" });
    expect(summarizeCase({ ...pwd, caseStatus: "closed" }, "2026-11-29", true).nextDeadline).toBeNull();
  });
});

describe("orderSummaries", () => {
  it("puts open cases first, soonest deadline first", () => {
    const mk = (id: string, open: boolean, date: string | null) => ({
      ...summarizeCase({ ...base, _id: id }, "2026-11-29", true),
      open,
      nextDeadline: date ? { label: "x", date, daysUntil: 1 } : null,
    });
    const out = orderSummaries([mk("closed", false, "2026-01-01"), mk("later", true, "2027-01-01"), mk("none", true, null), mk("soon", true, "2026-12-01")]);
    expect(out.map((c) => c.id)).toEqual(["soon", "later", "none", "closed"]);
  });
});
