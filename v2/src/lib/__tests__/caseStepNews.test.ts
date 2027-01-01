import { I485_KINDS_LINE } from "@/lib/i485Kinds";
import { describe, expect, it } from "vitest";

import { inquiryAsks, stepInquiry, type InquiryAsk, type PostedCutoffs, type StepNews } from "../caseInquiry";
import { stepNewsLines } from "../caseStepNews";

/** What changed lately for a saved case's own step: only when it's about this case, worded for the person or a client. */

const TODAY = "2026-12-22";
const ASK: InquiryAsk = { step: "i485", form: "I-485", category: "131A", office: "FOD", receipt: "2026-03-01" };
const got = (news: StepNews, offices = ["FOD"]): PostedCutoffs => ({
  ok: true,
  published: "2026-12-15",
  posted: true,
  rows: offices.map((office) => ({ office, officeLabel: office, requestDate: "2025-03-05" })),
  news,
});
const lines = (news: StepNews, ask: InquiryAsk = ASK, whose: "your" | "this" = "your") =>
  stepNewsLines(stepInquiry(ask, got(news), TODAY)!, whose).map((l) => [l.key, l.segments.map((s) => s.text).join("")]);

describe("stepNewsLines", () => {
  it("says a posted time that moved, with both figures and the posting's day", () => {
    const moved = { was: "2026-11-10", rows: [{ office: "FOD", label: "All Field Offices", before: 9.5, now: 11 }] };
    expect(lines({ moved })).toEqual([["moved", "USCIS's posted time for your I-485 went up from 9.5 to 11 months in the December 15, 2026 posting."]]);
    expect(lines({ moved: { ...moved, rows: [{ ...moved.rows[0]!, before: 11, now: 9.5 }] } }, ASK, "this")[0]![1]).toContain("this I-485 went down from 11 to 9.5 months");
  });

  it("names each office when a case could sit in either, and marks them for the privacy mask", () => {
    const moved = { was: "2026-11-10", rows: [{ office: "FOD", label: null, before: 9.5, now: 11 }, { office: "SCD", label: "Service Center Operations", before: 47, now: 47.5 }] };
    const s = stepInquiry({ ...ASK, office: null }, got({ moved }, ["FOD", "SCD"]), TODAY)!;
    const [line] = stepNewsLines(s, "this");
    expect(line!.segments.map((x) => x.text).join("")).toBe(
      "USCIS's posted time for this I-485 went up from 9.5 to 11 months at a field office, and up from 47 to 47.5 months at Service Center Operations in the December 15, 2026 posting.",
    );
    expect(line!.segments.filter((x) => x.private)).toHaveLength(2);
  });

  it("names the office when only one of the two a case could sit at moved", () => {
    const moved = { was: "2026-11-10", rows: [{ office: "FOD", label: null, before: 9.5, now: 11 }] };
    const s = stepInquiry({ ...ASK, office: null }, got({ moved }, ["FOD", "SCD"]), TODAY)!;
    expect(stepNewsLines(s, "your")[0]!.segments.map((x) => x.text).join("")).toBe(
      "USCIS's posted time for your I-485 went up from 9.5 to 11 months at a field office in the December 15, 2026 posting.",
    );
  });

  it("says the share waiting over a year only to a case that has waited over a year", () => {
    const over = { open: 100_000, overYear: 23_000, share: 0.23, through: "2025-11" };
    expect(lines({ over })).toEqual([]);
    expect(lines({ over }, { ...ASK, receipt: "2025-12-22" })).toEqual([]);
    expect(lines({ over }, { ...ASK, receipt: "2025-12-21" })).toEqual([
      ["over", `Your I-485 has waited over a year. So have 23% of the I-485s with IOE numbers open now. ${I485_KINDS_LINE}`],
    ]);
  });

  it("gives a pending I-130's saved field office its pace, and says why it moved there", () => {
    const [ask] = inquiryAsks({ caseBasis: "family", familyCategory: "IR", i130FilingDate: "2026-03-01", i485FieldOffice: "HAR" }, TODAY);
    expect(ask).toMatchObject({ step: "i130", office: null, fieldOffice: "HAR" });
    const s = stepInquiry(ask!, got({ office: { code: "HAR", fy: 2026, quarter: 3, decided: 512, pending: 4100, share: 0.125 } }), TODAY)!;
    const [line] = stepNewsLines(s, "this");
    expect(line!.segments.map((x) => x.text).join("")).toBe("The Hartford field office decided 512 I-130s in Apr to Jun 2026 and had 4,100 waiting at the end.");
    expect(line!.segments[0]!.private).toBe(true);
    expect(line!.links!.map((l) => l.href)).toEqual(["/i485-by-field-office/hartford-connecticut#i130", "/uscis-processing-times/i-130#moved-to-field-office"]);
  });

  it("sends no field office for an I-130 with none saved, or one at a service center", () => {
    for (const i485FieldOffice of [undefined, "NSC"]) {
      expect(inquiryAsks({ caseBasis: "family", familyCategory: "IR", i130FilingDate: "2026-03-01", i485FieldOffice }, TODAY)[0]).not.toHaveProperty("fieldOffice");
    }
  });

  it("sets this week's approvals against last week's, and says nothing with nothing to say", () => {
    expect(lines({ week: { now: 7067, before: 8849, through: "2026-12-21" } })[0]![1]).toBe(
      "In the 7 days to December 21, 2026, the receipts we check showed 7,067 I-485s approved, 20% fewer than the 7 days before (8,849).",
    );
    expect(lines({ moved: null, over: null, week: null, office: null })).toEqual([]);
    expect(stepNewsLines({ step: "i485", form: "I-485", kind: "unreadable" }, "your")).toEqual([]);
  });
});
