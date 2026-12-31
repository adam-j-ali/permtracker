import { describe, expect, it } from "vitest";

import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { finishedMoves, MOVE_KINDS, movesByKind, movesDays, movesSentence, type DailyMovesDoc } from "@/lib/uscisMoves";
import table from "../../../scripts/data/uscis_move_kinds.json";

const kinds = MOVE_KINDS.map((k) => k.key);
const row = (over: Partial<Record<(typeof kinds)[number], number>>) => kinds.map((k) => over[k] ?? 0);
const doc = (days: number[][]): DailyMovesDoc => ({ from: "2026-12-18", to: "2026-12-22", settled: "2026-12-19", kinds, forms: { "": days, "I-140": days.map(() => row({ approved: 1 })) } });

describe("what USCIS did each day", () => {
  const days = movesDays(doc([row({ approved: 100 }), row({ approved: 90, paper: 10 }), row({}), row({ moved: 40 }), row({ approved: 60, paper: 40 })]), null)!;

  it("keeps paperwork apart from the steps", () => {
    expect(days.map((d) => [d.total, d.steps])).toEqual([[100, 100], [100, 90], [0, 0], [40, 40], [100, 60]]);
  });

  it("marks the days our checks haven't finished with", () => {
    expect(days.map((d) => d.settling)).toEqual([false, false, true, true, true]);
  });

  it("says the busiest day and how much was paperwork, naming only finished days", () => {
    expect(movesSentence(days)).toBe(
      "The receipts we check showed 340 status changes from Dec 18 to Dec 22, 2026. The busiest day was Dec 18, with 100. Paperwork only, where USCIS moved a file or reworded a status and nothing happened in the case, was 15% of them.",
    );
  });

  it("names a finished day that was largely paperwork", () => {
    const got = movesDays(doc([row({ approved: 100 }), row({ approved: 60, paper: 40 }), row({ approved: 50 })]), null)!;
    expect(movesSentence(got)).toContain("was 16% of them, and 40% on Dec 19.");
  });

  it("gives a table or a message the finished days alone, inside the days asked for", () => {
    const d = doc([row({ approved: 200, card: 30 }), row({ approved: 190, paper: 100 }), row({ approved: 900 }), row({}), row({})]);
    expect(finishedMoves(d, null)!.map((x) => x.day)).toEqual(["2026-12-18", "2026-12-19"]);
    expect(finishedMoves(d, null, { from: "2026-12-19", to: "2026-12-22" })!.map((x) => x.day)).toEqual(["2026-12-19"]);
    expect(finishedMoves(d, null, { from: "2026-12-20", to: "2026-12-22" })).toBeNull();
    expect(finishedMoves(null, null)).toBeNull();
  });

  it("counts the steps by kind, with the paperwork on its own", () => {
    const d = doc([row({ approved: 200, card: 30 }), row({ approved: 190, paper: 100 })]);
    expect(movesByKind(finishedMoves(d, null)!, null)).toBe(
      "From Dec 18 to Dec 19, 2026, the receipts we check showed 420 steps in cases: 390 approved; 30 card or papers on the way. Another 100 status changes were paperwork only: USCIS moved a file or reworded a status, and nothing happened in the case.",
    );
    expect(movesByKind(finishedMoves(doc([row({ paper: 250 })]), null)!, "I-485")).toMatch(/^On Dec 18, 2026, the receipts we check showed no steps in I-485 cases\. Another 250/);
  });

  it("draws nothing for a form with a handful of changes, or one never counted", () => {
    expect(movesDays(doc([row({}), row({}), row({}), row({}), row({})]), "I-140")).toBeNull();
    expect(movesDays(doc([]), "N-400")).toBeNull();
    expect(movesDays(null, null)).toBeNull();
  });
});

it("every title the table sorts is a status the site explains, so a reworded one is noticed", () => {
  const known = new Set(USCIS_STATUS_GROUPS.flatMap((g) => g.titles));
  expect(Object.keys(table.titles).filter((t) => !known.has(t))).toEqual([]);
});
