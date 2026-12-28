import { describe, expect, it } from "vitest";

import { receiptHeadline } from "@/lib/emailHeadlines";
import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";

const said = (to: string, form: string | null = "I-140") => receiptHeadline(form, "Case Was Received", to);

describe("what a receipt's email says in large type", () => {
  it("never calls a notice of intent a decision, whatever group it's in", () => {
    const intents = USCIS_STATUS_GROUPS.flatMap((g) => g.titles).filter((t) => /\bintent to\b/i.test(t));
    expect(intents.length).toBeGreaterThan(3);
    for (const t of intents) expect(said(t), t).toMatch(/^USCIS sent a notice of intent to /);
  });

  it("says a verdict only for a status that is one", () => {
    expect(said("Case Approval Was Revoked")).toBe("USCIS revoked your I-140");
    expect(said("Case Was Approved")).toBe("USCIS approved your I-140");
    expect(said("TPS Country Designation Terminated by FRN", "I-821")).toBe("Your I-821 moved at USCIS");
  });
});
