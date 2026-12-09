import { describe, expect, it } from "vitest";

import { USCIS_BODY_MAX, parseUscisRequest, readsFromCapture } from "../uscisRequest";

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
      { do: "off" },
      { do: "consent" },
      { do: "sign-in" },
    ]) {
      expect(parseUscisRequest(JSON.stringify(body)).ok, JSON.stringify(body)).toBe(false);
    }
  });
});

describe("a capture from the extension", () => {
  // Made-up account data: every person and number is invented; the receipt is the site's own example.
  const page = {
    applicant: { firstName: "Jane", aNumber: "A123456789" },
    cases: [{ receiptNumber: "IOE0000000000", formType: "I-485", status: "Case Was Received", updatedAt: "2026-12-08T15:12:00.000Z", events: [{ eventCode: "IAF", eventDateTime: "2026-03-04T15:00:00Z" }] }],
  };

  it("reads up to eight answers, each with the address it came from", () => {
    const parsed = parseUscisRequest(JSON.stringify({ do: "capture", items: [{ url: "/account/case-service/api/cases", body: page }] }));
    expect(parsed).toMatchObject({ ok: true, value: { do: "capture", items: [{ url: "/account/case-service/api/cases" }] } });
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: Array.from({ length: 9 }, () => ({ url: "/a", body: page })) })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [{ url: "https://evil.example/", body: page }] })).ok).toBe(false);
    expect(parseUscisRequest(JSON.stringify({ do: "capture", items: [] })).ok).toBe(false);
  });

  it("scrubs each answer again and reads its cases, with no identifier", () => {
    const parsed = parseUscisRequest(JSON.stringify({ do: "capture", items: [{ url: "/a", body: page }] }));
    if (!parsed.ok || parsed.value.do !== "capture") throw new Error("not a capture");
    const reads = readsFromCapture(parsed.value.items);
    expect(reads).toEqual([{ receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: null, updates: [{ on: "2026-03-04", code: "IAF" }], stamp: null }]);
    expect(JSON.stringify(reads)).not.toMatch(/Jane|A123456789/);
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
    const reads = readsFromCapture([{ url: "/account/case-service/api/cases/IOE0000000000", body }]);
    expect(reads).toHaveLength(1);
    expect(reads[0]).toMatchObject({ receipt: "IOE0000000000", form: "I-765", receivedOn: "2026-03-01" });
    expect(reads[0]!.updates.map((u) => u.code)).toContain("FTA0");
    expect(reads[0]!.stamp).toBe("2026-12-08T20:12:00.000Z"); // the case's own, never its event's
    expect(JSON.stringify(reads)).not.toMatch(/JANE|EXAMPLE/);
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

