/**
 * Every outcome a step can reach is on the road: a PERM denial stops it unless a reconsideration or a BALCA appeal is
 * under way, an I-140 denial stops it, and RFIs and RFEs show on the steps they belong to, with their answers.
 */
import { describe, expect, it } from "vitest";
import { caseRoadView } from "../caseRoadView";

const labels = (c: Record<string, unknown>, id: string) =>
  caseRoadView({ caseStatus: "eta9089", ...c } as never).find((s) => s.id === id)!.events.map((e) => e.label);
const state = (c: Record<string, unknown>, id: string) => caseRoadView({ caseStatus: "eta9089", ...c } as never).find((s) => s.id === id)!.state;

describe("the road shows every outcome a step can reach", () => {
  it("stops at PERM on a denial with nothing after it", () => {
    expect(state({ eta9089FilingDate: "2026-01-10", eta9089DenialDate: "2026-08-01" }, "perm")).toBe("stopped");
    expect(labels({ eta9089FilingDate: "2026-01-10", eta9089DenialDate: "2026-08-01" }, "perm")).toContain("PERM denied");
  });

  it("keeps PERM open while a reconsideration or a BALCA appeal is under way", () => {
    const c = { eta9089FilingDate: "2026-01-10", eta9089DenialDate: "2026-08-01", eta9089ReconsiderationDate: "2026-08-20" };
    expect(state(c, "perm")).not.toBe("stopped");
    expect(labels(c, "perm")).toEqual(["PERM filed", "PERM denied", "Reconsideration asked"]);
    expect(labels({ ...c, eta9089ReconsiderationDeniedDate: "2026-10-01", eta9089BalcaRequestDate: "2026-10-20" }, "perm")).toContain("BALCA appeal filed");
  });

  it("shows DOL's RFI on PERM, with the answer", () => {
    const c = { eta9089FilingDate: "2026-01-10", rfiEntries: [{ id: "a", receivedDate: "2026-03-01", responseDueDate: "2026-03-31", responseSubmittedDate: "2026-03-20", createdAt: 1 }] };
    expect(labels(c, "perm")).toEqual(["PERM filed", "RFI received", "RFI answered"]);
  });

  it("stops at the I-140 on a denial, and puts an RFE on the USCIS step it falls in", () => {
    const denied = { caseStatus: "closed", eta9089CertificationDate: "2026-01-10", i140FilingDate: "2026-02-01", i140DenialDate: "2026-06-01" };
    expect(state(denied, "i140")).toBe("stopped");
    const rfe = { eta9089CertificationDate: "2026-01-10", i140FilingDate: "2026-02-01", rfeEntries: [{ id: "r", receivedDate: "2026-04-01", responseDueDate: "2026-06-25", createdAt: 1 }] };
    expect(labels(rfe, "i140")).toEqual(["I-140 filed", "RFE received"]);
    const later = { ...rfe, i140ApprovalDate: "2026-07-01", i485FilingDate: "2026-08-01", rfeEntries: [{ id: "r2", receivedDate: "2026-11-01", responseDueDate: "2027-01-25", createdAt: 1 }] };
    expect(caseRoadView({ caseStatus: "i485", ...later } as never).find((s) => s.id === "i485")!.events.map((e) => e.label)).toContain("RFE received");
  });

  it("puts an RFE that names its form on that form's step, whatever its date", () => {
    // Filed together: an I-140 RFE after the I-485's filing stays on the I-140; an I-485 one is the I-485's.
    const together = { caseStatus: "i485", eta9089CertificationDate: "2026-01-10", i140FilingDate: "2026-02-01", i485FilingDate: "2026-02-01" };
    const entry = (form: string) => ({ id: form, form, receivedDate: "2026-04-01", responseDueDate: "2026-06-25", createdAt: 1 });
    const road = (form: string) => caseRoadView({ ...together, rfeEntries: [entry(form)] } as never);
    const events = (form: string, id: string) => road(form).find((s) => s.id === id)!.events.map((e) => e.label);
    expect([events("I-140", "i140"), events("I-140", "i485")]).toEqual([["I-140 filed", "RFE received"], ["I-485 filed"]]);
    expect([events("I-485", "i140"), events("I-485", "i485")]).toEqual([["I-140 filed"], ["I-485 filed", "RFE received"]]);
  });
});
