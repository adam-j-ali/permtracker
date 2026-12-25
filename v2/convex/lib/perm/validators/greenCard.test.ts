import { describe, it, expect } from "vitest";
import { earliestGreenCardDays, validateGreenCard } from "./greenCard";
import { validateCase } from "./validateCase";
import { mapToValidatorFormat } from "../utils/fieldMapper";

const ruleIds = (r: { errors: readonly { ruleId: string }[] }) => r.errors.map((e) => e.ruleId);

describe("validateGreenCard", () => {
  it("passes a case with no green card dates at all", () => {
    expect(validateGreenCard({}).valid).toBe(true);
  });

  it("refuses an I-485 denial before its filing", () => {
    expect(ruleIds(validateGreenCard({ i485_filing_date: "2025-03-01", i485_denial_date: "2025-02-01" }))).toEqual([
      "V-GC-08",
    ]);
    expect(ruleIds(validateGreenCard({ i485_filing_date: "2025-03-01", i485_denial_date: "2025-03-01" }))).toEqual([]);
  });

  it("refuses an approval before its filing: I-485, work permit, travel document", () => {
    expect(ruleIds(validateGreenCard({ i485_filing_date: "2025-03-01", i485_approval_date: "2025-02-01" }))).toEqual([
      "V-GC-01",
    ]);
    expect(ruleIds(validateGreenCard({ ead_filing_date: "2025-03-01", ead_approval_date: "2025-02-01" }))).toEqual([
      "V-GC-02",
    ]);
    expect(ruleIds(validateGreenCard({ ap_filing_date: "2025-03-01", ap_approval_date: "2025-02-01" }))).toEqual([
      "V-GC-03",
    ]);
  });

  it("refuses a receipt, fingerprints or interview before the I-485 was filed", () => {
    const r = validateGreenCard({
      i485_filing_date: "2025-03-01",
      i485_receipt_date: "2025-02-27",
      i485_biometrics_date: "2025-02-01",
      i485_interview_date: "2025-01-01",
    });
    expect(ruleIds(r)).toEqual(["V-GC-04", "V-GC-04", "V-GC-04"]);
  });

  it("refuses a consular interview before the DS-260 went in", () => {
    expect(
      ruleIds(validateGreenCard({ ds260_submitted_date: "2025-03-01", consular_interview_date: "2025-02-01" })),
    ).toEqual(["V-GC-05"]);
  });

  it("refuses a card that arrived before it was made", () => {
    expect(ruleIds(validateGreenCard({ card_produced_date: "2025-03-01", card_received_date: "2025-02-01" }))).toEqual([
      "V-GC-06",
    ]);
  });

  it("allows same-day dates: nothing above is a clock the law sets", () => {
    expect(
      validateGreenCard({
        i485_filing_date: "2025-03-01",
        i485_receipt_date: "2025-03-01",
        i485_approval_date: "2025-03-01",
        card_produced_date: "2025-03-02",
        card_received_date: "2025-03-02",
      }).valid,
    ).toBe(true);
  });

  it("refuses a country that isn't a country code", () => {
    expect(ruleIds(validateGreenCard({ country_of_birth: "India" }))).toEqual(["V-GC-07"]);
    expect(ruleIds(validateGreenCard({ chargeability_country: "ZZ" }))).toEqual(["V-GC-07"]);
    expect(validateGreenCard({ country_of_birth: "IN", chargeability_country: "CA" }).valid).toBe(true);
  });

  it("runs as part of validateCase, through the field mapper", () => {
    const r = validateCase(
      mapToValidatorFormat({ i485FilingDate: "2025-03-01", i485ApprovalDate: "2025-02-01", countryOfBirth: "IN" }),
    );
    expect(ruleIds(r)).toContain("V-GC-01");
  });

  it("refuses a work permit card or travel document that expires before it was approved", () => {
    const ead = validateGreenCard({ ead_approval_date: "2026-06-01", ead_expiration_date: "2026-05-31" });
    expect(ruleIds(ead)).toEqual(["V-GC-20"]);
    expect(ead.errors[0]).toMatchObject({
      field: "ead_expiration_date",
      message: "The work permit card can't expire before the day it was approved",
    });
    const ap = validateGreenCard({ ap_approval_date: "2026-06-01", ap_expiration_date: "2026-01-01" });
    expect(ruleIds(ap)).toEqual(["V-GC-21"]);
    expect(ap.errors[0]).toMatchObject({
      field: "ap_expiration_date",
      message: "The travel document can't expire before the day it was approved",
    });
  });

  it("takes an expiry on or after its approval, or one with no approval date beside it", () => {
    expect(validateGreenCard({ ead_approval_date: "2026-06-01", ead_expiration_date: "2026-06-01" }).valid).toBe(true);
    expect(validateGreenCard({ ead_approval_date: "2026-06-01", ead_expiration_date: "2028-05-31" }).valid).toBe(true);
    expect(validateGreenCard({ ead_expiration_date: "2028-05-31", ap_expiration_date: "2027-05-31" }).valid).toBe(true);
  });

  it("checks the two expiries on a saved case too, through the field mapper", () => {
    const r = validateCase(
      mapToValidatorFormat({
        eadApprovalDate: "2026-06-01",
        eadExpirationDate: "2026-05-01",
        apApprovalDate: "2026-06-01",
        apExpirationDate: "2026-05-01",
      }),
    );
    expect(ruleIds(r)).toEqual(expect.arrayContaining(["V-GC-20", "V-GC-21"]));
  });
});

