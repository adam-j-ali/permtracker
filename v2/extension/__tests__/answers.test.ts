import { describe, expect, it } from "vitest";

import { decodeReceipt } from "../../src/lib/uscis/receipt";
import {
  blockView,
  bulletinView,
  caseView,
  moved,
  parseBlock,
  parseBulletin,
  parseCase,
  receiptView,
} from "../src/answers";

const meta = (url: string, asOf: string | null = "2026-11-28") => ({ source: "DOL", asOf, url });

describe("a DOL case", () => {
  const raw = {
    caseNumber: "G-100-26045-123456",
    program: "perm",
    programName: "PERM",
    status: "CERTIFIED",
    isFinal: true,
    filingDate: "2026-02-14",
    employer: "Acme Corp",
    jobTitle: "Data Engineer",
    statusCheckedOn: "2026-11-28",
    decision: { status: "CERTIFIED", decisionDate: "2026-10-01" },
  };

  it("refuses an answer missing what it renders", () => {
    expect(parseCase({ ...raw, program: "other" })).toBeNull();
    expect(parseCase({ ...raw, isFinal: "yes" })).toBeNull();
    expect(parseCase(null)).toBeNull();
  });

  it("shows the status in the site's words and colour, with the step after a certification and the case page", () => {
    const v = caseView(parseCase(raw)!, meta("https://permtracker.app/perm-case-status?case=G-100-26045-123456"));
    expect(v.status).toEqual({ text: "Certified", tint: "good" });
    expect(v.rows).toContainEqual({ label: "Decided", value: "Oct 1, 2026" });
    expect(v.next?.title).toMatch(/I-140/);
    expect(v.links[0]).toEqual({ href: "https://permtracker.app/perm-case-status?case=G-100-26045-123456", text: "See the case page" });
    expect(v.asOf).toBe("DOL's status as of Nov 28, 2026");
    // A decided case has nothing left to watch.
    expect(v.watch).toBeUndefined();
  });

  it("offers a watch on a case still waiting, coloured as waiting", () => {
    const v = caseView(parseCase({ ...raw, status: "ANALYST REVIEW", isFinal: false, decision: null })!, meta("https://permtracker.app/x"));
    expect(v.status?.tint).toBe("wait");
    expect(v.watch).toEqual({ kind: "case", number: "G-100-26045-123456" });
  });
});

describe("a receipt and its block", () => {
  const block = {
    block: "IOE09123",
    forms: [
      { form: "I-765", counted: 300, groups: { approved: { share: 0.6 }, waiting: { share: 0.3 } } },
      { form: "I-485", counted: 812, groups: { approved: { share: 0.12 }, waiting: { share: 0.74 } } },
    ],
  };

  it("lists the block's most counted forms first, with shares in the site's format", () => {
    const b = parseBlock(block)!;
    const v = blockView(b, meta("https://permtracker.app/uscis-receipt-blocks/IOE09123"));
    expect(v.rows[0]).toEqual({ label: "I-485", value: "12% approved", note: "74% waiting, of 812 checked" });
    expect(parseBlock({ ...block, forms: [{ form: "I-485", counted: 1, groups: {} }] })).toBeNull();
  });

  it("reads a typed receipt from its number and links its own status to the receipt page", () => {
    const decoded = decodeReceipt("IOE0912345678")!;
    const v = receiptView(decoded, { data: parseBlock(block)!, meta: meta("https://permtracker.app/uscis-receipt-blocks/IOE09123") });
    expect(v.links[0]).toEqual({ href: "https://permtracker.app/uscis-case-status?receipt=IOE0912345678", text: "See its last status" });
    expect(v.rows.map((r) => r.label)).toContain("I-485 in IOE09123");
    expect(v.watch).toEqual({ kind: "receipt", number: "IOE0912345678" });
    // A paper receipt says its fiscal year and day, and has no block.
    const paper = receiptView(decodeReceipt("EAC2112345678")!, null);
    expect(paper.rows).toContainEqual({ label: "Received", value: "Fiscal year 2021, day 123" });
    expect(paper.links).toHaveLength(1);
  });
});

describe("a visa bulletin line", () => {
  const raw = {
    category: "EB2",
    country: "india",
    name: "EB-2, India",
    month: "2026-12",
    finalAction: "01FEB13",
    datesForFiling: "C",
    previous: { month: "2026-11", finalAction: "15JAN13", datesForFiling: "C" },
  };

  it("says each cell as the bulletin pages do, and how it moved", () => {
    const v = bulletinView(parseBulletin(raw)!, meta("https://permtracker.app/visa-bulletin/categories/eb2-india", "2026-12-01"));
    expect(v.rows[0]).toEqual({ label: "Final action date", value: "Feb 1, 2013", note: "moved ahead 17 days" });
    expect(v.rows[1]).toEqual({ label: "Dates for filing", value: "Current", note: "no change" });
    expect(v.asOf).toBe("The December 2026 bulletin");
  });

  it("says a move it can't measure plainly", () => {
    expect(moved("01FEB13", "U")).toBe("was Unavailable");
    expect(moved("15JAN13", "01FEB13")).toBe("moved back 17 days");
    expect(moved(null, "01FEB13")).toBeNull();
  });
});
