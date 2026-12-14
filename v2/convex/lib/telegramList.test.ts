import { describe, expect, it } from "vitest";

import { chooseFollows, pickToStop, readListAsk, type ChatFollow } from "./telegramList";
import { listReply, STOP_LINE } from "./telegramWords";

/**
 * /list's filters and sorts, and /stop with words (convex/lib/telegramList.ts): what a chat's words ask for, which of
 * its follows that keeps and in what order, and which one a stop names. Pure, so the webhook's tests only check the
 * wiring.
 */

const PERM = "G-100-26001-123456";
const PWD = "P-100-26002-222222";
const LCA = "I-200-26003-333333";
const H2 = "H-300-26004-444444";
// Safe numbers only: online receipts in the IOE00000000 family, a service center's in a year never issued.
const I485 = "IOE0000000012";
const I140 = "IOE0000000034";
const I129 = "WAC3590000001";
const BLOCK = "IOE09366";

const DAY = 86_400_000;
const follows: ChatFollow[] = [
  { id: "a", target: { kind: "case", caseNumber: PERM }, status: "ANALYST REVIEW", createdAt: 1 * DAY, movedAt: 9 * DAY },
  { id: "b", target: { kind: "case", caseNumber: PWD }, status: "DETERMINATION ISSUED", decided: true, createdAt: 2 * DAY, movedAt: 3 * DAY },
  { id: "c", target: { kind: "case", caseNumber: LCA }, status: "CERTIFIED", decided: true, createdAt: 3 * DAY },
  { id: "d", target: { kind: "case", caseNumber: H2 }, createdAt: 4 * DAY },
  { id: "e", target: { kind: "receipt", receipt: I485, form: "I-485" }, status: "Case Was Approved", group: "approved", form: "I-485", createdAt: 5 * DAY, movedAt: 12 * DAY },
  { id: "f", target: { kind: "receipt", receipt: I140 }, status: "Request for Evidence Was Sent", group: "rfe", form: "I-140", createdAt: 6 * DAY, movedAt: 11 * DAY },
  { id: "g", target: { kind: "receipt", receipt: I129 }, status: "Case Was Denied", group: "denied", form: "I-129", createdAt: 7 * DAY },
  { id: "h", target: { kind: "block", block: BLOCK, form: "I-485" }, createdAt: 8 * DAY },
  { id: "i", target: { kind: "bulletin", category: "EB2", country: "india" }, createdAt: 9 * DAY, movedAt: 10 * DAY },
  { id: "j", target: { kind: "queue", queue: "perm", filingMonth: "2025-11" }, createdAt: 10 * DAY },
  { id: "k", target: { kind: "employer", employer: "acme-corp", employerName: "ACME CORP" }, createdAt: 11 * DAY },
];
const ids = (list: readonly ChatFollow[]) => list.map((f) => f.id).join("");
const pick = (text: string) => ids(chooseFollows(follows, readListAsk(text)));

describe("what /list's words ask for", () => {
  it("keeps everything, in the order followed, with no words", () => {
    expect(pick("")).toBe("abcdefghijk");
    expect(pick("all")).toBe("abcdefghijk");
  });

  it("filters by kind: DOL cases and each program, receipts and each form, blocks, lines, queues, employers", () => {
    expect(pick("cases")).toBe("abcd");
    expect(pick("perm")).toBe("a");
    expect(pick("wage requests")).toBe("b");
    expect(pick("lca")).toBe("c");
    expect(pick("h-2")).toBe("d");
    // An H-1B is its LCA and its I-129 petition.
    expect(pick("h-1b")).toBe("cg");
    expect(pick("receipts")).toBe("efg");
    expect(pick("uscis")).toBe("efg");
    // A form names its receipts and the follows of that form's cases in a block.
    expect(pick("i-485")).toBe("eh");
    expect(pick("NIW")).toBe("f");
    expect(pick("blocks")).toBe("h");
    expect(pick("bulletin")).toBe("i");
    expect(pick("queue")).toBe("j");
    expect(pick("employers")).toBe("k");
    // Two kinds: either.
    expect(pick("perm receipts")).toBe("aefg");
  });

  it("filters by status, on the cases and receipts that have one", () => {
    expect(pick("approved")).toBe("bce");
    expect(pick("denied")).toBe("g");
    expect(pick("rfe")).toBe("f");
    expect(pick("decided")).toBe("bceg");
    // Only what has a status read: a case not read yet is neither.
    expect(pick("pending")).toBe("af");
    expect(pick("waiting")).toBe("af");
    // A kind and a status: both.
    expect(pick("receipts approved")).toBe("e");
    expect(pick("cases approved")).toBe("bc");
  });

  it("finds by any part of a number, a line or a name", () => {
    expect(pick("IOE0")).toBe("efh");
    expect(pick("IOE00")).toBe("ef");
    expect(pick("india")).toBe("i");
    expect(pick("acme")).toBe("k");
    expect(pick("receipts 0012")).toBe("e");
    expect(pick("nothing-like-this")).toBe("");
  });

  it("sorts newest news first, by number, or in the order followed", () => {
    // The newest news first (a receipt's newest status, or the last message told), then the newest followed.
    expect(pick("newest")).toBe("efiabkjhgdc");
    expect(pick("newest first")).toBe("efiabkjhgdc");
    expect(pick("oldest")).toBe("abcdefghijk");
    expect(pick("receipts newest")).toBe("efg");
    // By its number, line or name, A to Z.
    expect(pick("number")).toBe("kiadcefhbjg");
    expect(pick("a-z")).toBe("kiadcefhbjg");
  });

  it("says whether anything narrows the list, and keeps the words to say back", () => {
    expect(readListAsk("")).toMatchObject({ filtered: false, sort: "followed" });
    expect(readListAsk("newest")).toMatchObject({ filtered: false, sort: "newest" });
    expect(readListAsk("Receipts  approved")).toMatchObject({ filtered: true, words: "receipts approved" });
    expect(readListAsk("x".repeat(500)).words.length).toBeLessThanOrEqual(60);
  });
});