describe("the consular dates as one chain", () => {
  it("refuses a DS-260 dated before NVC made the case, even with the fees date blank", () => {
    const r = validateGreenCard({ nvc_received_date: "2026-03-10", ds260_submitted_date: "2026-03-01" });
    expect(r.errors.some((e) => e.ruleId === "V-GC-28" && e.field === "ds260_submitted_date")).toBe(true);
  });

  it("flags a date only once when a step's own rule already did", () => {
    const r = validateGreenCard({ nvc_fees_paid_date: "2026-03-10", ds260_submitted_date: "2026-03-01" });
    expect(r.errors.filter((e) => e.field === "ds260_submitted_date")).toHaveLength(1);
  });

  it("lets a chain in order with steps left blank through", () => {
    const r = validateGreenCard({ nvc_received_date: "2026-03-01", ds260_submitted_date: "2026-04-01", consular_interview_date: "2026-09-01", visa_issued_date: "2026-09-04" });
    expect(r.errors.filter((e) => e.ruleId === "V-GC-28")).toEqual([]);
  });
});

describe("dates across the green card's steps", () => {
  const ids = (input: Parameters<typeof validateGreenCard>[0]) => validateGreenCard(input).errors.map((e) => `${e.ruleId}:${e.field}`);

  it("refuses a work permit or travel document filed before its I-485, and allows the same day", () => {
    expect(ids({ i485_filing_date: "2026-03-02", ead_filing_date: "2026-03-01", ap_filing_date: "2026-02-20" })).toEqual(
      expect.arrayContaining(["V-GC-29:ead_filing_date", "V-GC-29:ap_filing_date"]),
    );
    expect(ids({ i485_filing_date: "2026-03-02", ead_filing_date: "2026-03-02", ap_filing_date: "2026-03-02" })).toEqual([]);
  });

  it("allows an asylee's work permit filed on the I-589, years before the I-485", () => {
    const asylee = { case_basis: "asylum", asylum_decision_date: "2025-02-03", ead_filing_date: "2024-06-10", i485_filing_date: "2026-02-09" } as const;
    expect(ids(asylee)).toEqual([]);
    // The date box offers the same days a save takes.
    expect(earliestGreenCardDays(asylee).ead_filing_date).toBeUndefined();
    expect(ids({ ...asylee, case_basis: "family" })).toContain("V-GC-29:ead_filing_date");
  });

  it("allows an asylum case's travel document before the I-485, and still holds every other road's to it", () => {
    const asylee = { case_basis: "asylum", asylum_decision_date: "2025-02-03", ap_filing_date: "2025-03-03", i485_filing_date: "2026-02-09" } as const;
    expect(ids(asylee)).toEqual([]);
    expect(earliestGreenCardDays(asylee).ap_filing_date).toBeUndefined();
    for (const case_basis of ["family", "employment", "k1"] as const) expect(ids({ ...asylee, case_basis }), case_basis).toContain("V-GC-29:ap_filing_date");
  });

  it("refuses a card made before the I-485's approval or the entry on the immigrant visa", () => {
    expect(ids({ i485_approval_date: "2026-05-01", card_produced_date: "2026-04-28" })).toContain("V-GC-30:card_produced_date");
    expect(ids({ visa_issued_date: "2026-05-01", us_entry_date: "2026-06-01", card_produced_date: "2026-05-15" })).toContain("V-GC-30:card_produced_date");
    expect(ids({ i485_approval_date: "2026-05-01", card_produced_date: "2026-05-03" })).toEqual([]);
  });

  it("refuses an NVC case made before the petition it rides on was approved, and allows the same day", () => {
    expect(ids({ i140_approval_date: "2026-04-10", nvc_received_date: "2026-04-01" })).toContain("V-GC-32:nvc_received_date");
    expect(ids({ i130_approval_date: "2026-04-10", nvc_received_date: "2026-04-01" })).toContain("V-GC-32:nvc_received_date");
    expect(ids({ i140_approval_date: "2026-04-10", nvc_received_date: "2026-04-10" })).toEqual([]);
    // Two petitions: the NVC case may ride on either, so only a date before both approvals is refused.
    expect(ids({ i140_approval_date: "2020-02-01", i130_approval_date: "2026-04-10", nvc_received_date: "2021-01-05" })).toEqual([]);
  });

  it("refuses an asylee's I-485 filed before the grant, and leaves other roads alone", () => {
    expect(ids({ case_basis: "asylum", asylum_decision_date: "2026-01-10", i485_filing_date: "2025-12-01" })).toContain("V-GC-31:i485_filing_date");
    expect(ids({ case_basis: "employment", asylum_decision_date: "2026-01-10", i485_filing_date: "2025-12-01" })).not.toContain("V-GC-31:i485_filing_date");
  });
});

