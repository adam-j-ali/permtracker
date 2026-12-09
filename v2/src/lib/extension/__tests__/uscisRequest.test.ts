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
    expect(reads).toEqual([{ receipt: "IOE0000000000", form: "I-485", status: "Case Was Received", receivedOn: null, updates: [{ on: "2026-03-04", code: "IAF" }] }]);
    expect(JSON.stringify(reads)).not.toMatch(/Jane|A123456789/);
  });
});
