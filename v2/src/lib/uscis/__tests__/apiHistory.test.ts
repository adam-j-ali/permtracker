import { describe, expect, it } from "vitest";

import { historyEntries } from "../apiHistory";
import { normaliseCaseStatus } from "../torchClient";

describe("a watched receipt's history from USCIS's case status API", () => {
  it("lists every dated status oldest first, once each, and the newest when the answer dates it", () => {
    const s = normaliseCaseStatus(
      {
        receiptNumber: "EAC3512345678",
        formType: "I-485",
        modifiedDate: "12-05-2026 10:00:00",
        current_case_status_text_en: "Biometrics Appointment Was Scheduled",
        hist_case_status: [
          { date: "2026-11-03", completed_text_en: "Case Was Received" },
          { date: "2026-11-03", completed_text_en: "Case Was Received" },
          { date: "bad", completed_text_en: "Something" },
        ],
      },
      "EAC3512345678",
    )!;
    expect(historyEntries(s)).toEqual([
      { date: "2026-11-03", text: "Case Was Received" },
      { date: "2026-12-05", text: "Biometrics Appointment Was Scheduled" },
    ]);
  });

  it("gives an online filing's dated history alone: its answer leaves the newest status undated", () => {
    const s = normaliseCaseStatus(
      {
        receiptNumber: "IOE0000000012",
        current_case_status_text_en: "Case Was Approved",
        hist_case_status: [{ date: "2026-10-01", completed_text_en: "Case Was Received" }],
      },
      "IOE0000000012",
    )!;
    expect(historyEntries(s)).toEqual([{ date: "2026-10-01", text: "Case Was Received" }]);
  });
});