describe("the follow /stop's words name", () => {
  it("is the one whose number or line it is", () => {
    expect(ids(pickToStop({ kind: "case", caseNumber: PERM }, PERM, follows))).toBe("a");
    expect(ids(pickToStop({ kind: "receipt", receipt: I485 }, I485, follows))).toBe("e");
    expect(ids(pickToStop({ kind: "bulletin", category: "EB2", country: "india" }, "EB-2 India", follows))).toBe("i");
  });

  it("is found by kind or a part of its name when it's the only match", () => {
    expect(ids(pickToStop(null, "acme", follows))).toBe("k");
    expect(ids(pickToStop(null, "queue", follows))).toBe("j");
  });

  it("names every match when the words fit more than one, and none when they fit nothing or narrow nothing", () => {
    expect(ids(pickToStop(null, "receipts", follows))).toBe("efg");
    expect(ids(pickToStop(null, "IOE0", follows))).toBe("efh");
    expect(ids(pickToStop(null, "not-followed", follows))).toBe("");
    expect(ids(pickToStop(null, "newest", follows))).toBe("");
    expect(ids(pickToStop({ kind: "case", caseNumber: "G-100-26009-999999" }, "G-100-26009-999999", follows))).toBe("");
  });
});

describe("/list's answer", () => {
  it("names each follow with its form and the status last read, and how to filter and stop", () => {
    const text = listReply(chooseFollows(follows, readListAsk("receipts")), { total: follows.length, ask: readListAsk("receipts") });
    expect(text.split("\n").slice(0, 4)).toEqual([
      "3 of this chat's 11 alerts match “receipts”:",
      `- USCIS receipt ${I485} (I-485): Case Was Approved`,
      `- USCIS receipt ${I140} (I-140): Request for Evidence Was Sent`,
      `- USCIS receipt ${I129} (I-129): Case Was Denied`,
    ]);
    expect(text).toContain("/list receipts");
    expect(text).toContain("/stop and its number");
    expect(text.endsWith(STOP_LINE)).toBe(true);
  });

  it("says the whole list plainly, and a sort without a filter", () => {
    expect(listReply(follows.slice(0, 1), { total: 1, ask: readListAsk("") }).split("\n")[0]).toBe("This chat follows one alert:");
    expect(listReply(follows, { total: 11, ask: readListAsk("newest") }).split("\n")[0]).toBe("This chat follows 11 alerts, newest news first:");
  });

  it("says when nothing matches, and how to start when the chat follows nothing", () => {
    expect(listReply([], { total: 11, ask: readListAsk("denied lca") }).split("\n")[0]).toBe("None of this chat's 11 alerts match “denied lca”. /list shows them all.");
    expect(listReply([], { total: 0, ask: readListAsk("") })).toMatch(/^This chat doesn't follow anything yet/);
  });

  it("keeps the old shape for a follow with no status yet", () => {
    expect(listReply([{ target: { kind: "case", caseNumber: PERM }, createdAt: 1 }], { total: 1, ask: readListAsk("") }).split("\n")[1]).toBe(`- DOL case ${PERM}`);
  });
});
