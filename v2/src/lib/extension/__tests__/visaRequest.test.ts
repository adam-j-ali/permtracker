/** What POST /api/extension/visa takes: these fields and no other, so a person's detail refuses the whole request. */
import { describe, expect, it } from "vitest";

import { parseVisaRequest } from "../visaRequest";

const p = (o: unknown) => parseVisaRequest(JSON.stringify(o));

describe("parseVisaRequest", () => {
  it("reads the three requests", () => {
    expect(p({ do: "consent", version: "2026-12-24" })).toEqual({ do: "consent", version: "2026-12-24" });
    expect(p({ do: "off", deleteSaved: true })).toEqual({ do: "off", deleteSaved: true });
    expect(p({ do: "save", status: "ready", statedOn: "2026-12-23", caseNumber: "ABC2026000001" })).toEqual({ do: "save", status: "ready", statedOn: "2026-12-23", caseNumber: "ABC2026000001" });
  });
  it("reads a note of which way the page couldn't be read, and nothing beside it", () => {
    expect(p({ do: "note", what: "layout" })).toEqual({ do: "note", what: "layout" });
    expect(p({ do: "note", what: "unknown-status" })).toEqual({ do: "note", what: "unknown-status" });
    for (const b of [{ what: "Paused By Post" }, {}, { what: "layout", status: "Paused" }]) expect(p({ do: "note", ...b })).toBeNull();
  });
  it("refuses a field outside the list, one too long, and anything that isn't text", () => {
    for (const extra of [{ passport: "X1234567" }, { surname: "DOEEE" }, { message: "Dear" }, { toString: "x" }, { caseNumber: "ABC2026000001 JANE" }, { statedOn: 20261223 }]) {
      expect(p({ do: "save", status: "ready", ...extra })).toBeNull();
    }
    expect(p({ do: "save", status: "ready", kind: "iv" })).toEqual({ do: "save", status: "ready", kind: "iv" });
    expect(p({ do: "save", status: "ready", kind: "k" })).toBeNull();
    expect(p({ do: "save" })).toBeNull();
    expect(p([])).toBeNull();
    expect(parseVisaRequest("x".repeat(2_000))).toBeNull();
    expect(parseVisaRequest("")).toBeNull();
  });
});
