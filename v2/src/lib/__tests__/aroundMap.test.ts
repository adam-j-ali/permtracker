import { describe, expect, it } from "vitest";

import { aroundRows, aroundView, numberAt, packAround } from "@/lib/aroundMap";

const OWN = "IOE0000000500";
const row = (n: number, form: string | null, grp: string) => ({ receipt: `IOE0000000${n}`, form, grp, status: `${grp} words` });
const days = { from: "2026-12-18", to: "2026-12-24" };

describe("the numbers around a receipt", () => {
  const pack = packAround(
    OWN,
    [row(400, "I-485", "approved"), row(490, "I-485", "waiting"), row(495, null, "waiting"), row(510, "I-765", "approved"), row(700, "I-485", "denied")],
    [{ receipt: "IOE0000000400", grp: "approved" }, { receipt: "IOE0000000510", grp: "approved" }],
    days,
  );

  it("counts only the numbers within the distance, and only the form picked", () => {
    expect(aroundView(pack, 50, null)).toEqual({
      checked: 3,
      of: 3,
      counts: [{ grp: "approved", n: 1 }, { grp: "waiting", n: 2 }],
      moved: [{ grp: "approved", n: 1 }],
      forms: [{ form: "", n: 1 }, { form: "I-485", n: 1 }, { form: "I-765", n: 1 }],
    });
    const wide = aroundView(pack, 500, "I-485");
    expect([wide.checked, wide.of]).toEqual([5, 3]);
    expect(wide.counts.reduce((n, c) => n + c.n, 0)).toBe(3);
    expect(wide.moved).toEqual([{ grp: "approved", n: 1 }]);
  });

  it("names a square's number from its place, and draws every place once with the reader's between", () => {
    expect(numberAt(OWN, -10)).toBe("IOE0000000490");
    const { lower, higher } = aroundRows(50);
    expect([lower, higher]).toEqual([[[-50, -26], [-25, -1]], [[1, 25], [26, 50]]]);
  });
});
