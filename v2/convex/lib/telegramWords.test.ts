import { describe, expect, it } from "vitest";

import {
  ALREADY_REPLY,
  blockMessage,
  bulletinMessage,
  caseMessage,
  EXPIRED_REPLY,
  linkedReply,
  NOTHING_TO_STOP_REPLY,
  RATING_QUESTION,
  receiptMessage,
  REVIEW_LINE,
  STOP_LINE,
  STOPPED_REPLY,
  TEXT_MAX,
} from "./telegramWords";
import { nextStepsFor, receiptNextSteps } from "./alertNextSteps";
import { noteProgram, receiptGoodNews } from "./congratsNote";
import { reviewUrlWithRating } from "../../src/lib/constants/externalLinks";

const TELEGRAM_REVIEW = reviewUrlWithRating(undefined, "telegram");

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
    expect(m.text).toContain("DOL has decided this case, so this is the last message about it.");
    expect(m.text).not.toContain("moves again");
  });
});

describe("a decision's message, level with the email", () => {
  const record = { priorityDate: "2024-05-01", certifiedOn: "2026-12-07", employerName: "Acme Corp", jobTitle: "Engineer" };
  /** Each step of the email's own next steps, as the chat must carry it: the title and sentence, then the link. */
  const expectSteps = (text: string, next: ReturnType<typeof nextStepsFor>) => {
    expect(next).not.toBeNull();
    expect(text).toContain("What comes next:");
    for (const s of next!.steps) {
      expect(text).toContain(`${s.title}. ${s.body}`);
      if (s.link) expect(text).toContain(`${s.link.text}: ${s.link.href}`);
    }
  };

  it("opens a certification with congratulations, then the email's next steps, a rating and the review ask", () => {
    // Act
    const m = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "CERTIFIED", isFinal: true, record, rate: true });
    // Assert
    expect(m.text.split("\n")[0]).toBe(`Congratulations! DOL has certified your PERM case, ${CASE}.`);
    expectSteps(m.text, nextStepsFor({ program: "perm", caseNumber: CASE, status: "CERTIFIED", isFinal: true, approved: true, ...record, channel: "telegram" }));
    expect(m.text).toContain("by about"); // the I-140's last day, from the certification day
    expect(m.text).toContain(RATING_QUESTION);
    expect(m.text).toContain(REVIEW_LINE);
    expect(m.text.endsWith(STOP_LINE)).toBe(true);
    expect(m.rating).toBe("case");
    expect(m.review).toBe(TELEGRAM_REVIEW);
  });

  it("gives a denial its steps, never congratulations or the review ask", () => {
    const m = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "DENIED", isFinal: true, record, rate: true });
    expect(m.text).not.toMatch(/congrat/i);
    expect(m.text).not.toContain(REVIEW_LINE);
    expectSteps(m.text, nextStepsFor({ program: "perm", caseNumber: CASE, status: "DENIED", isFinal: true, approved: false, ...record, channel: "telegram" }));
    // The chat's follow ends with the decision, so the steps never say we'll go on watching or email anyone.
    expect(m.text).not.toMatch(/still watching|email you/);
    expect(m.rating).toBe("case");
    expect(m.review).toBeUndefined();
  });

  it("gives a withdrawal no congratulations and no steps, since the email has none, and still asks for a rating", () => {
    const m = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "WITHDRAWN", isFinal: true, record, rate: true });
    expect(m.text).not.toMatch(/congrat/i);
    expect(m.text).not.toContain("What comes next:");
    expect(m.text).toContain(RATING_QUESTION);
    expect(m.review).toBeUndefined();
  });

  it("asks for no rating on a move that isn't a decision, or while the email's rating switch is off", () => {
    expect(caseMessage({ caseNumber: CASE, from: "IN PROCESS", to: "ANALYST REVIEW", isFinal: false, rate: true }).rating).toBeUndefined();
    const off = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "CERTIFIED", isFinal: true, record, rate: false });
    expect(off.rating).toBeUndefined();
    expect(off.text).not.toContain(RATING_QUESTION);
    // The congratulations, the steps and the review ask don't wait for the switch.
    expect(off.text.split("\n")[0]).toMatch(/^Congratulations! /);
    expect(off.text).toContain("What comes next:");
    expect(off.text).toContain(REVIEW_LINE);
    expect(off.review).toBe(TELEGRAM_REVIEW);
  });

  it("congratulates a receipt's approval as approved, with the email's receipt steps", () => {
    const m = receiptMessage({ receipt: R, form: "I-485", from: "Case Was Received", to: "Case Was Approved", group: "approved", rate: true });
    expect(m.text.split("\n")[0]).toBe(`Congratulations! USCIS has approved your I-485, ${R}.`);
    expectSteps(m.text, receiptNextSteps([{ form: "I-485", tone: "good", isFinal: true }]));
    expect(m.rating).toBe("receipt");
    expect(m.review).toBe(TELEGRAM_REVIEW);
  });

  it("quotes another good final status in USCIS's words, and asks for no second rating for the card's later steps", () => {
    const m = receiptMessage({ receipt: R, form: "I-485", from: "Case Was Approved", to: "Card Was Mailed To Me", group: "approved", rate: true });
    expect(m.text.split("\n")[0]).toBe(`Congratulations! USCIS now shows "Card Was Mailed To Me" for your I-485, ${R}.`);
    expect(m.rating).toBeUndefined();
    expect(m.review).toBeUndefined();
  });

  it("congratulates nobody for a card that went wrong, a denial or a move that isn't final", () => {
    for (const [to, group] of [
      ["Card Was Returned To USCIS", "approved"],
      ["Case Was Denied", "denied"],
      ["Case Was Received", "waiting"],
    ] as const) {
      expect(receiptMessage({ receipt: R, form: "I-485", from: "A", to, group, rate: true }).text, to).not.toMatch(/congrat/i);
    }
    const denied = receiptMessage({ receipt: R, form: "I-485", from: "A", to: "Case Was Denied", group: "denied", rate: true });
    expect(denied.rating).toBe("receipt");
    expect(receiptMessage({ receipt: R, form: "I-485", from: "A", to: "Case Was Received", group: "waiting", rate: true }).rating).toBeUndefined();
  });

  it("tells a wage request's chat it hears about the PERM here, where the email says email", () => {
    const pwd = "P-100-26001-123456";
    const chat = caseMessage({ caseNumber: pwd, from: "IN PROCESS", to: "DETERMINATION ISSUED", isFinal: true, rate: true });
    expectSteps(chat.text, nextStepsFor({ program: "pwd", caseNumber: pwd, status: "DETERMINATION ISSUED", isFinal: true, approved: true, channel: "telegram" }));
    expect(chat.text).toContain("we'll send its case number here");
    expect(nextStepsFor({ program: "pwd", caseNumber: pwd, status: "DETERMINATION ISSUED", isFinal: true, approved: true })!.steps[1]!.body).toContain("we'll email you its case number");
  });

  it("uses the congratulations note's own rule for who is congratulated", () => {
    // An E-3 LCA's certification earns no note, so no congratulations here either.
    const e3 = "I-203-26001-123456";
    expect(noteProgram(e3, "CERTIFIED")).toBeNull();
    expect(caseMessage({ caseNumber: e3, from: "IN PROCESS", to: "CERTIFIED", isFinal: true, rate: true }).text).not.toMatch(/congrat/i);
    expect(receiptGoodNews("approved", "Card Was Destroyed")).toBe(false);
    expect(receiptGoodNews("approved", "Case Was Approved")).toBe(true);
  });

  it("are words a person reads: an exclamation only after Congratulations and in the review ask, no em dash", () => {
    const m = caseMessage({ caseNumber: CASE, from: "ANALYST REVIEW", to: "CERTIFIED", isFinal: true, record, rate: true });
    expect(m.text).not.toContain("—");
    const bangs = m.text.match(/\S+!/g) ?? [];
    expect(bangs).toEqual(["Congratulations!", "lot!"]);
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
