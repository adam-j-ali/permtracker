import { describe, expect, it } from "vitest";

import statusGroups from "../../../scripts/data/status_groups.json";

import {
  dayHoldSentence,
  decisionSentence,
  employerMoves,
  heldRanking,
  HOLD_PERM_ONLY,
  holdAnswer,
  movesByDay,
  holdSentence,
  holdSincePhrase,
  HOLD_STATUS,
  lastCertifiedLine,
  moveSentence,
  nationalShare,
  parseEmployerStagesDoc,
  rankByReview,
  rankByShare,
  workedLabel,
  type EmployerStageRow,
} from "../employerStages";

const row = (name: string, pending: number, byStatus: Record<string, number>, slug: string | null = null): EmployerStageRow => {
  const review = Object.entries(byStatus).filter(([s]) => s !== "ANALYST REVIEW").reduce((a, [, n]) => a + n, 0);
  return { name, slug, pending, review, share: pending ? review / pending : 0, byStatus };
};

const big = row("Cognizant", 1832, { "APPLICATION ON HOLD": 1831, "ANALYST REVIEW": 1 }, "cognizant");
const mid = row("Acme", 400, { "ANALYST REVIEW": 380, "RFI ISSUED": 20 }, "acme");
const tiny = row("Two Cases LLC", 2, { "APPLICATION ON HOLD": 2 });
const clean = row("Clean Co", 900, { "ANALYST REVIEW": 900 }, "clean-co");

const doc = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    asOf: "2026-09-08",
    pendingTotal: 3134,
    nationwide: { "ANALYST REVIEW": 1281, "APPLICATION ON HOLD": 1833, "RFI ISSUED": 20 },
    minPending: 5,
    employers: [big, mid, tiny, clean],
    ...over,
  });

describe("parseEmployerStagesDoc", () => {
  it("accepts a fresh, self-consistent document", () => {
    const d = parseEmployerStagesDoc(doc(), 1_000, 1_000 + 86_400_000);
    expect(d?.employers).toHaveLength(4);
    expect(d?.nationwide["APPLICATION ON HOLD"]).toBe(1833);
  });

  it("rejects a document older than eight days, one whose statuses do not sum to its total, and malformed rows", () => {
    expect(parseEmployerStagesDoc(doc(), 0, 9 * 86_400_000)).toBeNull();
    expect(parseEmployerStagesDoc(doc({ pendingTotal: 3000 }), 0, 1)).toBeNull();
    expect(parseEmployerStagesDoc(doc({ employers: [{ name: "x" }] }), 0, 1)).toBeNull();
    expect(parseEmployerStagesDoc("{not json", 0, 1)).toBeNull();
  });
});

describe("the two rankings", () => {
  it("ranks by cases outside the normal queue, dropping employers with none", () => {
    expect(rankByReview([mid, big, clean, tiny]).map((r) => r.name)).toEqual(["Cognizant", "Acme", "Two Cases LLC"]);
  });

  it("ranks by share only above the floor, so two of two is not a signal", () => {
    expect(rankByShare([mid, big, clean, tiny]).map((r) => r.name)).toEqual(["Cognizant", "Acme"]);
    expect(rankByShare([mid, big, clean, tiny], 50, 2).map((r) => r.name)).toEqual(["Two Cases LLC", "Cognizant", "Acme"]);
  });

  it("gives an employer's share of the nationwide count at a status, and zero for an empty status", () => {
    expect(nationalShare(big, "APPLICATION ON HOLD", { "APPLICATION ON HOLD": 1833 })).toBeCloseTo(0.99891, 4);
    expect(nationalShare(big, "NORD ISSUED", { "APPLICATION ON HOLD": 1833 })).toBe(0);
  });
});

