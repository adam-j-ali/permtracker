import { describe, expect, it } from "vitest";

import { ACCOUNT_ANSWERS, MAX_LISTED, addressKind, answerUrl, caseAddresses, documentsPath, listedReceipts, officePath, withReceipt } from "../accountAddresses";

// Receipts from the IOE00000000xx family only: never a real case.
const R1 = "IOE0000000001";
const R2 = "IOE0000000002";

describe("the two addresses read for each listed case", () => {
  it("are the case's documents and its receipt details, never its processing times", () => {
    expect(caseAddresses([R1])).toEqual([`/account/case-service/api/cases/${R1}/documents`, `/secure-messaging/api/case-service/receipt_info/${R1}`]);
    expect(caseAddresses(["not a receipt", "IOE00000000"])).toEqual([]);
    expect(caseAddresses([R1, R2]).some((p) => /processing_times/.test(p))).toBe(false);
  });

  it("are told apart from the page's own addresses, a query or a trailing slash aside", () => {
    expect(addressKind(documentsPath(R1))).toEqual({ kind: "documents", receipt: R1 });
    expect(addressKind(`${officePath(R1)}?x=1`)).toEqual({ kind: "office", receipt: R1 });
    expect(addressKind(`/account/case-service/api/cases/${R1}`)).toBeNull();
    expect(addressKind(`/account/case-service/api/cases/I-485/processing_times/${R1}`)).toBeNull();
    expect(addressKind(`/account/case-service/api/cases/${R1}/documents/abc`)).toBeNull();
  });
});

describe("the receipts the account itself lists", () => {
  const caseAnswer = { url: `/account/case-service/api/cases/${R1}`, body: { data: { receiptNumber: R1, formType: "I-485", concurrentCases: [{ receiptNumber: R2 }] } } };

  it("come from the account's own case service, under a case's receipt label", () => {
    expect(listedReceipts([caseAnswer])).toEqual([R1, R2]);
    expect(listedReceipts([{ url: `/account/case-service/api/case_status/${R1}`, body: { data: { receiptNumber: R1 } } }])).toEqual([R1]);
  });

  it("never come from another site's path, a read past the page, or a receipt under any other label", () => {
    expect(listedReceipts([{ url: "/account/applicant/lookup", body: { receiptNumber: R1 } }])).toEqual([]);
    expect(listedReceipts([{ url: documentsPath(R2), body: { receiptNumber: R2 } }])).toEqual([]);
    expect(listedReceipts([{ url: officePath(R2), body: { data: { receipt_details: { receipt_number: R2 } } } }])).toEqual([]);
    expect(listedReceipts([{ url: `/account/case-service/api/cases/${R1}`, body: { data: { typedNumber: R2, note: { lookup: R2 } } } }])).toEqual([]);
  });

  it("are capped, so one read never asks USCIS for more than a handful", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({ receiptNumber: `IOE00000000${String(i + 10)}` }));
    expect(listedReceipts([{ url: "/account/case-service/api/cases", body: { data: many } }])).toHaveLength(MAX_LISTED);
  });
});

describe("a documents answer", () => {
  it("goes on wrapped in the receipt its address names; every other answer goes as it came", () => {
    expect(withReceipt(documentsPath(R1), { data: [] })).toEqual({ receiptNumber: R1, documents: { data: [] } });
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
