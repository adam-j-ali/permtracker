import { describe, expect, it } from "vitest";

import { possibleMatch } from "./possibleMatches";

const c = (id: string, over: object = {}) => ({ _id: id, employerName: "Acme", beneficiaryIdentifier: "", ...over });

describe("whether two of a firm's cases are possibly one person's", () => {
  it("matches the same number wherever either case holds it", () => {
    expect(possibleMatch(c("a", { i140ReceiptNumber: "LIN3500000001" }), c("b", { employerName: "Other", h1bReceiptNumber: "lin3500000001" }))).toEqual({ by: "number", number: "LIN3500000001" });
    expect(possibleMatch(c("a", { caseNumber: "G-100-26045-123456" }), c("b", { eta9089CaseNumber: "G10026045123456" }))?.by).toBe("number");
    expect(possibleMatch(c("a", { caseNumber: "TBD" }), c("b", { caseNumber: "TBD" }))).toBeNull();
  });

  it("matches a full name or the firm's own ID anywhere, and initials only at the same employer", () => {
    const at = (who: string, employerName: string, id: string) => c(id, { beneficiaryIdentifier: who, employerName });
    expect(possibleMatch(at("Ana Lima", "Acme", "a"), at("ana  lima", "Other", "b"))).toEqual({ by: "person" });
    expect(possibleMatch(at("FW-204", "Acme", "a"), at("fw204", "Other", "b"))).toEqual({ by: "person" });
    expect(possibleMatch(at("J.D.", "Acme", "a"), at("JD", "acme", "b"))).toEqual({ by: "person" });
    expect(possibleMatch(at("J.D.", "Acme", "a"), at("J.D.", "Other", "b"))).toBeNull();
    expect(possibleMatch(at("J.D.", "", "a"), at("J.D.", "", "b"))).toBeNull();
    expect(possibleMatch(at("", "Acme", "a"), at("", "Acme", "b"))).toBeNull();
  });

  it("never matches the sample case or a family the person already linked", () => {
    const who = { beneficiaryIdentifier: "Ana Lima" };
    expect(possibleMatch(c("a", who), c("b", { ...who, isSample: true }))).toBeNull();
    expect(possibleMatch(c("a", who), c("b", { ...who, householdOf: "a" }))).toBeNull();
    expect(possibleMatch(c("b", { ...who, householdOf: "a" }), c("d", { ...who, householdOf: "a" }))).toBeNull();
  });
});