describe("the dated hold (docs written since Sep 25 2026)", () => {
  const adobe: EmployerStageRow = {
    ...row("Adobe Inc.", 218, { "APPLICATION ON HOLD": 216, "ANALYST REVIEW": 2 }, "adobe-inc"),
    holdSince: "2026-09-24",
    holdSinceCases: 215,
    holdUndated: 1,
    holdBeforeLog: 0,
  };
  const cognizant: EmployerStageRow = { ...big, holdSince: null, holdSinceCases: 0, holdUndated: 1831, holdBeforeLog: 1831 };

  it("parses the dates and the moves, and still reads a doc from before they existed", () => {
    const moves = [{ date: "2026-09-24", name: "Adobe Inc.", slug: "adobe-inc", dir: "on", to: "APPLICATION ON HOLD", n: 215 }];
    const d = parseEmployerStagesDoc(doc({ employers: [cognizant, adobe], logFrom: "2026-08-27", holdMoves: moves, pendingTotal: 2050, nationwide: { "APPLICATION ON HOLD": 2047, "ANALYST REVIEW": 3 } }), 0, 1);
    expect(d?.logFrom).toBe("2026-08-27");
    expect(d?.holdMoves).toHaveLength(1);
    const old = parseEmployerStagesDoc(doc(), 0, 1);
    expect(old?.logFrom).toBeNull();
    expect(old?.holdMoves).toEqual([]);
  });

  it("drops malformed moves without dropping the counts, and rejects a malformed date on a row", () => {
    const d = parseEmployerStagesDoc(doc({ holdMoves: [{ date: "Sep 24", name: "x", slug: null, dir: "on", to: "", n: 1 }] }), 0, 1);
    expect(d?.employers).toHaveLength(4);
    expect(d?.holdMoves).toEqual([]);
    expect(parseEmployerStagesDoc(doc({ employers: [{ ...big, holdSince: "yesterday" }], pendingTotal: 1832, nationwide: { "APPLICATION ON HOLD": 1831, "ANALYST REVIEW": 1 } }), 0, 1)).toBeNull();
  });

  it("dates a hold only with what the record supports", () => {
    expect(holdSincePhrase(adobe, "2026-08-27")).toBe("215 on hold since September 24, 2026; 1 already on hold when first recorded");
    expect(holdSincePhrase(cognizant, "2026-08-27")).toBe("on hold since before August 27, 2026, when this site's record begins");
    // never "since before" the record when the doc does not know when it began
    expect(holdSincePhrase(cognizant, null)).toBe("1,831 already on hold when first recorded");
    expect(holdSincePhrase(mid, "2026-08-27")).toBeNull();
    expect(holdSincePhrase(big, "2026-08-27")).toBeNull();
  });

  it("names where released cases went", () => {
    expect(moveSentence({ date: "2026-09-11", name: "Adobe Inc.", slug: "adobe-inc", dir: "off", to: "ANALYST REVIEW", n: 201 })).toBe("201 cases taken off hold, back to analyst review");
    expect(moveSentence({ date: "2026-09-24", name: "Adobe Inc.", slug: "adobe-inc", dir: "on", to: "APPLICATION ON HOLD", n: 215 })).toBe("215 cases put on hold");
  });
});

