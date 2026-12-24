/** Papers beside a shared green card timeline: refused while the switch is off, and what one must be once it's on. */
import { describe, expect, it } from "vitest";

import { paperKindsFor, validateTimeline } from "./communityTimeline";

const TODAY = "2026-12-22";
const base = { category: "eb2", i140FiledOn: "2025-10-01" };
const save = (papers: unknown, over: Record<string, unknown> = {}, open = true) =>
  validateTimeline({ ...base, ...over, papers } as never, TODAY, true, false, open);

describe("papers beside the case", () => {
  it("are refused by every save while the switch is off, and an empty list is taken", () => {
    expect(save([{ kind: "opt", filedOn: "2026-01-02" }], {}, false)).toMatchObject({ ok: false, code: "papers-held" });
    expect(save([], {}, false)).toMatchObject({ ok: true });
  });

  it("keep their days and premium, and drop a day or an answer the paper doesn't have", () => {
    const r = save([
      { kind: "i485j", filedOn: "2026-05-01", decidedOn: "2026-06-01", premium: true },
      { kind: "opt", filedOn: "2026-01-02", decidedOn: "2026-03-04", cardOn: "2026-03-12", premium: false },
    ]);
    expect(r).toMatchObject({ ok: true, value: { papers: [
      { kind: "opt", filedOn: "2026-01-02", decidedOn: "2026-03-04", cardOn: "2026-03-12", premium: false },
      { kind: "i485j", filedOn: "2026-05-01" },
    ] } });
    expect(r.ok && r.value.papers![1]).toEqual({ kind: "i485j", filedOn: "2026-05-01" });
  });

  it("refuses each one that can't be right", () => {
    const cases: [unknown, string][] = [
      [[{ kind: "passport", filedOn: "2026-01-02" }], "paper-kind"],
      [[{ kind: "opt" }], "paper-date"],
      [[{ kind: "opt", filedOn: "2027-01-02" }], "date"],
      [[{ kind: "opt", filedOn: "2026-03-02", decidedOn: "2026-03-01" }], "paper-order"],
      [[{ kind: "opt", filedOn: "2026-03-02", cardOn: "2026-03-01" }], "paper-order"],
      [[{ kind: "i539-l2", filedOn: "2026-03-02" }, { kind: "i539-visitor", filedOn: "2026-04-02" }], "paper-many"],
    ];
    for (const [papers, code] of cases) expect(save(papers), code).toMatchObject({ ok: false, code });
  });

  it("holds the later kinds until their own switch, then keeps each on the case it belongs to", () => {
    const later = [{ kind: "i130-rfe", filedOn: "2026-01-02", decidedOn: "2026-02-02" }, { kind: "o1", filedOn: "2026-03-02", premium: true }, { kind: "n400", filedOn: "2026-04-02" }];
    const family = { category: "family-ir", i140FiledOn: undefined, i130FiledOn: "2025-10-01" };
    const more = (over: Record<string, unknown>) => validateTimeline({ ...base, ...over, papers: later } as never, TODAY, true, false, true, true);
    const held = (papers: unknown) => validateTimeline({ ...base, papers } as never, TODAY, true, false, true, false);
    for (const p of later) expect(held([p])).toMatchObject({ ok: false, code: "papers-held" });
    expect(more({})).toMatchObject({ ok: true, value: { papers: [{ kind: "o1", filedOn: "2026-03-02", premium: true }, { kind: "n400" }] } });
    expect(more(family)).toMatchObject({ ok: true, value: { papers: [{ kind: "i130-rfe", decidedOn: "2026-02-02" }, { kind: "o1" }, { kind: "n400" }] } });
    expect(paperKindsFor(true, false).some((k) => k.later)).toBe(false);
    expect(paperKindsFor(false, true).map((k) => k.id)).toContain("o1");
    expect(paperKindsFor(false, true).map((k) => k.id)).not.toContain("i751");
  });

  it("holds a work permit from asylum, TPS or parole behind a switch of its own, one of each kind", () => {
    const ead = [{ kind: "ead-tps-renewal", filedOn: "2026-01-02", decidedOn: "2026-05-02", cardOn: "2026-05-12" }];
    const open = (papers: unknown) => validateTimeline({ ...base, papers } as never, TODAY, true, false, true, false, true);
    // The later papers' own switch never lets one through.
    expect(validateTimeline({ ...base, papers: ead } as never, TODAY, true, false, true, true, false)).toMatchObject({ ok: false, code: "papers-held" });
    expect(paperKindsFor(false, true, false).some((k) => k.status)).toBe(false);
    expect(paperKindsFor(true, false, true).filter((k) => k.status)).toHaveLength(6);
    expect(open(ead)).toMatchObject({ ok: true, value: { papers: ead } });
    expect(open([...ead, { kind: "ead-asylum-first", filedOn: "2026-01-02" }])).toMatchObject({ ok: true });
    expect(open([...ead, { kind: "ead-tps-first", filedOn: "2025-01-02" }])).toMatchObject({ ok: false, code: "paper-many" });
  });

  it("need a green card date beside them, and leave out an employment case's papers on a family case", () => {
    expect(save([{ kind: "opt", filedOn: "2026-01-02" }], { i140FiledOn: undefined })).toMatchObject({ ok: false, code: "no-dates" });
    const family = { category: "family-ir", i140FiledOn: undefined, i130FiledOn: "2025-10-01" };
    const r = save([{ kind: "perm-rfi", filedOn: "2026-01-02" }], family);
    expect(r.ok && r.value.papers).toBeUndefined();
    expect(save([{ kind: "perm-rfi", filedOn: "2026-01-02" }, { kind: "opt", filedOn: "2026-01-02" }], family)).toMatchObject({ ok: true, value: { papers: [{ kind: "opt" }] } });
  });
});