describe("the move to a field office", () => {
  it("can't come before the I-485 was filed", () => {
    const r = validateGreenCard({ case_basis: "employment", i485_filing_date: "2026-04-27", i485_transfer_date: "2026-03-01" } as never);
    expect(r.errors.map((e) => e.field)).toContain("i485_transfer_date");
    const ok = validateGreenCard({ case_basis: "employment", i485_filing_date: "2026-04-27", i485_transfer_date: "2026-09-16" } as never);
    expect(ok.errors.map((e) => e.field)).not.toContain("i485_transfer_date");
  });
});

describe("the work permit's and the travel document's own fingerprints and arrival days", () => {
  const ids = (input: Parameters<typeof validateGreenCard>[0]) => validateGreenCard(input).errors.map((e) => `${e.ruleId}:${e.field}`);

  it("refuses an appointment before its own filing, by its own form alone, and allows the same day", () => {
    expect(ids({ ead_filing_date: "2026-03-02", ead_biometrics_date: "2026-03-01" })).toEqual(["V-GC-33:ead_biometrics_date"]);
    expect(ids({ ap_filing_date: "2026-03-02", ap_biometrics_date: "2026-03-01" })).toEqual(["V-GC-33:ap_biometrics_date"]);
    expect(ids({ ead_filing_date: "2026-03-02", ead_biometrics_date: "2026-03-02", ap_filing_date: "2026-05-01" })).toEqual([]);
  });

  it("refuses a card that came before it was filed or approved, and allows the approval's own day", () => {
    expect(ids({ ead_filing_date: "2026-03-02", ead_received_date: "2026-02-28" })).toEqual(["V-GC-34:ead_received_date"]);
    expect(ids({ ead_filing_date: "2026-03-02", ead_approval_date: "2026-06-01", ead_received_date: "2026-05-20" })).toEqual(["V-GC-34:ead_received_date"]);
    expect(ids({ ap_filing_date: "2026-03-02", ap_approval_date: "2026-06-01", ap_received_date: "2026-05-20" })).toEqual(["V-GC-34:ap_received_date"]);
    expect(ids({ ead_approval_date: "2026-06-01", ead_received_date: "2026-06-01", ap_received_date: "2026-01-01" })).toEqual([]);
  });

  it("judges them on the case as saved, so a filing day moved later is refused too", () => {
    const saved = { eadFilingDate: "2026-03-02", eadBiometricsDate: "2026-04-10" };
    expect(ruleIds(validateCase(mapToValidatorFormat(saved)))).not.toContain("V-GC-33");
    expect(ruleIds(validateCase(mapToValidatorFormat({ ...saved, eadFilingDate: "2026-05-01" })))).toContain("V-GC-33");
  });
});