describe("decision batches and the keyed move list", () => {
  const hold = { date: "2026-09-24", name: "Adobe Inc.", slug: "adobe-inc", dir: "on" as const, to: "APPLICATION ON HOLD", n: 215 };
  const release = { date: "2026-09-11", name: "Adobe Inc.", slug: "adobe-inc", dir: "off" as const, to: "ANALYST REVIEW", n: 201 };
  const certified = { date: "2026-09-25", name: "Adobe Inc.", slug: "adobe-inc", to: "CERTIFIED" as const, n: 44 };
  const withdrawn = { date: "2026-09-25", name: "Small Co", slug: "small-co", to: "WITHDRAWN" as const, n: 12 };

  it("parses decisionMoves, and drops the list rather than the doc when one is malformed", () => {
    const ok = parseEmployerStagesDoc(doc({ decisionMoves: [certified] }), 1_000, 2_000);
    expect(ok?.decisionMoves).toEqual([certified]);
    const bad = parseEmployerStagesDoc(doc({ decisionMoves: [{ ...certified, to: "CERTIFIED - EXPIRED" }] }), 1_000, 2_000);
    expect(bad?.decisionMoves).toEqual([]);
    expect(bad?.employers).toHaveLength(4);
    expect(parseEmployerStagesDoc(doc(), 1_000, 2_000)?.decisionMoves).toEqual([]);
  });

  it("names who acted: DOL decides and holds, the employer withdraws", () => {
    expect(decisionSentence(certified)).toBe("DOL certified 44 of its cases");
    expect(decisionSentence({ ...certified, to: "DENIED", n: 1 })).toBe("DOL denied 1 of its cases");
    expect(decisionSentence(withdrawn)).toBe("12 of its cases were withdrawn by the employer");
    expect(decisionSentence(withdrawn)).not.toMatch(/^DOL/);
    expect(holdSentence(hold)).toBe("DOL put 215 of its cases on hold");
    expect(holdSentence(release)).toBe("DOL took 201 of its cases off hold, back to analyst review");
    expect(holdSentence({ ...release, to: "CERTIFIED", n: 6 })).toBe("DOL took 6 of its cases off hold and certified them");
    expect(holdSentence({ ...release, to: "WITHDRAWN", n: 5 })).not.toMatch(/^DOL/);
  });

  it("keys each group once and lists newest first", () => {
    const moves = employerMoves({ holdMoves: [release, hold], decisionMoves: [certified] });
    expect(moves.map((m) => m.key)).toEqual([
      "2026-09-25|decided|CERTIFIED",
      "2026-09-24|hold-on|APPLICATION ON HOLD",
      "2026-09-11|hold-off|ANALYST REVIEW",
    ]);
    expect(moves.map((m) => m.tone)).toEqual(["good", "bad", "neutral"]);
    expect(new Set(moves.map((m) => m.key)).size).toBe(moves.length);
  });
});

describe("the day DOL worked on a move", () => {
  const certified = { date: "2026-11-11", name: "Acme", slug: "acme", to: "CERTIFIED" as const, n: 76 };
  const hold = { date: "2026-11-11", name: "Acme", slug: "acme", dir: "on" as const, to: "APPLICATION ON HOLD", n: 30 };

  it("is the move's own `worked` list: the 4 AM pass records the evening before's work", () => {
    const [move] = employerMoves({ holdMoves: [], decisionMoves: [{ ...certified, worked: ["2026-11-10"] }] });
    // The key stays on the recorded day: a follower who heard this batch must not hear it again.
    expect(move!.key).toBe("2026-11-11|decided|CERTIFIED");
    expect(move!.date).toBe("2026-11-11");
    expect(move!.worked).toEqual(["2026-11-10"]);
  });

  it("is the recorded day for a move written before the list existed", () => {
    const moves = employerMoves({ holdMoves: [hold], decisionMoves: [certified] });
    expect(moves.map((m) => m.worked)).toEqual([["2026-11-11"], ["2026-11-11"]]);
  });

  it("groups the hold moves a page lists by the day DOL worked", () => {
    const days = movesByDay([{ ...hold, worked: ["2026-11-10"] }, { ...hold, name: "Other", slug: "other", date: "2026-11-10" }]);
    expect(days.map((d) => [d.date, d.moves.length])).toEqual([["2026-11-10", 2]]);
  });

  it("names both days for a batch seen on both sides of the morning line", () => {
    expect(workedLabel(["2026-11-10", "2026-11-11"], (d) => d.slice(5))).toBe("11-10 and 11-11");
    expect(workedLabel(["2026-11-10"], (d) => d.slice(5))).toBe("11-10");
  });

  it("reads a doc carrying `worked`, and refuses one whose list isn't dates", () => {
    const read = (worked: unknown) => parseEmployerStagesDoc(doc({ decisionMoves: [{ ...certified, worked }] }), 1_000, 2_000);
    expect(read(["2026-11-10"])?.decisionMoves[0]?.worked).toEqual(["2026-11-10"]);
    expect(read(["yesterday"])?.decisionMoves).toEqual([]);
    expect(read([])?.decisionMoves).toEqual([]);
  });
});

