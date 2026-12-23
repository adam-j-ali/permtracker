import { describe, expect, it } from "vitest";

import { caseBody } from "@/lib/uscis/scrub";

import { USCIS_BODY_MAX, capReads, leftOverLine, noticesIn, officeCode, parseUscisRequest, readsFromCapture } from "../uscisRequest";

const read = { receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: "2026-03-01", updates: [{ on: "2026-03-04", code: "IAF" }] };

describe("parseUscisRequest", () => {
  it("reads the three shapes the extension sends", () => {
    expect(parseUscisRequest(JSON.stringify({ do: "consent", version: "2026-11-29" }))).toEqual({ ok: true, value: { do: "consent", version: "2026-11-29" } });
    expect(parseUscisRequest(JSON.stringify({ do: "off", deleteSaved: true }))).toEqual({ ok: true, value: { do: "off", deleteSaved: true } });
    expect(parseUscisRequest(JSON.stringify({ do: "save", reads: [read, { ...read, form: null, status: undefined, updates: [] }] }))).toMatchObject({
      ok: true,
      value: { do: "save", reads: [read, { receipt: "IOE0000000000", form: null, status: null, updates: [] }] },
    });
  });

  it("refuses an oversized body, too many receipts and anything off-shape", () => {
    expect(parseUscisRequest("x".repeat(USCIS_BODY_MAX + 1)).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "save", reads: Array.from({ length: 21 }, () => read) })).ok).toBe(false);
    for (const body of [
      { do: "save", reads: [{ ...read, receipt: "x".repeat(30) }] },
      { do: "save", reads: [{ ...read, status: "s".repeat(200) }] },
      { do: "save", reads: [{ ...read, updates: [{ on: 20260304 }] }] },
      { do: "save", reads: [{ ...read, applicantName: "Example" }] },
      { do: "save", reads: [{ ...read, updates: [{ on: "2026-03-04", note: "Example" }] }] },
      { do: "off" },
      { do: "consent" },
      { do: "sign-in" },
    ]) {
      expect(parseUscisRequest(JSON.stringify(body)).ok, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("a capture from the extension", () => {
  const sent = (body: unknown) => parseUscisRequest(JSON.stringify({ do: "capture", items: [{ body }] }));
  // Made-up account data: every person and number is invented; the receipt is the site's own example.
  const page = {
    applicant: { firstName: "Jane", aNumber: "A123456789" },
    cases: [{ receiptNumber: "IOE0000000000", formType: "I-485", status: "Case Was Received", updatedAt: "2026-12-08T15:12:00.000Z", events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }] }],
  };

  /** What the extension sends of it: scrubbed in the browser first. */
  const scrubbed = caseBody(page);

  it("refuses an answer holding any field the allowlist drops, and says neither the field nor its value", () => {
    expect(sent(scrubbed).ok).toBe(true);
    const cases = (extra: object) => ({ cases: [{ receiptNumber: "IOE0000000000", ...extra }] });
    for (const body of [
      page,
      cases({ applicantName: "EXAMPLE, JANE" }),
      cases({ aNumber: "A123456789" }),
      cases({ status: "Sent to Jane Example" }),
      cases({ note: "anything" }),
      cases({ documents: [{ fileName: "Jane.pdf" }] }),
      cases({ formType: "I-485", address: { state: "TX" } }),
    ]) {
      const parsed = sent(body);
      expect(parsed.ok, JSON.stringify(body)).toBe(false);
      expect(JSON.stringify(parsed)).not.toMatch(/jane|A123456789|applicantName|TX/i);
    }
    // One bad answer refuses the request whole; a field beside an answer's body does too.
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [{ body: scrubbed }, { body: page }] })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [{ body: scrubbed, title: "x" }] })).ok).toBe(false);
  });

  it("reads up to eight answers, each its body alone: the address it came from stays in the browser", () => {
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [{ body: scrubbed }] }))).toEqual({ ok: true, value: { do: "capture", items: [{ body: scrubbed }] } });
    // An older extension still sends the address with its query: it's read past, never kept.
    const older = parseUscisRequest(JSON.stringify({ do: "capture", items: [{ url: "/account/case-service/api/cases?receipt=IOE0000000000", body: scrubbed }] }));
    expect(older).toEqual({ ok: true, value: { do: "capture", items: [{ body: scrubbed }] } });
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: Array.from({ length: 9 }, () => ({ body: scrubbed })) })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [{ url: "https://evil.example/", body: scrubbed }] })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [] })).ok).toBe(false);
  });

  it("scrubs each answer again and reads its cases, with no identifier", () => {
    const reads = readsFromCapture([{ body: page }]);
    expect(reads).toEqual([{ receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: null, updates: [{ on: "2026-03-04", code: "IAF" }], stamp: null }]);
    expect(JSON.stringify(reads)).not.toMatch(/Jane|A123456789/);
  });

  it("merges one receipt's answers by USCIS's timestamp: the newer status wins, and every update is kept", () => {
    const R = "IOE0000000000";
    const list = { data: [{ receiptNumber: R, formType: "I-485", status: "Case Was Received", updatedAtTimestamp: "2026-12-01T15:00:00.000Z", events: [{ eventCode: "IAF", eventDateTime: "2026-03-04" }] }] };
    const detail = { data: { receiptNumber: R, formType: "I-485", status: "Interview Was Scheduled", updatedAtTimestamp: "2026-12-08T20:12:00.000Z", events: [{ eventCode: "FTA0", eventDateTime: "2026-12-08" }] } };
    for (const order of [[list, detail], [detail, list]]) {
      const reads = readsFromCapture(order.map((body) => ({ body })));
      expect(reads).toHaveLength(1);
      expect(reads[0]).toMatchObject({ status: "Interview Was Scheduled", stamp: "2026-12-08T20:12:00.000Z" });
      expect(reads[0]!.updates.map((u) => u.code)).toEqual(["IAF", "FTA0"]);
    }
  });

  it("says how many receipts one save couldn't carry, rather than dropping them unsaid, and keeps the newest", () => {
    // Receipts from the IOE00000000xx family only.
    const receipt = (i: number) => `IOE${String(i).padStart(10, "0")}`;
    const many = {
      data: Array.from({ length: 23 }, (_, i) => ({ receiptNumber: receipt(i), formType: "I-485", updatedAtTimestamp: `2026-12-${String(i + 1).padStart(2, "0")}T15:00:00.000Z` })),
    };
    const { reads, left } = capReads(readsFromCapture([{ body: many }]));
    expect(reads).toHaveLength(20);
    expect(left).toBe(3);
    expect(reads.map((r) => r.receipt)).toContain(receipt(22));
    expect(reads.map((r) => r.receipt)).not.toContain(receipt(0));
    expect(leftOverLine(3)).toMatch(/3/);
    expect(leftOverLine(0)).toBe("");
    expect(capReads(readsFromCapture([{ body: page }])).left).toBe(0);
  });
});

