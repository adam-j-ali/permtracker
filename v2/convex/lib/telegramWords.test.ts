import { describe, expect, it } from "vitest";

import {
  ALREADY_REPLY,
  blockMessage,
  bulletinMessage,
  caseMessage,
  EXPIRED_REPLY,
  linkedReply,
  NOTHING_TO_STOP_REPLY,
  receiptMessage,
  STOP_LINE,
  STOPPED_REPLY,
  TEXT_MAX,
} from "./telegramWords";

/**
 * What a Telegram alert says (convex/lib/telegramWords.ts): the email's own opening lines, the one way out, and a
 * button to the page. Nothing but what the chat follows: no address, and no receipt or case number it didn't ask for.
 */

const R = "EAC3512345678";
const CASE = "G-100-26001-123456";

describe("a receipt's message", () => {
  const m = receiptMessage({ receipt: R, form: "I-485", from: "Case Was Received", to: "Case Was Approved" });

  it("is the email's opening, then the way out", () => {
    expect(m.text).toBe(
      [
        `USCIS changed the status of receipt ${R}.`,
        "",
        `${R} (I-485)`,
        "Was: Case Was Received",
        "Now: Case Was Approved",
        "",
        STOP_LINE,
      ].join("\n"),
    );
  });

  it("opens the receipt's page", () => {
    expect(m.url).toBe(`https://permtracker.app/uscis-case-status?receipt=${R}`);
    expect(m.button).toBe("Open the receipt");
  });
});

describe("a case's message", () => {
  it("is the email's opening and says it'll tell again", () => {
    const m = caseMessage({ caseNumber: CASE, from: "IN PROCESS", to: "ANALYST REVIEW", isFinal: false });
    expect(m.text.split("\n").slice(0, 4)).toEqual([
      `DOL's status for PERM case ${CASE} has changed.`,
      "",
      "Was: IN PROCESS",
      "Now: ANALYST REVIEW",
    ]);
    expect(m.text).toContain("We'll tell you here if it moves again.");
    expect(m.url).toBe(`https://permtracker.app/perm-case-status?case=${CASE}`);
  });

  it("says a decision is the last message", () => {
    const m = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "CERTIFIED", isFinal: true });
    expect(m.text).toContain("DOL has decided this case. We'll keep watching it for a year in case it's appealed or reopened, and tell you here only if it moves.");
    expect(m.text).not.toContain("moves again");
  });
});

describe("a block's message", () => {
  const snap = { byForm: { "I-765": { total: 400, approved: 210, denied: 10, rfe: 20, waiting: 160 } } };

  it("is the email's news, and opens the block on the form followed", () => {
    const m = blockMessage({ block: "IOE09366", form: "I-765", keys: ["m50:I-765"], snap });
    expect(m.text).toBe(
      ["IOE09366 passed 50% approved", "", "53% of the block's I-765 cases are approved now (210 of 400), past 50%.", "", STOP_LINE].join("\n"),
    );
    expect(m.url).toBe("https://permtracker.app/uscis-receipt-blocks/IOE09366#form=I-765");
  });
});

describe("a bulletin line's message", () => {
  it("is the email's opening, and opens the line's page", () => {
    const m = bulletinMessage({ month: "2026-12", category: "EB2", country: "india", from: "01JAN13", to: "15MAR13" });
    expect(m.text.split("\n")[0]).toBe("The State Department's December 2026 visa bulletin changed the final-action cutoff for EB-2 India.");
    expect(m.text).toContain("Before: January 1, 2013\nNow: March 15, 2013");
    expect(m.url).toBe("https://permtracker.app/visa-bulletin/categories/eb2-india");
  });
});

describe("every message", () => {
  const all = [
    receiptMessage({ receipt: R, form: null, from: "A", to: "B" }),
    caseMessage({ caseNumber: CASE, from: "A", to: "B", isFinal: false }),
    blockMessage({ block: "IOE09366", form: undefined, keys: ["every"], snap: { byForm: { "I-765": { total: 1, approved: 1, denied: 0, rfe: 0, waiting: 0 } } } }),
    bulletinMessage({ month: "2026-12", category: "EB3", country: "worldwide", from: "U", to: "C" }),
  ];

  it("ends with the way out, fits one message and carries no email address", () => {
    for (const m of all) {
      expect(m.text.endsWith(STOP_LINE)).toBe(true);
      expect(m.text.length).toBeLessThanOrEqual(TEXT_MAX);
      expect(m.text).not.toMatch(/@/);
      expect(m.url.startsWith("https://permtracker.app/")).toBe(true);
    }
  });

  it("cuts a status so long it would pass Telegram's limit", () => {
    const long = "x".repeat(5000);
    expect(receiptMessage({ receipt: R, form: null, from: long, to: long }).text.length).toBeLessThanOrEqual(TEXT_MAX);
  });
});

describe("the replies in the chat", () => {
  it("say what the chat will hear about, with the way out", () => {
    expect(linkedReply({ kind: "receipt", receipt: R })).toBe(
      `Done. You'll get a message here when USCIS changes the status of ${R}. We check it every 4 hours.\n\n${STOP_LINE}`,
    );
    expect(linkedReply({ kind: "case", caseNumber: CASE })).toContain(`when DOL's status for ${CASE} changes`);
    expect(linkedReply({ kind: "block", block: "IOE09366", form: "I-765" })).toContain("news about the I-765 cases in IOE09366");
    expect(linkedReply({ kind: "block", block: "IOE09366" })).toContain("news about every form's cases in IOE09366");
    expect(linkedReply({ kind: "bulletin", category: "EB2", country: "india" })).toContain("EB-2 India");
  });

  it("are plain sentences with no address in them", () => {
    for (const r of [ALREADY_REPLY, EXPIRED_REPLY, STOPPED_REPLY, NOTHING_TO_STOP_REPLY]) {
      expect(r).not.toMatch(/@/);
      expect(r.length).toBeGreaterThan(10);
    }
  });
});
