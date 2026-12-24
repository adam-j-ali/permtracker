import { describe, expect, it } from "vitest";

import { SCORED_STEPS, scoreEstimate } from "../estimateScore";

const shown = { step: "i485", from: "2027-01-10", to: "2027-03-10", week: "2026-12-14" };

describe("scoreEstimate", () => {
  it("waits until the step is decided", () => {
    expect(scoreEstimate(shown, {})).toBeNull();
  });

  it("scores a decision inside the window as a hit, outside it by the days to the nearest edge", () => {
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-02-01" })).toMatchObject({ outcome: "inside", missDays: 0 });
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-01-01" })).toMatchObject({ outcome: "early", missDays: 9 });
    expect(scoreEstimate(shown, { i485DenialDate: "2027-03-20" })).toMatchObject({ outcome: "late", missDays: 10 });
  });

  it("never scores a decision already known when the estimate was shown", () => {
    expect(scoreEstimate(shown, { i485ApprovalDate: "2026-12-01" })).toBeNull();
  });

  it("marks a step that met an RFE after the estimate as an exception, not a miss of the normal estimate", () => {
    const rfe = [{ receivedDate: "2027-01-05" }];
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", rfeEntries: rfe })).toMatchObject({ outcome: "late", exception: true });
    const earlier = [{ receivedDate: "2026-11-01" }];
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", rfeEntries: earlier })).toMatchObject({ exception: false });
  });

  it("counts an RFE that names its form only against that form's step", () => {
    const onI140 = [{ form: "I-140", receivedDate: "2027-01-05" }];
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", rfeEntries: onI140 })).toMatchObject({ exception: false });
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", rfeEntries: [{ ...onI140[0], form: "I-485" }] })).toMatchObject({ exception: true });
  });

  it("counts a work permit's request against a TPS case's work permit, and never against the I-485 or a petition's step", () => {
    const onCard = [{ form: "I-765", receivedDate: "2027-01-05" }];
    expect(scoreEstimate({ ...shown, step: "tpsWorkPermit" }, { eadApprovalDate: "2027-04-01", rfeEntries: onCard })).toMatchObject({ exception: true });
    expect(scoreEstimate({ ...shown, step: "tpsWorkPermit" }, { eadApprovalDate: "2027-04-01", rfeEntries: [{ receivedDate: "2027-01-05" }] })).toMatchObject({ exception: false });
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", rfeEntries: onCard })).toMatchObject({ exception: false });
  });

  it("scores a family case's I-130, with a request on it set apart and one on the I-485 left alone", () => {
    const i130 = { ...shown, step: "i130" };
    expect(scoreEstimate(i130, { i130ApprovalDate: "2027-02-01" })).toMatchObject({ outcome: "inside", exception: false });
    expect(scoreEstimate(i130, { i130DenialDate: "2027-04-01", rfeEntries: [{ form: "I-130", receivedDate: "2027-01-05" }] })).toMatchObject({ outcome: "late", exception: true });
    expect(scoreEstimate(i130, { i130ApprovalDate: "2027-04-01", rfeEntries: [{ receivedDate: "2027-01-05" }] })).toMatchObject({ exception: true });
    expect(scoreEstimate(i130, { i130ApprovalDate: "2027-04-01", rfeEntries: [{ form: "I-485", receivedDate: "2027-01-05" }] })).toMatchObject({ exception: false });
  });

  it("sets apart a TPS decision that met a request on its I-821, never one on its work permit", () => {
    const tps = { ...shown, step: "tpsDecision" };
    const at = (entry: object) => scoreEstimate(tps, { i821ApprovalDate: "2027-04-01", rfeEntries: [{ receivedDate: "2027-01-05", ...entry }] });
    expect(at({ form: "I-821" })).toMatchObject({ exception: true });
    expect(at({ form: "I-765" })).toMatchObject({ exception: false });
    expect(at({})).toMatchObject({ exception: false });
  });

  it("keeps nothing for the roads whose dates the Privacy Policy limits to other uses", () => {
    for (const step of ["dacaDecision", "dacaWorkPermit", "n400Interview", "o1Decision", "optDecision", "k1Decision", "i751Interview", "h4Decision"]) expect(SCORED_STEPS).not.toContain(step);
  });

  it("treats an I-485 moved to another office after the estimate as an exception, never one moved before it", () => {
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", i485TransferDate: "2027-01-20" })).toMatchObject({ outcome: "late", exception: true });
    expect(scoreEstimate(shown, { i485ApprovalDate: "2027-04-01", i485TransferDate: "2026-11-20" })).toMatchObject({ exception: false });
    expect(scoreEstimate({ ...shown, step: "i140" }, { i140ApprovalDate: "2027-04-01", i485TransferDate: "2027-01-20" })).toMatchObject({ exception: false });
  });

  it("treats a PERM audit or an RFI as an exception", () => {
    const perm = { step: "perm", from: "2027-01-01", to: "2027-02-01", week: "2026-12-14" };
    expect(scoreEstimate(perm, { eta9089CertificationDate: "2027-06-01", liveStatus: "Audit" })).toMatchObject({ exception: true });
    expect(scoreEstimate(perm, { eta9089CertificationDate: "2027-06-01", rfiEntries: [{ receivedDate: "2027-01-02" }] })).toMatchObject({ exception: true });
    expect(scoreEstimate(perm, { eta9089CertificationDate: "2027-01-15" })).toMatchObject({ outcome: "inside", exception: false });
  });

  it("reads an audit by its letter's day once DOL's status says CERTIFIED, and leaves one before the estimate alone", () => {
    const perm = { step: "perm", from: "2027-01-01", to: "2027-02-01", week: "2026-12-14" };
    const certified = { eta9089CertificationDate: "2027-06-01", liveStatus: "CERTIFIED" };
    expect(scoreEstimate(perm, { ...certified, eta9089AuditDate: "2027-01-20" })).toMatchObject({ outcome: "late", exception: true });
    expect(scoreEstimate(perm, { ...certified, eta9089AuditDate: "2026-11-20" })).toMatchObject({ exception: false });
  });

  it("treats a certification after a denial as an exception, and a plain denial as a scored decision", () => {
    const perm = { step: "perm", from: "2027-01-01", to: "2027-02-01", week: "2026-12-14" };
    expect(scoreEstimate(perm, { eta9089DenialDate: "2027-01-20", eta9089CertificationDate: "2027-09-01" })).toMatchObject({ exception: true });
    expect(scoreEstimate(perm, { eta9089DenialDate: "2027-01-20" })).toMatchObject({ outcome: "inside", exception: false });
  });
});
