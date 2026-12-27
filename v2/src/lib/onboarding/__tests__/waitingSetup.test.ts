import { describe, expect, it } from "vitest";

import { MANAGING_STAGES, MAX_SETUP_ASKS, setupAsks, setupProgress, setupStart, waitingCount } from "../waitingSetup";

/**
 * Setup for someone waiting on their own green card: a bar that is never empty and fills only at the end, and after
 * the number only the facts the road still lacks, at most two, the filing day first when there's no number.
 */

describe("setupProgress: the bar starts part full and fills only at the end", () => {
  it("is never empty on the first question, and says the account is already made", () => {
    // Act
    const first = setupProgress("goal");
    // Assert
    expect(first.share).toBeGreaterThan(0.2);
    expect(first.words).toBe("Account made");
    expect(first.question).toEqual({ at: 1, of: 3 });
  });

  it("grows at every screen, within a stage too, and is full only on the home", () => {
    // Arrange
    const screens = [
      setupProgress("goal"),
      setupProgress("number"),
      setupProgress("line"),
      setupProgress("line", 0.5),
      setupProgress("line", 0.99),
      setupProgress("home"),
    ];
    // Act
    const shares = screens.map((s) => s.share);
    // Assert
    for (let i = 1; i < shares.length; i++) expect(shares[i]!).toBeGreaterThan(shares[i - 1]!);
    expect(shares.slice(0, -1).every((s) => s < 1)).toBe(true);
    expect(shares.at(-1)).toBe(1);
  });

  it("counts down near the end: 2 to go, last one, all set", () => {
    expect(setupProgress("number").words).toBe("2 to go");
    expect(setupProgress("line").words).toBe("Last one");
    expect(setupProgress("home").words).toBe("All set");
    expect(setupProgress("home").question).toBeNull();
  });

  it("counts the questions left on the waiting side, and the count never goes back up", () => {
    for (let asks = 0; asks <= MAX_SETUP_ASKS; asks++) {
      const counts = [
        waitingCount("goal"),
        waitingCount("number"),
        waitingCount("answer", asks),
        ...Array.from({ length: asks }, (_, at) => waitingCount("line", asks, at)),
      ];
      const lefts = counts.map((c) => c.left);
      for (let i = 1; i < lefts.length; i++) expect(lefts[i]!, `${asks} asked`).toBeLessThanOrEqual(lefts[i - 1]!);
      // The last question asked is the one that says so, and the road itself is no question.
      if (asks > 0) expect(counts.at(-1)).toEqual({ left: 1, question: { at: 2 + asks, of: 2 + asks } });
      expect(counts[2]!.question).toBeNull();
    }
    expect(setupProgress("line", 0, undefined, waitingCount("answer", 2)).words).toBe("2 to go");
    expect(setupProgress("line", 0.6, undefined, waitingCount("line", 2, 1)).words).toBe("Last one");
    expect(setupProgress("line", 0, undefined, waitingCount("answer", 0)).words).toBe("Almost done");
  });

  it("draws the case manager's stages the same way: the account made, then the job, the cases, the preview, the dashboard", () => {
    // Act
    const screens = (["role", "cases", "preview", "home"] as const).map((s) => setupProgress(s, 0, MANAGING_STAGES));
    // Assert
    expect(screens.map((s) => s.words)).toEqual(["Account made", "2 to go", "Last one", "All set"]);
    expect(screens[0]!.share).toBeGreaterThan(0.2);
    for (let i = 1; i < screens.length; i++) expect(screens[i]!.share).toBeGreaterThan(screens[i - 1]!.share);
    expect(screens.at(-1)!.share).toBe(1);
  });
});

const road = (fields: Record<string, unknown>) => ({ _id: "road", _creationTime: 1, ownRoad: true, ...fields });

describe("setupAsks: only what the road still lacks, two at most", () => {
  it("asks the category and the country of birth after a PERM number filled the dates", () => {
    // Arrange: DOL's record has filled the PERM's dates; nothing about the person is known yet
    const c = road({ caseBasis: "employment", caseStatus: "eta9089", caseNumber: "G-100-26104-000000", eta9089FilingDate: "2026-04-14" });
    // Act
    const asks = setupAsks(c);
    // Assert
    expect(asks.map((a) => a.field)).toEqual(["ebCategory", "countryOfBirth"]);
  });

  it("never asks the goal or a number again", () => {
    const empty = road({});
    for (const a of setupAsks(empty)) expect(["goal", "number"]).not.toContain(a.kind);
  });

  it("asks nothing the road already holds", () => {
    // Arrange
    const c = road({ caseBasis: "employment", ebCategory: "EB-2", countryOfBirth: "IN", caseStatus: "eta9089", caseNumber: "G-100-26104-000000", eta9089FilingDate: "2026-04-14" });
    // Act
    const asks = setupAsks(c);
    // Assert
    expect(asks.map((a) => a.field)).not.toContain("ebCategory");
    expect(asks.map((a) => a.field)).not.toContain("countryOfBirth");
  });

  it("asks the filing day first when the person had no number to hand", () => {
    // Arrange: a family road started from its dates, nothing filled in
    const c = road({ caseBasis: "family", caseStatus: "i130" });
    // Act
    const asks = setupAsks(c, { noNumber: true });
    // Assert
    expect(asks[0]?.kind).toBe("date");
    expect(asks.length).toBeLessThanOrEqual(MAX_SETUP_ASKS);
  });
});

describe("setupStart: a reload opens on the first thing still unknown", () => {
  it("opens on the question with nothing saved", () => {
    expect(setupStart({ road: null, visa: false, carried: false })).toBe("goal");
  });

  it("opens on the number once the goal is saved", () => {
    expect(setupStart({ road: road({ caseBasis: "family" }), visa: false, carried: false })).toBe("number");
  });

  it("opens on the person's own road once it holds a number or a date", () => {
    expect(setupStart({ road: road({ caseBasis: "employment", caseNumber: "G-100-26104-000000" }), visa: false, carried: false })).toBe("answer");
  });

  it("opens on the number when a looked-up number is waiting in the box", () => {
    expect(setupStart({ road: null, visa: false, carried: true })).toBe("number");
  });
});
