import { describe, expect, it } from "vitest";

import { APP_TRACKERS, appRows, coversDol, dolFirst, keptBy, nearest, needs } from "../categories";
import { storesOf } from "../phones";
import { RIVALS } from "../rivals";

describe("the comparisons by kind", () => {
  it("puts in the app comparison exactly the green card trackers that read a USCIS case, every store app among them", () => {
    for (const t of RIVALS) expect(!!t.apps, t.slug).toBe(t.group === "greenCard" && t.cells.uscis.mark === "yes");
    for (const t of RIVALS) if (storesOf(t.slug)) expect(t.apps, t.slug).toBeDefined();
  });

  it("says Spanish only where the language mark's own words or quote say it", () => {
    for (const t of APP_TRACKERS) {
      const c = t.cells.languages;
      if (t.apps!.spanish) expect(c.mark === "yes" || c.mark === "partial", t.slug).toBe(true);
      if (c.mark === "yes") expect(t.apps!.spanish, t.slug).toBe(true);
    }
  });

  it("lists DOL coverage first without dropping anyone", () => {
    const order = dolFirst(RIVALS);
    expect(order).toHaveLength(RIVALS.length);
    const at = order.findIndex((t) => !coversDol(t));
    expect(order.slice(at).some(coversDol)).toBe(false);
  });

  it("keeps a row only when it passes every pick", () => {
    const rows = appRows();
    expect(keptBy(rows, [])).toHaveLength(rows.length);
    for (const r of keptBy(rows, ["android", "spanish"])) expect(r.android && r.spanish).toBe(true);
    expect(keptBy(rows, ["spanish"]).some((r) => r.slug === "permtracker")).toBe(false);
  });

  it("names someone under every need, and three neighbours from the same comparison", () => {
    for (const n of needs()) expect(n.trackers.length, n.title).toBeGreaterThan(0);
    for (const t of RIVALS) {
      const near = nearest(t);
      expect(near.length, t.slug).toBe(3);
      for (const n of near) expect(!!n.apps, `${t.slug} ${n.slug}`).toBe(!!t.apps);
    }
  });
});
