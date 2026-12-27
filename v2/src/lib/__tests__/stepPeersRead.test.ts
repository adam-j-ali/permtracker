import { describe, expect, it } from "vitest";

import { MARKS } from "../stepPeers";
import { parseDolWaits, parsePeerSteps, parseRecruitmentWaits, premiumPeers } from "../stepPeersRead";

const marks = MARKS.map((m) => m);

describe("the stored groups", () => {
  it("reads whole groups and leaves out one missing a mark", () => {
    const body = JSON.stringify({ today: "2026-12-26", steps: { "i485-gc": { "": { r6: [40, marks, [1, 2]], r24: [40, marks.slice(1)] }, "office:SFV": { r6: [25, marks] } } } });
    expect(parsePeerSteps(body)?.steps["i485-gc"]).toEqual({ "": { r6: [40, marks, [1, 2]] }, "office:SFV": { r6: [25, marks] } });
  });

  it("answers nothing for a row that's missing or broken, so a page shows no comparison", () => {
    for (const body of [null, "", "{", "[]", JSON.stringify({ steps: {} })]) expect(parsePeerSteps(body)).toBeNull();
    for (const body of [null, "{", JSON.stringify({ perm: { through: "2026-12-24" } })]) expect(parseDolWaits(body)).toBeNull();
  });

  it("reads DOL's two programs, with a filing month left out until it's whole", () => {
    const side = { through: "2026-12-24", filed: { "2025-02": [9000, marks], "2025-03": [10, []] }, decided: {}, now: { m: "2026-11", bars: [30, 4, 5] } };
    const d = parseDolWaits(JSON.stringify({ asOf: "2026-12-26", perm: side, pwd: { ...side, now: null } }));
    expect(Object.keys(d!.perm.filed)).toEqual(["2025-02"]);
    expect(d!.perm.now).toEqual({ m: "2026-11", bars: [30, 4, 5] });
    expect(d!.pwd.now).toBeNull();
  });
});

describe("recruitment's states", () => {
  it("reads whole groups, and nothing from a row that's missing, broken or from before the states", () => {
    const doc = { asOf: "2026-09-30", from: "2024-05", to: "2025-04", groups: { "": [9000, marks, 8000, 500], TX: [400, marks, 390, 5], WA: [10, [], 1, 1], OR: [400, marks] } };
    expect(parseRecruitmentWaits(JSON.stringify(doc))).toEqual({ from: "2024-05", to: "2025-04", groups: { "": { cell: [9000, marks], certified: 8000, denied: 500 }, TX: { cell: [400, marks], certified: 390, denied: 5 } } });
    const noCountry = { ...doc, groups: { TX: doc.groups.TX } };
    for (const body of [null, "{", "{}", JSON.stringify({ months: { "2024-12": [6540, marks] } }), JSON.stringify(noCountry)]) expect(parseRecruitmentWaits(body)).toBeNull();
  });
});

describe("premium I-140s", () => {
  const week = (from: string, at: Record<number, number>) => [from, Array.from({ length: 16 }, (_, d) => at[d] ?? 0)];
  const doc = (weeks: unknown[]) => ({ cap: 15, weeks }) as unknown as Parameters<typeof premiumPeers>[0];

  it("counts the newest four weeks only, half done by the middle day", () => {
    const p = premiumPeers(doc([week("2026-11-09", { 1: 1000 }), week("2026-11-16", { 8: 50 }), week("2026-11-23", { 10: 30 }), week("2026-11-30", { 12: 10 }), week("2026-12-07", { 15: 10 })]))!;
    expect(p).toMatchObject({ from: "2026-11-16", to: "2026-12-13" });
    expect(p.cell[0]).toBe(100);
    expect(p.cell[1][MARKS.indexOf(50)]).toBe(8);
    expect(p.cell[1][MARKS.indexOf(90)]).toBe(12);
  });

  it("says nothing with no weeks", () => {
    expect(premiumPeers(null)).toBeNull();
    expect(premiumPeers(doc([]))).toBeNull();
    expect(premiumPeers(doc([week("2026-12-07", {})]))).toBeNull();
  });
});