describe("USCIS's published layout, read on the site", () => {
  it("reads a case-service answer's receipt, form, received day and events", () => {
    const body = {
      data: {
        receiptNumber: "IOE0000000000",
        formType: "I-765",
        applicantName: "EXAMPLE, JANE",
        submissionDate: "2026-03-01",
        updatedAt: "2026-12-08",
        updatedAtTimestamp: "2026-12-08T20:12:00.000Z",
        events: [{ receiptNumber: "IOE0000000000", eventCode: "FTA0", createdAt: "2026-11-17", eventDateTime: "2026-04-16", eventTimestamp: "2026-04-16T12:00:00.000Z", updatedAtTimestamp: "2026-12-09T01:00:00.000Z" }],
      },
    };
    const reads = readsFromCapture([{ body }]);
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ receipt: "IOE0000000000", form: "I-765", receivedOn: "2026-03-01" });
    expect(reads[0]!.updates.map((u) => u.code)).toContain("FTA0");
    expect(reads[0]!.stamp).toBe("2026-12-08T20:12:00.000Z"); // the case's own, never its event's
    expect(JSON.stringify(reads)).not.toMatch(/JANE|EXAMPLE/);
  });
});

describe("a case's notices and the office holding it, read on the site", () => {
  // The layouts people have published for the case, its status, its documents and its receipt details; every value is
  // made up, and the receipts are from the IOE00000000xx family.
  const R = "IOE0000000001";
  const caseAnswer = {
    url: `/account/case-service/api/cases/${R}`,
    body: {
      data: {
        receiptNumber: R,
        formType: "I-485",
        applicantName: "EXAMPLE, JANE",
        notices: [{ receiptNumber: R, letterId: "440000000", generationDate: "2026-06-19T23:43:31.809Z", actionType: "Appointment Scheduled" }],
        events: [{ receiptNumber: R, eventCode: "FTA0", eventDateTime: "2026-07-09" }],
      },
    },
  };
  const statusAnswer = { url: `/account/case-service/api/case_status/${R}`, body: { data: { receiptNumber: R, formType: "I-485", jurisdiction: "NBC", jurisdictionDescription: "NATIONAL BENEFITS CENTER" } } };
  // The extension wraps a documents answer in the receipt its address names (src/lib/uscis/accountAddresses.ts).
  const documentsAnswer = {
    url: `/account/case-service/api/cases/${R}/documents`,
    body: {
      receiptNumber: R,
      documents: {
        data: [
          { fileName: "Account Acceptance Notice.pdf", type: "Account Acceptance Notice", createDate: "2026-06-04T02:09:53.542+0000", sourceType: "USCIS Generated" },
          // The same letter as the case's notice, seen through its document a minute later: one notice.
          { fileName: "Appointment Scheduled.pdf", type: "Appointment Scheduled", createDate: "2026-06-19T23:44:40.100+0000", sourceType: "USCIS Generated" },
          { fileName: `${R}-0000000000001-part1.tif`, type: "G-28", createDate: "2026-06-05T10:00:00.000+0000", sourceType: "Applicant Provided" },
          { type: "I-765 C09 Standalone Approval", createDate: "2026-08-01T15:00:00.000+0000", sourceType: "USCIS Generated" },
        ],
      },
    },
  };
  const officeAnswer = (location: string) => ({ url: `/secure-messaging/api/case-service/receipt_info/${R}`, body: { data: { receipt_details: { receipt_number: R, form: "I-485", location } } } });

  it("reads each notice's title, Eastern day and form, once each, and never the person's own uploads", () => {
    const [read] = readsFromCapture([caseAnswer, documentsAnswer]);
    expect(read?.notices).toEqual([
      { on: "2026-06-19", title: "Appointment Scheduled", form: null },
      { on: "2026-06-03", title: "Account Acceptance Notice", form: null },
      { on: "2026-08-01", title: "I-765 C09 Standalone Approval", form: "I-765" },
    ]);
    expect(JSON.stringify(read)).not.toMatch(/G-28|Applicant|\.pdf|\.tif|440000000|JANE|EXAMPLE/);
  });

  it("takes the office a receipt detail names over a case status's, and only an office the list holds", () => {
    expect(readsFromCapture([caseAnswer, statusAnswer])[0]?.office).toBe("NBC");
    expect(readsFromCapture([caseAnswer, statusAnswer, officeAnswer("NSC")])[0]?.office).toBe("NSC");
    expect(readsFromCapture([caseAnswer, officeAnswer("NSC"), statusAnswer])[0]?.office).toBe("NSC");
    // USCIS also writes its directorates there: no office.
    expect(readsFromCapture([caseAnswer, officeAnswer("FOD")])[0]?.office).toBeUndefined();
    expect(officeCode("TEXAS SERVICE CENTER")).toBe("SSC");
    expect(officeCode("HARTFORD FIELD OFFICE")).toBe("HAR");
    // Two offices share the name: a name alone can't say which.
    expect(officeCode("PORTLAND")).toBeNull();
    expect(officeCode("SCD")).toBeNull();
  });

  it("puts nothing on a receipt no answer named, and reads a documents answer alone", () => {
    const alone = readsFromCapture([documentsAnswer]);
    expect(alone.map((r) => r.receipt)).toEqual([R]);
    expect(alone[0]?.notices).toHaveLength(3);
    expect(noticesIn({ notices: [{ actionType: "Appointment Scheduled", generationDate: "2026-06-19T23:43:31.809Z" }] })).toEqual([]);
  });
});

describe("the extension's report on reading while the tab is closed", () => {
  it("takes whether it's on and whether USCIS said signed in, unknown included", () => {
    expect(parseUscisRequest(JSON.stringify({ do: "session", background: true, signedIn: false, consentVersion: "x" }))).toEqual({
      ok: true,
      value: { do: "session", background: true, signedIn: false },
    });
    expect(parseUscisRequest(JSON.stringify({ do: "session", background: false, signedIn: null }))).toMatchObject({ ok: true });
    expect(parseUscisRequest(JSON.stringify({ do: "session", background: "yes", signedIn: true })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "session", background: true })).ok).toBe(false);
  });
});

