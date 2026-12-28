import { describe, expect, it } from "vitest";

import { DOL_QUEUES, isDolQueue, queueLabel } from "../lib/mailKinds";
import { queueReachedSubject } from "../lib/queueReachedWords";
import { frontierFor } from "../lib/dolQueueMonth";
import { parseQueueText } from "../telegramAlerts";

// DOL's table prints PERM's wage row and H-1B's apart; each month alert must read its own.
const snapshot = {
  permQueues: [{ queue: "Analyst Review", priorityDate: "2025-08", raw: "August 2025" }],
  pwdQueues: [
    { program: "CW-1", oewsReceiptDate: "2026-10", nonOewsReceiptDate: null },
    { program: "H-1B", oewsReceiptDate: "2026-09", nonOewsReceiptDate: "2026-06" },
    { program: "H-2B", oewsReceiptDate: "2026-11", nonOewsReceiptDate: null },
    { program: "PERM", oewsReceiptDate: "2026-08", nonOewsReceiptDate: "2026-07" },
  ],
};

describe("DOL's H-1B wage queue", () => {
  it("reads each queue's own row and survey", () => {
    expect(DOL_QUEUES.map((q) => [q, frontierFor(q, snapshot)])).toEqual([
      ["perm", "2025-08"],
      ["pwd-oews", "2026-08"],
      ["pwd-nonoews", "2026-07"],
      ["h1b-oews", "2026-09"],
      ["h1b-nonoews", "2026-06"],
      ["h2b-oews", "2026-11"],
      ["cw1-oews", "2026-10"],
    ]);
  });

  it("alerts nobody when DOL prints no H-1B row", () => {
    expect(frontierFor("h1b-oews", { ...snapshot, pwdQueues: snapshot.pwdQueues.filter((q) => q.program !== "H-1B") })).toBeNull();
  });

  it("names itself in the label and the subject", () => {
    expect(queueLabel("h1b-nonoews")).toBe("H-1B prevailing-wage queue (non-OEWS)");
    expect(queueReachedSubject("h1b-oews", "September 2026")).toBe("DOL has reached September 2026 in the H-1B prevailing-wage queue");
    expect(queueReachedSubject("pwd-oews", "May 2026")).toBe("DOL has reached May 2026 in the prevailing-wage queue");
    expect(isDolQueue("h1b")).toBe(false);
  });

  it("is asked for in Telegram by its visa and survey, and never guessed", () => {
    expect(parseQueueText("H-1B OEWS 2026-08")).toEqual({ queue: "h1b-oews", filingMonth: "2026-08" });
    expect(parseQueueText("h1b non-oews Aug 2026")).toEqual({ queue: "h1b-nonoews", filingMonth: "2026-08" });
    expect(parseQueueText("H-1B 2026-08")).toBeNull();
    expect(parseQueueText("PERM H-1B 2026-08")).toBeNull();
    expect(parseQueueText("OEWS 2026-08")).toEqual({ queue: "pwd-oews", filingMonth: "2026-08" });
    expect(parseQueueText("H-2B Oct 2026")).toEqual({ queue: "h2b-oews", filingMonth: "2026-10" });
    expect(parseQueueText("CW-1 OEWS 2026-10")).toEqual({ queue: "cw1-oews", filingMonth: "2026-10" });
    expect(parseQueueText("PERM H-2B 2026-10")).toBeNull();
    expect(parseQueueText("H-2B CW-1 2026-10")).toBeNull();
    expect(parseQueueText("H-2B non-oews 2026-10")).toBeNull();
    expect(queueReachedSubject("cw1-oews", "October 2026")).toBe("DOL has reached October 2026 in the CW-1 prevailing-wage queue");
  });
});
