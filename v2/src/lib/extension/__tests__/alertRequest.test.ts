import { describe, expect, it } from "vitest";

import { ALERT_BODY_MAX, parseAlertRequest } from "../alertRequest";

describe("parseAlertRequest", () => {
  it("reads the three shapes the extension sends", () => {
    expect(parseAlertRequest('{"do":"saved","caseId":"k57abc","enabled":false}')).toEqual({
      ok: true,
      value: { do: "saved", caseId: "k57abc", enabled: false },
    });
    expect(parseAlertRequest('{"do":"watch","kind":"case","number":"G-100-26001-123456"}')).toMatchObject({ ok: true });
    expect(parseAlertRequest('{"do":"stop","kind":"uscis","id":"j97xyz"}')).toEqual({ ok: true, value: { do: "stop", kind: "uscis", id: "j97xyz" } });
  });

  it("refuses an oversized body before parsing it", () => {
    expect(parseAlertRequest(`{"do":"watch","kind":"case","number":"${"1".repeat(ALERT_BODY_MAX)}"}`).ok).toBe(false);
  });

  it("refuses everything else", () => {
    for (const text of [
      "",
      "[]",
      "null",
      '{"do":"delete"}',
      '{"do":"saved","caseId":"a b","enabled":true}',
      '{"do":"saved","caseId":"x","enabled":"yes"}',
      '{"do":"watch","kind":"block","number":"IOE09123"}',
      '{"do":"stop","kind":"news","id":"x"}',
      '{"do":"stop","kind":"case","id":""}',
    ]) {
      expect(parseAlertRequest(text).ok, text).toBe(false);
    }
  });
});
