import { describe, expect, it } from "vitest";

import { readVisaStatus, readVisaStatusDay, VISA_STATUSES, visaStatus, visaStatusesFor, visaStatusWords } from "./visaStatus";

describe("reading State's words for a visa status", () => {
  it("reads every status as State prints it, whatever its case and spacing", () => {
    for (const s of VISA_STATUSES) {
      expect(readVisaStatus(s.label)).toBe(s.key);
      expect(readVisaStatus(`  ${s.label.toUpperCase()} `)).toBe(s.key);
    }
  });

  it("never reads a status out of a sentence that only mentions one", () => {
    expect(readVisaStatus("Your case is not Ready")).toBeNull();
    expect(readVisaStatus("Refused entry last year")).toBeNull();
    expect(readVisaStatus("")).toBeNull();
    expect(readVisaStatus(null)).toBeNull();
  });

  it("reads State's day, and refuses one that isn't real", () => {
    expect(readVisaStatusDay("03-Dec-2026")).toBe("2026-12-03");
    expect(readVisaStatusDay("3-DEC-2026")).toBe("2026-12-03");
    expect(readVisaStatusDay("31-Feb-2026")).toBeNull();
    expect(readVisaStatusDay("12/03/2026")).toBeNull();
    expect(readVisaStatusDay("03-Foo-2026")).toBeNull();
  });
});

describe("what each status says", () => {
  it("lists the ten both embassies print for an immigrant visa, and In Transit", () => {
    expect(visaStatusesFor("iv").map((s) => s.label)).toEqual([
      "Application Receipt Pending", "At NVC", "In Transit", "Ready", "Administrative Processing", "Refused", "Issued",
      "Returned to NVC", "Transfer in Progress", "Expiring Soon", "Expired",
    ]);
  });

  it("lists the five the embassy in Japan prints for every other visa", () => {
    expect(visaStatusesFor("niv").map((s) => s.label)).toEqual([
      "Application Receipt Pending", "Application Received", "Administrative Processing", "Refused", "Issued",
    ]);
  });

  it("only calls a case over when State is done with it: a refusal can still be approved", () => {
    expect(VISA_STATUSES.filter((s) => s.final).map((s) => s.key)).toEqual(["issued", "expired"]);
    expect(visaStatus("refused")?.tone).toBe("act");
  });

  it("gives no words for a status that kind of visa never shows", () => {
    expect(visaStatusWords("at-nvc", "niv")).toBeNull();
    expect(visaStatusWords("received", "iv")).toBeNull();
    expect(visaStatusWords("nonsense", "iv")).toBeNull();
  });
});
