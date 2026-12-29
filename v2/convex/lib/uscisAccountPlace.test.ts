import { describe, expect, it } from "vitest";

import { placeRead } from "./uscisAccountPlace";
import { cleanRead } from "./uscisAccountReads";

// Receipt numbers are the site's own examples, never a real case.

describe("placeRead", () => {
  const R = "IOE0000000000";
  const read = (form: string) => cleanRead({ receipt: R, form, receivedOn: "2026-03-01", updates: [] })!;
  // The person's own road (marked by the server, convex/myRoad.ts), at the I-485 unless a test says otherwise.
  const own = (id: string, more: Record<string, unknown> = {}) => ({ _id: id, caseStatus: "i485", ownRoad: true, ...more });
  const ALL_OPEN = { tps: true, daca: true, n400: true, o1: true, opt: true, i751: true, h4: true, k1: true, other: true };

  it("finds the case that already holds the receipt in any receipt field, whatever its spacing", () => {
    expect(placeRead(read("I-485"), [own("a"), { _id: "b", caseStatus: "i485", eadReceiptNumber: "ioe-000-000-0000" }])).toEqual({ kind: "held", caseId: "b" });
    // A family case's I-130, a case kept for someone else included: the receipt itself says which case it is.
    expect(placeRead(read("I-130"), [{ _id: "f", caseStatus: "i130", caseBasis: "family", i130ReceiptNumber: R }])).toEqual({ kind: "held", caseId: "f" });
    expect(placeRead(read("N-400"), [{ _id: "n", caseStatus: "i485", caseBasis: "n400", n400ReceiptNumber: R }])).toEqual({ kind: "held", caseId: "n" });
  });

  it("fills only the person's own case, on a road and step that file the form, and only empty fields", () => {
    expect(placeRead(read("I-485"), [own("a")])).toEqual({ kind: "fill", caseId: "a", fields: { i485ReceiptNumber: R, i485ReceiptDate: "2026-03-01" } });
    expect(placeRead(read("I-485"), [own("a", { i485ReceiptDate: "2026-02-28" })])).toEqual({ kind: "fill", caseId: "a", fields: { i485ReceiptNumber: R } });
    expect(placeRead(read("I-485"), [own("a", { i485ReceiptNumber: "EAC3512345678" })]).kind).toBe("none");
    // Filed beside the I-140 (concurrent filing).
    expect(placeRead(read("I-485"), [own("a", { caseStatus: "i140" })]).kind).toBe("fill");
    // The sample, a closed case and a family member's case are never candidates.
    const others = [own("s", { isSample: true }), own("c", { caseStatus: "closed" }), own("h", { ownRoad: undefined, ownCase: true, householdRole: "spouse" })];
    expect(placeRead(read("I-485"), [own("a"), ...others])).toMatchObject({ kind: "fill", caseId: "a" });
  });

  it("never takes a lone open case as proof of whose receipt it is", () => {
    // A case nothing marks as the person's own may be kept for someone else.
    expect(placeRead(read("I-485"), [{ _id: "a", caseStatus: "i485" }]).kind).toBe("none");
    // Two of the person's own cases that could both take it: neither is guessed at.
    expect(placeRead(read("I-485"), [own("a"), own("b", { ownRoad: undefined, ownCase: true })]).kind).toBe("none");
  });

  it("needs a road and a step that file the form", () => {
    // PERM still under way: no I-485, work permit or travel document for this case yet.
    for (const form of ["I-485", "I-765", "I-131"]) expect(placeRead(read(form), [own("a", { caseStatus: "pwd" })]).kind, form).toBe("none");
    // A case at a consulate files no I-485.
    expect(placeRead(read("I-485"), [own("a", { greenCardPath: "consular" })]).kind).toBe("none");
    // The petition: a job road from the ETA 9089 on, never before, never a family road.
    expect(placeRead(read("I-140"), [own("a", { caseStatus: "eta9089" })])).toMatchObject({ kind: "fill", fields: { i140ReceiptNumber: R, i140ReceiptDate: "2026-03-01" } });
    expect(placeRead(read("I-140"), [own("a", { caseStatus: "recruitment" })]).kind).toBe("none");
    expect(placeRead(read("I-140"), [own("a", { caseBasis: "family", caseStatus: "i130" })]).kind).toBe("none");
    // The I-130: a family road's alone.
    expect(placeRead(read("I-130"), [own("a", { caseBasis: "family", caseStatus: "i130" })])).toMatchObject({ kind: "fill", fields: { i130ReceiptNumber: R, i130ReceiptDate: "2026-03-01" } });
    expect(placeRead(read("I-130"), [own("a")]).kind).toBe("none");
  });

  it("keeps Supplement J apart from the I-485 it goes with", () => {
    expect(placeRead(read("I-485J"), [own("a", { caseStatus: "pwd" })]).kind).toBe("none");
    expect(placeRead(read("I-485J"), [own("a")]).kind).toBe("none");
  });

  it("puts each road's own form on that road alone, while its switch is on", () => {
    const road = (basis: string) => own(basis, { caseBasis: basis });
    expect(placeRead(read("I-821"), [road("tps")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { i821ReceiptNumber: R } });
    expect(placeRead(read("I-765"), [road("tps")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { eadReceiptNumber: R } });
    expect(placeRead(read("I-821D"), [road("daca")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { i821dReceiptNumber: R } });
    expect(placeRead(read("N-400"), [road("n400")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { n400ReceiptNumber: R } });
    expect(placeRead(read("I-129"), [road("o1")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { o1ReceiptNumber: R } });
    expect(placeRead(read("I-765"), [road("opt")], ALL_OPEN)).toMatchObject({ kind: "fill", fields: { optReceiptNumber: R } });
    // Never across roads.
    expect(placeRead(read("I-485"), [road("tps")], ALL_OPEN).kind).toBe("none");
    expect(placeRead(read("N-400"), [own("a")], ALL_OPEN).kind).toBe("none");
    expect(placeRead(read("I-129"), [own("a")], ALL_OPEN).kind).toBe("none");
    // A road whose switch is off takes nothing.
    expect(placeRead(read("N-400"), [road("n400")]).kind).toBe("none");
    expect(placeRead(read("I-765"), [road("tps")]).kind).toBe("none");
  });
});
