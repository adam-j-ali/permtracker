/** What DOL's queue reaching a month says, on every channel (convex/lib/queueReachedWords.ts). */
import { describe, expect, it } from "vitest";

import { queuePush, queueReachedLines, queueReachedSubject } from "./queueReachedWords";
import { queueMessage, STOP_LINE } from "./telegramWords";

describe("DOL's queue reaching a month", () => {
  it("names the queue and the month in the subject, the notification and the message alike", () => {
    // Arrange, act
    const subject = queueReachedSubject("perm", "September 2025");
    const push = queuePush({ queue: "perm", frontier: "2025-09", filingMonth: "2025-07" });
    const m = queueMessage({ queue: "perm", frontier: "2025-09", filingMonth: "2025-07", asOf: "2026-12-04", source: "check" });
    // Assert
    expect(subject).toBe("DOL has reached September 2025 in the PERM queue");
    expect(queueReachedSubject("pwd-oews", "May 2026")).toBe("DOL has reached May 2026 in the prevailing-wage queue");
    expect(push.title).toBe(subject);
    expect(push.body).toContain("July 2025");
    expect(push.body).toContain("isn't a decision on your case");
    expect(push.url).toBe("https://permtracker.app/perm-queue#wait");
    expect(m.text.startsWith("The Department of Labor's PERM analyst-review queue has reached September 2025.")).toBe(true);
    expect(m.text).toContain("This is the only message about this month");
    expect(m.text.endsWith(STOP_LINE)).toBe(true);
  });

  it("says whose figure it is: DOL's page, or our daily check of DOL's case status", () => {
    const dol = queueReachedLines({ queue: "pwd-oews", frontier: "2026-05", filingMonth: "2026-05", asOf: "2026-12-01", source: "dol" });
    expect(dol.join("\n")).toContain("This is DOL's own published figure");
    expect(dol.join("\n")).toContain("DOL is now working prevailing-wage requests submitted in May 2026.");
    const check = queueReachedLines({ queue: "perm", frontier: "2025-09", filingMonth: "2025-07", asOf: "2026-12-04", source: "check" });
    expect(check.join("\n")).toContain("This is from our daily check of DOL's case status");
    expect(check.join("\n")).toContain("DOL has worked past July 2025 and is now on September 2025.");
  });
});