describe("the news lead: moves grouped by day, and who is on hold now", () => {
  const mv = (date: string, name: string, n: number, dir: "on" | "off" = "on", to = dir === "on" ? "APPLICATION ON HOLD" : "ANALYST REVIEW") =>
    ({ date, name, slug: name.toLowerCase().replace(/\W+/g, "-"), dir, to, n });

  it("groups moves by day, newest first, biggest move first within a day", () => {
    const days = movesByDay([
      mv("2026-09-24", "Adobe", 215),
      mv("2026-10-08", "Capgemini", 169),
      mv("2026-10-08", "Microsoft", 598),
      mv("2026-10-08", "Adobe", 10),
    ]);
    expect(days.map((d) => d.date)).toEqual(["2026-10-08", "2026-09-24"]);
    expect(days[0]!.moves.map((m) => m.name)).toEqual(["Microsoft", "Capgemini", "Adobe"]);
  });

  it("says a day's holds and releases in one plain sentence each", () => {
    const [day] = movesByDay([
      mv("2026-10-08", "Microsoft", 598),
      mv("2026-10-08", "Capgemini", 169),
      mv("2026-10-08", "Adobe", 10),
      mv("2026-10-08", "Maplebear", 14, "off"),
    ]);
    expect(dayHoldSentence(day!)).toBe(
      "DOL put PERM cases on hold at Microsoft (598), Capgemini (169) and Adobe (10). It took 14 cases at Maplebear off hold, back to analyst review.",
    );
  });

  it("handles one employer, and a day of releases only", () => {
    expect(dayHoldSentence(movesByDay([mv("2026-09-24", "Adobe", 215)])[0]!)).toBe("DOL put 215 PERM cases at Adobe on hold.");
    expect(dayHoldSentence(movesByDay([mv("2026-09-11", "Adobe", 201, "off"), mv("2026-09-11", "Maplebear", 14, "off")])[0]!)).toBe(
      "DOL took 201 cases at Adobe off hold, back to analyst review. It took 14 cases at Maplebear off hold, back to analyst review.",
    );
  });

  it("ranks employers by cases on hold, five or more, biggest first", () => {
    const r = heldRanking([big, mid, tiny, clean, row("Adobe", 226, { "APPLICATION ON HOLD": 226 }, "adobe")]);
    expect(r.map((x) => x.name)).toEqual(["Cognizant", "Adobe"]);
  });
});

describe("the held employers the census leaves out (docs written since Dec 13 2026)", () => {
  const small: EmployerStageRow = {
    ...row("Small Held LLC", 3, { "APPLICATION ON HOLD": 2, "ANALYST REVIEW": 1 }, "small-held"),
    holdSince: "2026-10-08",
    holdSinceCases: 2,
    holdUndated: 0,
    holdBeforeLog: 0,
  };

  it("reads the list, and says when a doc predates it", () => {
    expect(parseEmployerStagesDoc(doc({ alsoHeld: [small] }), 0, 1)?.alsoHeld).toEqual([small]);
    expect(parseEmployerStagesDoc(doc({ alsoHeld: [] }), 0, 1)?.alsoHeld).toEqual([]);
    expect(parseEmployerStagesDoc(doc(), 0, 1)?.alsoHeld).toBeNull();
  });

  it("drops a malformed list without dropping the counts: no hold may then be ruled out", () => {
    const d = parseEmployerStagesDoc(doc({ alsoHeld: [{ name: "x" }] }), 0, 1);
    expect(d?.employers).toHaveLength(4);
    expect(d?.alsoHeld).toBeNull();
  });
});

