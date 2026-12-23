import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { FEE_GROUPS } from "@/lib/filingFees";
import { FEE_SCHEDULE } from "@/lib/perm";
import { FORM_FACTS } from "@/lib/uscisFormFacts";

const rows = FEE_GROUPS.flatMap((g) => g.rows);

describe("the USCIS filing fees page", () => {
  it("lists every form whose fee is on record, once", () => {
    const withFee = Object.entries(FORM_FACTS).filter(([, f]) => f.fee).map(([form]) => form);
    expect(rows.map((r) => r.form).sort()).toEqual([...withFee, "I-589", "I-907"].sort());
  });

  it("carries USCIS's schedule and a read day on every row, and the record's own figures", () => {
    for (const r of rows) {
      expect(r.source, r.form).toMatch(/^https:\/\/www\.uscis\.gov\/g-1055/);
      expect(r.read, r.form).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(r.lines.length, r.form).toBeGreaterThan(0);
      // The page puts one general fee on the form's own line.
      expect(r.lines.filter((l) => !l.what).length, r.form).toBeLessThanOrEqual(1);
    }
    expect(rows.find((r) => r.form === "I-485")!.lines[0]).toEqual({ paper: FEE_SCHEDULE.i485Adult, online: FEE_SCHEDULE.i485AdultOnline });
  });

  it("types no dollar figure of its own", () => {
    for (const file of ["src/lib/filingFees.ts", "src/app/(site)/(public)/uscis-filing-fees/page.tsx"]) {
      expect(readFileSync(file, "utf8"), file).not.toMatch(/\$\d|(?:paper|online): \d/);
    }
  });
});
