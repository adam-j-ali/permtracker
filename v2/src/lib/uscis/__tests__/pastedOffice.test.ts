import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PASTE_OFFICE_SAVE, pastedOffices, pastedSaves } from "@/lib/uscis/pastedOffice";

// A pasted receipt detail, in the shape the extension reads it (src/lib/uscis/__tests__/scrub.test.ts): invented,
// with a person's details beside it that must never come through. The receipt is from the IOE00000000xx family.
const R = "IOE0000000000";
const INFO = (location: string, more: Record<string, unknown> = {}) =>
  JSON.stringify({
    data: {
      receipt_details: {
        receipt_number: R,
        form: "I-485",
        location,
        subtype: "147-C3",
        receipt_date: "Wed, 15 Jan 2025 00:00:00 GMT",
        applicant_name: "EXAMPLE, JANE",
        mailing_address: "123 Main Street Springfield",
        ...more,
      },
    },
  });

describe("the office a pasted receipt detail names", () => {
  it("reads the office, the form and the receipt, and nothing else the paste holds", () => {
    const found = pastedOffices(INFO("NBC"));
    expect(found).toEqual([{ receipt: R, masked: "IOE••••••0000", form: "I-485", office: "NBC" }]);
    expect(JSON.stringify(found)).not.toMatch(/JANE|EXAMPLE|Main Street|147-C3/);
  });

  it("finds no office in anything else: an office the list doesn't hold, one under a person's label, a case status, text", () => {
    // USCIS writes its directorates there too.
    expect(pastedOffices(INFO("FOD"))).toEqual([]);
    // A location under a label that names a person never passes the allowlist.
    expect(pastedOffices(JSON.stringify({ applicant: { receipt_number: R, form: "I-485", location: "NBC" } }))).toEqual([]);
    // A case status's jurisdiction is the updates' business, never "your case is at".
    expect(pastedOffices(JSON.stringify({ data: { receiptNumber: R, formType: "I-485", jurisdiction: "NBC" } }))).toEqual([]);
    expect(pastedOffices("I-485  FTA0  06/01/2026")).toEqual([]);
    expect(pastedOffices('{"data": {"receipt_details": ')).toEqual([]);
    expect(pastedOffices("")).toEqual([]);
  });
});

describe("what Save to my case carries from a pasted receipt detail", () => {
  it("carries the office only while saving it is on", () => {
    expect(pastedSaves(INFO("NBC"), false).some((r) => "office" in r)).toBe(false);
    expect(pastedSaves(INFO("NBC"), true)).toEqual([
      { receipt: R, form: "I-485", status: null, receivedOn: "2025-01-15", updates: [], office: "NBC" },
    ]);
    // No office the list holds: nothing to carry.
    expect(pastedSaves(INFO("FOD"), true).some((r) => r.office)).toBe(false);
  });

  it("is on only once the Privacy Policy's line on saving a paste names the office", () => {
    const privacy = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8");
    const start = privacy.indexOf("If you're signed in and press Save to my case");
    expect(start).toBeGreaterThan(-1);
    const line = privacy.slice(start, privacy.indexOf("</KeepWhole>", start));
    expect(/office/i.test(line)).toBe(PASTE_OFFICE_SAVE);
  });
});
