import { describe, expect, it } from "vitest";

import { ACCOUNT_ANSWERS, MAX_LISTED, addressKind, answerUrl, caseAddresses, documentsPath, estimatePath, listedCases, officePath, withReceipt } from "../accountAddresses";

// Receipts from the IOE00000000xx family only: never a real case.
const R1 = "IOE0000000001";
const R2 = "IOE0000000002";

const ALL = { notices: true, estimates: true };
const of = (receipt: string, form: string | null = null) => ({ receipt, form });

describe("the addresses read for each listed case", () => {
  it("are the case's documents, its receipt details and its estimate, each only when this build reads it", () => {
    const docs = `/account/case-service/api/cases/${R1}/documents`;
    const office = `/secure-messaging/api/case-service/receipt_info/${R1}`;
    const estimate = `/account/case-service/api/cases/I-485/processing_times/${R1}`;
    expect(caseAddresses([of(R1, "I-485")], ALL)).toEqual([docs, office, estimate]);
    expect(caseAddresses([of(R1, "I-485")], { notices: true, estimates: false })).toEqual([docs, office]);
    expect(caseAddresses([of(R1, "I-485")], { notices: false, estimates: true })).toEqual([estimate]);
    expect(caseAddresses([of("not a receipt", "I-485"), of("IOE00000000", "I-485")], ALL)).toEqual([]);
  });

  it("ask no estimate for a case whose form the account didn't name, or whose form isn't one", () => {
    for (const form of [null, "../x", "I-485/a"]) expect(caseAddresses([of(R2, form)], ALL).some((p) => /processing_times/.test(p))).toBe(false);
  });

  it("are told apart from the page's own addresses, a query or a trailing slash aside", () => {
    expect(addressKind(documentsPath(R1))).toEqual({ kind: "documents", receipt: R1 });
    expect(addressKind(`${officePath(R1)}?x=1`)).toEqual({ kind: "office", receipt: R1 });
    expect(addressKind(`/account/case-service/api/cases/${R1}`)).toBeNull();
    expect(addressKind(estimatePath("I-485", R1))).toEqual({ kind: "estimate", receipt: R1 });
    expect(addressKind(`/account/case-service/api/cases/${R1}/documents/abc`)).toBeNull();
  });
});

describe("the cases the account itself lists", () => {
  const caseAnswer = { url: `/account/case-service/api/cases/${R1}`, body: { data: { receiptNumber: R1, formType: "I-485", concurrentCases: [{ receiptNumber: R2 }] } } };

  it("come from the account's own case service, under a case's receipt label", () => {
    expect(listedCases([caseAnswer])).toEqual([of(R1, "I-485"), of(R2)]);
    expect(listedCases([{ url: `/account/case-service/api/case_status/${R1}`, body: { data: { receiptNumber: R1 } } }])).toEqual([of(R1)]);
  });

  it("take a form from whichever answer names it, and never one case's form for another", () => {
    expect(listedCases([caseAnswer, { url: `/account/case-service/api/cases/${R2}`, body: { data: { receiptNumber: R2, formType: "I-765" } } }])).toEqual([of(R1, "I-485"), of(R2, "I-765")]);
  });

  it("never come from another site's path, a read past the page, or a receipt under any other label", () => {
    expect(listedCases([{ url: "/account/applicant/lookup", body: { receiptNumber: R1 } }])).toEqual([]);
    expect(listedCases([{ url: documentsPath(R2), body: { receiptNumber: R2 } }])).toEqual([]);
    expect(listedCases([{ url: officePath(R2), body: { data: { receipt_details: { receipt_number: R2 } } } }])).toEqual([]);
    expect(listedCases([{ url: `/account/case-service/api/cases/${R1}`, body: { data: { typedNumber: R2, note: { lookup: R2 } } } }])).toEqual([]);
  });

  it("are capped, so one read never asks USCIS for more than a handful", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ receiptNumber: `IOE00000000${String(i + 10)}` }));
    expect(listedCases([{ url: "/account/case-service/api/cases", body: { data: many } }])).toHaveLength(MAX_LISTED);
  });
});

describe("a documents answer and an estimate", () => {
  it("go on wrapped in the receipt their address names; every other answer goes as it came", () => {
    expect(withReceipt(documentsPath(R1), { data: [] })).toEqual({ receiptNumber: R1, documents: { data: [] } });
    expect(withReceipt(estimatePath("I-485", R1), { data: { overall: 93 } })).toEqual({ receiptNumber: R1, processingTimes: { data: { overall: 93 } } });
    expect(withReceipt(officePath(R1), { data: null })).toEqual({ data: null });
  });
});

describe("the pages a person opens themselves", () => {
  it("one address for each answer, all at USCIS's account and nowhere else", () => {
    expect(ACCOUNT_ANSWERS.map((a) => answerUrl(a.kind, R1, "I-485"))).toEqual([
      `https://my.uscis.gov/account/case-service/api/cases/${R1}`,
      `https://my.uscis.gov/secure-messaging/api/case-service/receipt_info/${R1}`,
      `https://my.uscis.gov/account/case-service/api/cases/I-485/processing_times/${R1}`,
      `https://my.uscis.gov/account/case-service/api/cases/${R1}/documents`,
    ]);
  });
});
