import { describe, expect, it } from "vitest";

import { waitLead } from "@/lib/dolNow";
import type { ProcessingTimesSnapshot } from "@/lib/db/processingTimes";

describe("waitLead", () => {
  it("leads with our own measured wait, dated, and puts DOL's posted average after it with DOL's date", () => {
    // Arrange: the cases decided on Nov 30 were filed around Feb 13, 290 days before.
    const reading = { day: "2026-11-30", span: { from: "2026-01-20", middle: "2026-02-13", to: "2026-03-10", n: 600 } };
    const snapshot = {
      permAsOf: "2026-10-31",
      permQueues: [],
      permAverageDays: [{ determination: "Analyst Review", period: "Last 30 Days", calendarDays: 300, month: null }],
    } as unknown as ProcessingTimesSnapshot;
    // Act
    const lead = waitLead(reading as never, snapshot);
    // Assert
    expect(lead.measured).toEqual({ days: 290, on: "2026-11-30" });
    expect(lead.measuredSentence).toMatch(/^The PERM cases DOL decided on November 30, 2026 had waited about 9½ months \(290 days\)/);
    expect(lead.dolSentence).toMatch(/^DOL's own page gives an average of 300 days/);
    expect(lead.dolSentence).toContain("as of");
  });

  it("says nothing it can't read", () => {
    const lead = waitLead(null, null);
    expect(lead).toEqual({ measured: null, headline: null, measuredSentence: null, dolSentence: null });
  });
});
