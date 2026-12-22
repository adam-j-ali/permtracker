import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { PASTE_DETAILS_SAVE, detailWords } from "@/lib/uscis/pastedDetails";
import { readPaste } from "@/lib/uscis/pastedInput";

// Every value is invented; receipts are from the reserved IOE00000000xx family.
const R = "IOE0000000000";
const TODAY = "2026-12-21";
const j = (v: unknown) => JSON.stringify(v);
const kase = (receipt: string, more: Record<string, unknown> = {}) => ({
  data: {
    receiptNumber: receipt,
    formType: "I-485",
    applicantName: "JANE EXAMPLE",
    submissionDate: "2025-01-21",
    events: [{ eventCode: "IAF", eventDateTime: "2025-01-22" }],
    notices: [{ actionType: "Appointment Scheduled", generationDate: "2025-08-26T04:00:00.000Z", letterId: "400000000" }],
    ...more,
  },
});
const TIMES = {
  data: { display_text: "Interview scheduled", milestone_days_remaining: 6, ordered_display_text: ["Interview scheduled", "Case decision"], overall: 93, overall_days_remaining: 75, start_date: "2025-01-21" },
};
const reads = (...parts: unknown[]) => readPaste([{ name: null, text: parts.map(j).join("\n") }], TODAY).reads;

describe("what else Save to my case carries", () => {
  it("the estimate, each notice's title and date and the open request, and nothing of the person or the letter", () => {
    const [r, ...rest] = reads(kase(R, { evidenceRequests: [{ expirationDate: "2027-01-05T05:00:00.000Z", isRespondedTo: false }] }), TIMES);
    expect(rest).toEqual([]);
    expect(r).toMatchObject({
      receipt: R,
      estimate: { on: TODAY, days: 75, stepDays: 6, step: "Interview scheduled" },
      notices: [{ on: "2025-08-26", title: "Appointment Scheduled" }],
      evidence: { open: true, dueOn: "2027-01-05" },
    });
    expect(j(r)).not.toMatch(/JANE|400000000/);
    expect(detailWords([r!])).toEqual(["USCIS's own estimate", "each notice's title and date", "the open request for evidence and its date"]);
  });

  it("an estimate goes on the one case pasted with it only when both started the same day", () => {
    expect(reads(kase(R, { submissionDate: "2025-03-01" }), TIMES)[0]!.estimate).toBeUndefined();
    expect(reads(kase(R), kase("IOE0000000001"), TIMES).some((r) => r.estimate)).toBe(false);
  });

  it("a request answered, past its date, or not listed isn't open, and an answer that says nothing of requests says nothing", () => {
    const evidence = (more: Record<string, unknown>) => reads(kase(R, more))[0]!.evidence;
    expect(evidence({ evidenceRequests: [{ expirationDate: "2027-01-05", isRespondedTo: true }] })).toEqual({ open: false, dueOn: null });
    expect(evidence({ evidenceRequests: [{ expirationDate: "2026-10-03", isRespondedTo: false }] })).toEqual({ open: false, dueOn: null });
    expect(evidence({ evidenceRequests: [] })).toEqual({ open: false, dueOn: null });
    expect(evidence({})).toBeUndefined();
  });

  it("is on only while the Privacy Policy's line on saving a paste names all three", () => {
    const privacy = readFileSync(join(process.cwd(), "src/app/(site)/(public)/privacy/page.tsx"), "utf8");
    const start = privacy.indexOf("If you're signed in and press Save to my case");
    const line = privacy.slice(start, privacy.indexOf("</KeepWhole>", start)).replace(/" \+\s+"/g, "");
    const named = ["USCIS's own estimate for the case", "the title and date of each notice", "whether a request for evidence is open"].every((w) => line.includes(w));
    expect(named).toBe(PASTE_DETAILS_SAVE);
  });
});