describe("holdAnswer: one employer, in one line", () => {
  const kroger: EmployerStageRow = {
    ...row("THE KROGER CO.", 20, { "APPLICATION ON HOLD": 20 }, "the-kroger-co"),
    holdSince: "2026-12-10",
    holdSinceCases: 20,
    holdUndated: 0,
    holdBeforeLog: 0,
  };
  const adobe: EmployerStageRow = {
    ...row("Adobe Inc.", 218, { "APPLICATION ON HOLD": 216, "ANALYST REVIEW": 2 }, "adobe-inc"),
    holdSince: "2026-09-24",
    holdSinceCases: 215,
    holdUndated: 1,
    holdBeforeLog: 0,
  };
  const cognizant: EmployerStageRow = { ...big, holdSince: null, holdSinceCases: 0, holdUndated: 1831, holdBeforeLog: 1831 };
  const appeals = row("Appeals Co", 30, { "ANALYST REVIEW": 24, "RFI ISSUED": 3, "BALCA APPEALS": 2, "NORD ISSUED": 1 }, "appeals-co");
  const small: EmployerStageRow = {
    ...row("Small Held LLC", 3, { "APPLICATION ON HOLD": 2, "ANALYST REVIEW": 1 }, "small-held"),
    holdSince: "2026-10-08",
    holdSinceCases: 2,
    holdUndated: 0,
    holdBeforeLog: 0,
  };
  const lookup = {
    employers: [cognizant, adobe, kroger, appeals, mid, clean, tiny],
    alsoHeld: [small],
    logFrom: "2026-08-27",
    asOf: "2026-09-08",
  };

  it("gives the held count, the pending count and the day the hold began", () => {
    // Act
    const a = holdAnswer({ slug: "the-kroger-co", name: "The Kroger Co." }, lookup);
    // Assert
    expect(a).toMatchObject({ kind: "held", text: "The Kroger Co.: 20 of 20 pending PERM cases on hold since December 10, 2026." });
  });

  it("says a hold began before the record when it did, and splits a hold the record dates two ways", () => {
    expect(holdAnswer({ slug: "cognizant", name: "Cognizant" }, lookup).text).toBe(
      "Cognizant: 1,831 of 1,832 pending PERM cases on hold since before August 27, 2026, when this site's record begins.",
    );
    expect(holdAnswer({ slug: "adobe-inc", name: "Adobe Inc." }, lookup).text).toBe(
      "Adobe Inc.: 216 of 218 pending PERM cases on hold (215 on hold since September 24, 2026; 1 already on hold when first recorded).",
    );
  });

  it("finds a small held employer the census leaves out", () => {
    expect(holdAnswer({ slug: "small-held", name: "Small Held LLC" }, lookup)).toMatchObject({
      kind: "held",
      text: "Small Held LLC: 2 of 3 pending PERM cases on hold since October 8, 2026.",
    });
  });

  it("finds a row the census keys by name alone, by its spelling", () => {
    const a = holdAnswer({ slug: "two-cases-llc", name: "two  cases llc" }, lookup);
    expect(a).toMatchObject({ kind: "held", text: "two  cases llc: 2 of 2 pending PERM cases on hold." });
  });

  it("says what the record of its day shows, with where its cases are, for a listed employer with none held", () => {
    expect(holdAnswer({ slug: "clean-co", name: "Clean Co" }, lookup)).toMatchObject({
      kind: "clear",
      text: "Clean Co: DOL's record of September 8, 2026 doesn't show its PERM filings on hold. Its 900 pending PERM cases are in DOL's normal queue.",
    });
    expect(holdAnswer({ slug: "acme", name: "Acme" }, lookup).text).toBe(
      "Acme: DOL's record of September 8, 2026 doesn't show its PERM filings on hold. 380 of its 400 pending PERM cases are in DOL's normal queue; 20 at RFI.",
    );
    expect(holdAnswer({ slug: "appeals-co", name: "Appeals Co" }, lookup).text).toBe(
      "Appeals Co: DOL's record of September 8, 2026 doesn't show its PERM filings on hold. 24 of its 30 pending PERM cases are in DOL's normal queue; 3 at RFI, 3 under appeal.",
    );
  });

  it("says the record doesn't show a hold for an employer on neither list, when the doc lists every held employer", () => {
    expect(holdAnswer({ slug: "nobody-inc", name: "Nobody Inc" }, lookup)).toMatchObject({
      kind: "clear",
      text: "Nobody Inc: DOL's record of September 8, 2026 doesn't show its PERM filings on hold.",
    });
  });

  it("never says a hold isn't shown from a doc that predates the list of every held employer", () => {
    // Act
    const a = holdAnswer({ slug: "nobody-inc", name: "Nobody Inc" }, { ...lookup, alsoHeld: null });
    // Assert
    expect(a).toEqual({
      kind: "unlisted",
      text: "Nobody Inc isn't among the 7 employers this count lists, the ones with the most PERM cases outside DOL's normal queue.",
    });
  });

  it("puts no possessive on the name DOL prints", () => {
    for (const pick of [
      { slug: "the-kroger-co", name: "The Kroger Co." },
      { slug: "clean-co", name: "Clean Co" },
      { slug: "nobody-inc", name: "Nobody Inc" },
    ]) {
      const text = holdAnswer(pick, lookup).text;
      expect(text.startsWith(`${pick.name}: `) || text.startsWith(`${pick.name} isn't`)).toBe(true);
      expect(text).not.toMatch(new RegExp(`${pick.name.replace(/\./g, "\\.")}['\u2019]s`));
    }
  });
});

