import { describe, expect, it } from "vitest";

import {
  bulletinChangeLines,
  caseChangeLines,
  caseMoveSentence,
  receiptChangeLines,
  receiptChangeSentence,
  receiptMoveSentence,
} from "./alertChangeWords";

/**
 * The opening lines an alert email and a Telegram message share (convex/lib/alertChangeWords.ts). These are the
 * emails' own words, byte for byte, so the two channels can't tell one change two ways.
 */

describe("a case's change, as the email says it", () => {
  it("names the case, then what it was and what it is", () => {
    expect(caseChangeLines({ noun: "PERM case", caseNumber: "G-100-26001-123456", from: "IN PROCESS", to: "CERTIFIED" })).toEqual([
      "DOL's status for PERM case G-100-26001-123456 has changed.",
      "",
      "Was: IN PROCESS",
      "Now: CERTIFIED",
    ]);
  });
});

describe("a receipt's change, as the email says it", () => {
  it("opens with the receipt for one", () => {
    expect(receiptChangeSentence("EAC3512345678")).toBe("USCIS changed the status of receipt EAC3512345678.");
  });

  it("names the receipt and its form, then was and now", () => {
    expect(receiptChangeLines({ receipt: "EAC3512345678", form: "I-485", from: "Case Was Received", to: "Case Was Approved" })).toEqual([
      "EAC3512345678 (I-485)",
      "Was: Case Was Received",
      "Now: Case Was Approved",
    ]);
  });

  it("leaves the form out when USCIS didn't name one", () => {
    expect(receiptChangeLines({ receipt: "EAC3512345678", form: null, from: "A", to: "B" })[0]).toBe("EAC3512345678");
  });
});

describe("a bulletin line's move, as the email says it", () => {
  it("names the bulletin and the line, then before and now", () => {
    expect(bulletinChangeLines({ month: "2026-12", category: "EB2", country: "india", from: "01JAN13", to: "C" })).toEqual([
      "The State Department's December 2026 visa bulletin changed the final-action cutoff for EB-2 India.",
      "",
      "Before: January 1, 2013",
      "Now: Current (open to every priority date)",
    ]);
  });

  it("names a line the way its page and every other channel do, never by the bulletin's code", () => {
    expect(bulletinChangeLines({ month: "2026-12", category: "EW3", country: "worldwide", from: "U", to: "01APR25" })).toEqual([
      "The State Department's December 2026 visa bulletin changed the final-action cutoff for EB-3 Other Workers, Rest of World.",
      "",
      "Before: Unavailable (no visa numbers)",
      "Now: April 1, 2025",
    ]);
  });
});

describe("a move in one sentence", () => {
  it("says a case's move named, where nothing else names the case, with the email's opening", () => {
    expect(caseMoveSentence({ from: "ANALYST REVIEW", to: "CERTIFIED", named: { noun: "PERM case", caseNumber: "G-100-26125-868956" } })).toBe(
      "DOL's status for PERM case G-100-26125-868956 changed from ANALYST REVIEW to CERTIFIED.",
    );
  });

  it("says a case's move unnamed, where a title already names it (a browser notification)", () => {
    expect(caseMoveSentence({ from: "ANALYST REVIEW", to: "CERTIFIED" })).toBe("DOL's status changed from ANALYST REVIEW to CERTIFIED.");
  });

  it("says a receipt's move named or unnamed the same way", () => {
    expect(receiptMoveSentence({ from: "Case Was Received", to: "Case Was Approved", named: { receipt: "EAC3512345678" } })).toBe(
      "USCIS changed the status of receipt EAC3512345678 from Case Was Received to Case Was Approved.",
    );
    expect(receiptMoveSentence({ from: "Case Was Received", to: "Case Was Approved" })).toBe(
      "USCIS changed the status from Case Was Received to Case Was Approved.",
    );
  });
});
