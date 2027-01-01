import { describe, expect, it } from "vitest";

import { cutoffsFrom, inquiryAsks, inquirySentence, stepInquiry, type InquiryAsk, type PostedCutoffs } from "../caseInquiry";
import { inquiryHref } from "@/lib/inquiryHref";
import type { UscisPosted } from "../uscisPosted";

/**
 * Whether a saved case's pending USCIS steps can be asked about yet: which posting each step reads (its form, USCIS's
 * category and office), the answer from USCIS's own cutoff (src/lib/uscisInquiry.ts), and the words each answer shows.
 * Dates are calendar days: nothing reads a clock.
 */

const TODAY = "2026-12-13";
const PUBLISHED = "2026-12-09";

describe("inquiryAsks: the posting each pending step reads", () => {
  it("reads an I-140's row by its category, at whatever office USCIS posts it", () => {
    // Arrange
    const c = { ebCategory: "EB-2", i140ReceiptDate: "2026-02-10", i140FilingDate: "2026-02-08" };
    // Act
    const asks = inquiryAsks(c, TODAY);
    // Assert: the receipt date wins over the filing date.
    expect(asks).toEqual([{ step: "i140", form: "I-140", category: "136A-E21", office: null, receipt: "2026-02-10" }]);
  });

  it("names each employment category's own posted row", () => {
    const row = (ebCategory: string) => inquiryAsks({ ebCategory, i140FilingDate: "2026-02-08" }, TODAY)[0]?.category ?? null;
    expect(row("EB-1A")).toBe("136A-E11");
    expect(row("EB-1B")).toBe("136A-E12");
    expect(row("EB-1C")).toBe("136A-E13");
    expect(row("EB-2")).toBe("136A-E21");
    expect(row("EB-2-NIW")).toBe("136A-NIW");
    expect(row("EB-3-professional")).toBe("136A-E31");
    expect(row("EB-3-skilled")).toBe("136A-E31");
    expect(row("EB-3-other")).toBe("136A-EW3");
  });

  it("reads the older coarse category only where it holds one posted row", () => {
    const row = (i140Category: string) => inquiryAsks({ i140Category, i140FilingDate: "2026-02-08" }, TODAY)[0]?.category ?? null;
    expect(row("EB-2")).toBe("136A-E21");
    expect(row("EB-2-NIW")).toBe("136A-NIW");
    // EB-1 is three rows (E11, E12, E13) and EB-3 two (E31, EW3), with times years apart.
    expect(row("EB-1")).toBeNull();
    expect(row("EB-3")).toBeNull();
  });

  it("reads a K-1's I-485 as the family-based one it is, at its field office, and asks nothing for a road with none", () => {
    const k1 = { caseBasis: "k1", i485ReceiptDate: "2026-02-10" };
    expect(inquiryAsks({ ...k1, i485FieldOffice: "ATL" }, TODAY).filter((a) => a.step === "i485")).toEqual([
      { step: "i485", form: "I-485", category: "131A-FAM", office: "ATL", receipt: "2026-02-10" },
    ]);
    expect(inquiryAsks(k1, TODAY).filter((a) => a.step === "i485")).toEqual([]);
    expect(inquiryAsks({ ...k1, caseBasis: "i751" }, TODAY).filter((a) => a.step === "i485")).toEqual([]);
  });

  it("leaves out an I-360, whose four posted categories the case can't tell apart", () => {
    expect(inquiryAsks({ ebCategory: "EB-4", i140FilingDate: "2026-02-08" }, TODAY)).toEqual([]);
  });

  it("reads an EB-5 petition by the form USCIS's record files its receipt under", () => {
    const eb5 = (form?: string) =>
      inquiryAsks({ ebCategory: "EB-5", i140FilingDate: "2025-02-08", receiptChecks: form ? { i140ReceiptNumber: { receipt: "IOE0000000001", checkedAt: 1, form } } : undefined }, TODAY);
    expect(eb5("I-526E")).toEqual([{ step: "i140", form: "I-526E", category: "526IP", office: null, receipt: "2025-02-08" }]);
    expect(eb5("I-526")).toEqual([{ step: "i140", form: "I-526", category: "133IP", office: null, receipt: "2025-02-08" }]);
    expect(eb5()).toEqual([]);
  });

  it("still asks about an EB-5 petition someone marked premium, which it can't have", () => {
    const c = { ebCategory: "EB-5", i140FilingDate: "2025-02-08", receiptChecks: { i140ReceiptNumber: { receipt: "IOE0000000001", checkedAt: 1, form: "I-526E" } } };
    expect(inquiryAsks({ ...c, i140PremiumProcessing: true }, TODAY)).toMatchObject([{ step: "i140", form: "I-526E" }]);
  });

  it("leaves out a premium I-140: it runs on its own clock, not the posted time", () => {
    expect(inquiryAsks({ ebCategory: "EB-2", i140FilingDate: "2026-02-08", i140PremiumProcessing: true }, TODAY)).toEqual([]);
  });

  it("reads a family petition by its category", () => {
    const row = (familyCategory: string) => inquiryAsks({ caseBasis: "family", familyCategory, i130FilingDate: "2024-05-01" }, TODAY)[0];
    expect(row("IR")).toMatchObject({ step: "i130", form: "I-130", category: "134A-IR", office: null, receipt: "2024-05-01" });
    expect(row("F1")?.category).toBe("134B-F11");
    expect(row("F2A")?.category).toBe("134A-F21");
    expect(row("F2B")?.category).toBe("134B-F24");
    expect(row("F3")?.category).toBe("134B-F31");
    expect(row("F4")?.category).toBe("134B-F41");
    expect(inquiryAsks({ caseBasis: "family", i130FilingDate: "2024-05-01" }, TODAY)).toEqual([]);
  });

  it("asks about an employment I-485 at its own field office, or at Service Center Operations for a center", () => {
    const i485 = (i485FieldOffice?: string) => inquiryAsks({ ebCategory: "EB-2", i140ApprovalDate: "2025-01-01", i485FilingDate: "2025-06-01", i485FieldOffice }, TODAY);
    expect(i485("HAR")).toEqual([{ step: "i485", form: "I-485", category: "131A", office: "HAR", receipt: "2025-06-01" }]);
    expect(i485("SSC")[0]?.office).toBe("SCD");
    // No office saved, or the National Benefits Center, which hands cases on: every office USCIS posts the row under.
    expect(i485()[0]?.office).toBeNull();
    expect(i485("NBC")[0]?.office).toBeNull();
  });

  it("reads a family I-485 at its own field office, and leaves it out with none saved", () => {
    const fam = { caseBasis: "family", familyCategory: "IR", i130ApprovalDate: "2025-01-01", i485FilingDate: "2025-06-01" };
    expect(inquiryAsks({ ...fam, i485FieldOffice: "HAR" }, TODAY)).toEqual([{ step: "i485", form: "I-485", category: "131A-FAM", office: "HAR", receipt: "2025-06-01" }]);
    expect(inquiryAsks(fam, TODAY)).toEqual([]);
  });

  it("reads an asylee's I-485 as based on a grant of asylum", () => {
    const c = { caseBasis: "asylum", asylumDecisionDate: "2024-01-01", i485FilingDate: "2025-06-01" };
    expect(inquiryAsks(c, TODAY)).toEqual([{ step: "i485", form: "I-485", category: "131B", office: null, receipt: "2025-06-01" }]);
    expect(inquiryAsks({ ...c, i485FieldOffice: "HAR" }, TODAY)[0]?.office).toBe("HAR");
  });

  it("reads the work permit and the travel document filed with an I-485 by their own filing days", () => {
    const c = { ebCategory: "EB-3-professional", i140ApprovalDate: "2025-01-01", i485FilingDate: "2025-06-01", eadFilingDate: "2025-06-02", apFilingDate: "2025-06-03" };
    expect(inquiryAsks(c, TODAY)).toEqual([
      { step: "i485", form: "I-485", category: "131A", office: null, receipt: "2025-06-01" },
      { step: "ead", form: "I-765", category: "147-C9", office: null, receipt: "2025-06-02" },
      { step: "ap", form: "I-131", category: "141B-OTH", office: null, receipt: "2025-06-03" },
    ]);
  });

  it("gives an I-589 no line until USCIS's own rule for asking about one is read, at an asylum office or in court", () => {
    const c = { caseBasis: "asylum", i589FilingDate: "2026-01-05", asylumOffice: "newark" };
    // Its work permit is category (c)(8): the (c)(9) posting is never asked for it.
    expect(inquiryAsks({ ...c, eadFilingDate: "2026-07-05" }, TODAY)).toEqual([]);
    // Nor is the posting for a travel document asked for with an I-485.
    expect(inquiryAsks({ ...c, apFilingDate: "2026-07-05" }, TODAY)).toEqual([]);
    expect(inquiryAsks(c, TODAY)).toEqual([]);
    expect(inquiryAsks({ caseBasis: "asylum", i589FilingDate: "2026-01-05", immigrationCourt: "newark" }, TODAY)).toEqual([]);
  });

  it("shows nothing for a decided step, a step with no receipt date, or one received after today", () => {
    expect(inquiryAsks({ ebCategory: "EB-2", i140FilingDate: "2026-02-08", i140ApprovalDate: "2026-05-01" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ebCategory: "EB-2", i140FilingDate: "2026-02-08", i140DenialDate: "2026-05-01" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ebCategory: "EB-2", i140ReceiptNumber: "IOE0000000001" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ebCategory: "EB-2", i140FilingDate: "2026-12-20" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ebCategory: "EB-2", i485FilingDate: "2025-06-01", eadFilingDate: "2025-06-01", eadApprovalDate: "2025-11-01" }, TODAY).map((a) => a.step)).toEqual(["i485"]);
  });

  it("shows nothing at all past the I-485, on a closed case, on the sample, or on a work visa case", () => {
    const pending = { ebCategory: "EB-2", i140FilingDate: "2026-02-08", eadFilingDate: "2025-06-02" };
    expect(inquiryAsks({ ...pending, i485FilingDate: "2025-06-01", i485ApprovalDate: "2026-10-01" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ...pending, cardReceivedDate: "2026-10-01" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ...pending, visaIssuedDate: "2026-10-01" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ...pending, caseStatus: "closed" }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ...pending, isSample: true }, TODAY)).toEqual([]);
    expect(inquiryAsks({ ...pending, caseType: "h1b" }, TODAY)).toEqual([]);
  });
});

