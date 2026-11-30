import { describe, expect, it } from "vitest";

import { USCIS_BODY_MAX, parseUscisRequest } from "../uscisRequest";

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