describe("employers slower than their filing months", () => {
  const behind = { front: "2026-05", from: "2025-05", filed: 200, waiting: 30, employers: [{ name: "Slow Co", slug: "slow-co", filed: 20, waiting: 10, expected: 3 }] };
  it("reads the part, and leaves the counts standing when it's missing or malformed", () => {
    expect(parseEmployerStagesDoc(doc({ behind }), 0, 1)?.behind).toEqual(behind);
    expect(parseEmployerStagesDoc(doc(), 0, 1)?.behind).toBeNull();
    const more = { ...behind, employers: [{ ...behind.employers[0], waiting: 21 }] };
    const bad = parseEmployerStagesDoc(doc({ behind: more }), 0, 1);
    expect(bad?.behind).toBeNull();
    expect(bad?.pendingTotal).toBeGreaterThan(0);
  });
});

describe("how long a held employer has gone without a certification", () => {
  const held = { name: "Big Hold Inc", slug: "big-hold", pending: 40, review: 40, share: 1, byStatus: { [HOLD_STATUS]: 40 } };
  it("counts to the record's own day, and words a day our check saw as one we saw", () => {
    expect(lastCertifiedLine({ ...held, lastCertified: "2026-09-09" }, "2026-12-23")).toBe(
      "DOL last certified one of its cases on September 9, 2026, 105 days before this record.",
    );
    expect(lastCertifiedLine({ ...held, lastCertified: "2026-12-22", lastCertifiedSeen: true }, "2026-12-23")).toBe(
      "We last saw one of its cases certified on December 22, 2026, 1 day before this record.",
    );
    expect(lastCertifiedLine(held, "2026-12-23")).toBeNull();
  });
  it("rides on a held answer only", () => {
    const lookup = { employers: [{ ...held, lastCertified: "2026-09-09" }], alsoHeld: [], logFrom: null, asOf: "2026-12-23" };
    expect(holdAnswer({ slug: "big-hold", name: "Big Hold Inc" }, lookup).certified).toContain("105 days");
    expect(holdAnswer({ slug: "other", name: "Other" }, lookup)).not.toHaveProperty("certified");
  });
});

describe("which programs can show an employer stopped", () => {
  const stopped = (words: object) => Object.keys(words).filter((w) => /HOLD|SUSPEN|DEBAR|STOPPED|BARRED/i.test(w));
  it("is PERM alone, by every status DOL's records use, and the check says so", () => {
    const { perm, pwd, lca, seasonal } = statusGroups.dol.words;
    expect(stopped(perm)).toEqual([HOLD_STATUS]);
    // A new word here means a program can show it now: answer from it, and change the sentence.
    expect([pwd, lca, seasonal].flatMap(stopped)).toEqual([]);
    for (const program of ["wage requests", "LCAs", "H-2A", "H-2B", "CW-1"]) expect(HOLD_PERM_ONLY).toContain(program);
    expect(HOLD_PERM_ONLY).not.toMatch(/not (suspended|on hold|barred)/i);
  });
});
