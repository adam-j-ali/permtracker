/** Papers beside a shared green card timeline: refused while the switch is off, and what one must be once it's on. */
import { describe, expect, it } from "vitest";

import { PAPERS_OPEN, validateTimeline } from "./communityTimeline";

const TODAY = "2026-12-22";
const base = { category: "eb2", i140FiledOn: "2025-10-01" };
const save = (papers: unknown, over: Record<string, unknown> = {}, open = true) =>
  validateTimeline({ ...base, ...over, papers } as never, TODAY, true, false, open);

describe("papers beside the case", () => {
  it("are refused by every save while the switch is off, and an empty list is taken", () => {
    expect(PAPERS_OPEN).toBe(false);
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

  it("need a green card date beside them, and leave out an employment case's papers on a family case", () => {
    expect(save([{ kind: "opt", filedOn: "2026-01-02" }], { i140FiledOn: undefined })).toMatchObject({ ok: false, code: "no-dates" });
    const family = { category: "family-ir", i140FiledOn: undefined, i130FiledOn: "2025-10-01" };
    const r = save([{ kind: "perm-rfi", filedOn: "2026-01-02" }], family);
    expect(r.ok && r.value.papers).toBeUndefined();
    expect(save([{ kind: "perm-rfi", filedOn: "2026-01-02" }, { kind: "opt", filedOn: "2026-01-02" }], family)).toMatchObject({ ok: true, value: { papers: [{ kind: "opt" }] } });
  });
});