describe("inquiryHref: the route each ask reads", () => {
  it("sends the form, category and office, and never the receipt date", () => {
    const ask: InquiryAsk = { step: "i485", form: "I-485", category: "131A-FAM", office: "HAR", receipt: "2025-06-01" };
    expect(inquiryHref(ask)).toBe("/api/uscis-inquiry?form=I-485&category=131A-FAM&office=HAR");
    expect(inquiryHref({ ...ask, office: null })).toBe("/api/uscis-inquiry?form=I-485&category=131A-FAM");
    expect(inquiryHref({ step: "asylum", form: "I-589", category: null, office: null, receipt: "2026-01-05" })).toBe("/api/uscis-inquiry?form=I-589");
  });
});

describe("cutoffsFrom: the posting's date fields for one ask", () => {
  const doc = {
    published: PUBLISHED,
    postings: [PUBLISHED],
    series: [],
    longestGapDays: 40,
    project: "",
    newest: [
      { form: "I-485", subtype: "131A", office: "FOD", posted: 9.5, postedText: "9.5 Months", requestDate: "2025-03-05", label: "Employment-based", officeLabel: "All Field Offices" },
      { form: "I-485", subtype: "131A", office: "SCD", posted: 30, postedText: "30 Months", requestDate: "2022-09-20", label: "Employment-based", officeLabel: "Service Center Operations (SCOPS)" },
      { form: "I-485", subtype: "131A-FAM", office: "HAR", posted: 14.5, postedText: "14.5 Months", requestDate: "2024-12-01", label: "Family-based", officeLabel: "Hartford CT" },
      { form: "I-485", subtype: "131A-FAM", office: "BUF", posted: 10, postedText: "10 Months", requestDate: "2025-01-01", label: "Family-based", officeLabel: "Buffalo NY" },
    ],
  } as unknown as UscisPosted;

  it("gives every office's cutoff for the category, or the one office asked for", () => {
    expect(cutoffsFrom(doc, { form: "I-485", category: "131A", office: null })).toEqual({
      ok: true,
      published: PUBLISHED,
      posted: true,
      rows: [
        { office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" },
        { office: "SCD", officeLabel: "Service Center Operations (SCOPS)", requestDate: "2022-09-20" },
      ],
    });
    expect(cutoffsFrom(doc, { form: "I-485", category: "131A-FAM", office: "HAR" })?.rows).toEqual([{ office: "HAR", officeLabel: "Hartford CT", requestDate: "2024-12-01" }]);
  });

  it("answers a field office by its own row, else by the one for all field offices together, never by a center's", () => {
    const own = { ...doc.newest[0]!, office: "HAR", officeLabel: "Hartford CT", requestDate: "2025-02-02" };
    const at = (d: UscisPosted, office: string) => cutoffsFrom(d, { form: "I-485", category: "131A", office })?.rows;
    expect(at({ ...doc, newest: [...doc.newest, own] } as UscisPosted, "HAR")).toEqual([{ office: "HAR", officeLabel: "Hartford CT", requestDate: "2025-02-02" }]);
    expect(at(doc, "HAR")).toEqual([{ office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" }]);
    // A family I-485's time is posted office by office: an office USCIS leaves out has none.
    expect(cutoffsFrom(doc, { form: "I-485", category: "131A-FAM", office: "CHI" })?.rows).toEqual([]);
    // A center is never read as a field office.
    expect(at({ ...doc, newest: doc.newest.filter((r) => r.office !== "SCD") } as UscisPosted, "SCD")).toEqual([]);
  });

  it("says when USCIS posts nothing at all for the form", () => {
    expect(cutoffsFrom(doc, { form: "I-589", category: null, office: null })).toEqual({ ok: true, published: PUBLISHED, posted: false, rows: [] });
  });

  it("refuses a category asked across more offices than a case can be at, and sends nothing of them", () => {
    const wide = { ...doc, newest: [...doc.newest, ...["CHI", "SEA", "NYC"].map((office) => ({ ...doc.newest[2]!, office }))] } as UscisPosted;
    expect(cutoffsFrom(wide, { form: "I-485", category: "131A-FAM", office: null })).toBeNull();
  });
});

describe("stepInquiry: the answer for one step", () => {
  const ask: InquiryAsk = { step: "i485", form: "I-485", category: "131A", office: "FOD", receipt: "2024-11-01" };
  const fod = { office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" };
  const scd = { office: "SCD", officeLabel: "Service Center Operations (SCOPS)", requestDate: "2022-09-20" };
  const got = (rows: PostedCutoffs["rows"], posted = true): PostedCutoffs => ({ ok: true, published: PUBLISHED, posted, rows });

  it("says nothing while the posting is on its way", () => {
    expect(stepInquiry(ask, undefined, TODAY)).toBeNull();
  });

  it("says a receipt date before the cutoff can be asked about now, naming the office and the posting", () => {
    expect(stepInquiry(ask, got([fod]), TODAY)).toEqual({
      step: "i485",
      form: "I-485",
      kind: "answer",
      answer: { kind: "now", cutoff: "2025-03-05" },
      offices: [{ office: "FOD", label: "All Field Offices" }],
      published: PUBLISHED,
    });
  });

  it("dates a later receipt by USCIS's 93% time", () => {
    const out = stepInquiry({ ...ask, receipt: "2025-06-01" }, got([fod]), TODAY);
    expect(out).toMatchObject({ kind: "answer", answer: { kind: "later", from: "2027-03-07" } });
  });

  it("calls the cutoff day itself too close to call", () => {
    expect(stepInquiry({ ...ask, receipt: "2025-03-05" }, got([fod]), TODAY)).toMatchObject({ kind: "answer", answer: { kind: "edge" } });
  });

  it("uses USCIS's six-month default for a form it posts no time for", () => {
    const i589: InquiryAsk = { step: "asylum", form: "I-589", category: null, office: null, receipt: "2026-01-05" };
    expect(stepInquiry(i589, got([], false), TODAY)).toMatchObject({ kind: "answer", answer: { kind: "default", from: "2026-07-05", now: true } });
    expect(stepInquiry({ ...i589, receipt: "2026-09-01" }, got([], false), TODAY)).toMatchObject({ answer: { kind: "default", from: "2027-03-01", now: false } });
  });

  it("says nothing when the form is posted but not this category or office", () => {
    expect(stepInquiry(ask, got([]), TODAY)).toBeNull();
  });

  it("joins two offices that agree it can be asked about now, and lists each when they don't", () => {
    const both = stepInquiry({ ...ask, office: null, receipt: "2022-01-01" }, got([fod, scd]), TODAY);
    expect(both).toMatchObject({ kind: "answer", answer: { kind: "now" }, offices: [{ office: "FOD" }, { office: "SCD" }] });
    const split = stepInquiry({ ...ask, office: null }, got([fod, scd]), TODAY);
    expect(split).toMatchObject({
      kind: "byOffice",
      parts: [
        { office: { office: "FOD" }, answer: { kind: "now" } },
        { office: { office: "SCD" }, answer: { kind: "later" } },
      ],
    });
  });

  it("says the cutoff couldn't be read when the read failed, never that there's no posting", () => {
    expect(stepInquiry(ask, "unreadable", TODAY)).toEqual({ step: "i485", form: "I-485", kind: "unreadable" });
  });
});

describe("inquirySentence: the words each answer shows", () => {
  const ask: InquiryAsk = { step: "i485", form: "I-485", category: "131A", office: "FOD", receipt: "2024-11-01" };
  const fod = { office: "FOD", officeLabel: "All Field Offices", requestDate: "2025-03-05" };
  const scd = { office: "SCD", officeLabel: "Service Center Operations (SCOPS)", requestDate: "2022-09-20" };
  const got = (rows: PostedCutoffs["rows"], posted = true): PostedCutoffs => ({ ok: true, published: PUBLISHED, posted, rows });
  const words = (a: InquiryAsk, g: PostedCutoffs | "unreadable", whose: "your" | "this" = "your") => inquirySentence(stepInquiry(a, g, TODAY)!, whose);

  it("now", () => {
    expect(words(ask, got([fod]))).toBe(
      "You can ask USCIS about your I-485 now: it's past the time USCIS takes to finish 93% of similar cases (all field offices, posted December 9, 2026).",
    );
  });

  it("later, on the case manager's side", () => {
    expect(words({ ...ask, receipt: "2025-06-01" }, got([fod]), "this")).toBe(
      "This I-485 is under normal processing times. If you do not receive any correspondence by March 7, 2027, you may inquire with USCIS. This date is subject to change, dependent on USCIS published processing times (all field offices, posted December 9, 2026).",
    );
  });

  it("the cutoff day itself", () => {
    expect(words({ ...ask, receipt: "2025-03-05" }, got([fod]))).toBe(
      "The receipt date on your I-485 is USCIS's cutoff day itself (all field offices, posted December 9, 2026), too close to call: check USCIS's own processing times tool before you ask.",
    );
  });

  it("USCIS's default, now and later", () => {
    const i589: InquiryAsk = { step: "asylum", form: "I-589", category: null, office: null, receipt: "2026-01-05" };
    expect(words(i589, got([], false))).toBe(
      "You can ask USCIS about your I-589 now. USCIS posts no processing time for it, and its default is six months after the receipt date.",
    );
    expect(words({ ...i589, receipt: "2026-09-01" }, got([], false))).toBe(
      "You can ask USCIS about your I-589 from March 1, 2027. USCIS posts no processing time for it, and its default is six months after the receipt date.",
    );
  });

  it("the work permit and the travel document by what they are, and a field office by its place", () => {
    const ead: InquiryAsk = { step: "ead", form: "I-765", category: "147-C9", office: null, receipt: "2025-01-01" };
    expect(words(ead, got([{ office: "NBC", officeLabel: "National Benefits Center", requestDate: "2025-07-04" }]))).toBe(
      "You can ask USCIS about your work permit (I-765) now: it's past the time USCIS takes to finish 93% of similar cases (National Benefits Center, posted December 9, 2026).",
    );
    const fam: InquiryAsk = { step: "i485", form: "I-485", category: "131A-FAM", office: "HAR", receipt: "2024-06-01" };
    expect(words(fam, got([{ office: "HAR", officeLabel: "Hartford CT", requestDate: "2024-12-01" }]))).toMatch(/\(Hartford, Connecticut, posted December 9, 2026\)\.$/);
  });

  it("says it read all field offices together when USCIS posts none for the case's own", () => {
    expect(words({ ...ask, office: "HAR" }, got([fod]))).toMatch(/\(all field offices together, as USCIS posts no separate time for Hartford, Connecticut; posted December 9, 2026\)\.$/);
    expect(words({ ...ask, office: "HAR" }, got([{ office: "HAR", officeLabel: "Hartford CT", requestDate: "2025-03-05" }]))).toMatch(/\(Hartford, Connecticut, posted December 9, 2026\)\.$/);
  });

  it("two offices that agree, and two that don't", () => {
    expect(words({ ...ask, office: null, receipt: "2022-01-01" }, got([fod, scd]))).toBe(
      "You can ask USCIS about your I-485 now: it's past the time USCIS takes to finish 93% of similar cases (all field offices and Service Center Operations (SCOPS), posted December 9, 2026).",
    );
    expect(words({ ...ask, office: null }, got([fod, scd]))).toBe(
      "When you can ask USCIS about your I-485 depends on which office has the case (posted December 9, 2026): at a field office, now; at Service Center Operations (SCOPS), from about January 20, 2029.",
    );
  });

  it("a failed read", () => {
    expect(words(ask, "unreadable")).toBe("USCIS's cutoff for asking about your I-485 couldn't be read just now.");
  });
});
