import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { APP_TRACKERS, appCards, appRows, coversDol, dolFirst, monthlyPlans, nearest, PICKS, siteCards } from "../categories";
import { keptBy } from "../finder";
import { storesOf } from "../phones";
import { money, PLANS } from "../plans";
import { RIVALS } from "../rivals";

describe("the comparisons by kind", () => {
  it("counts the apps in the page's title", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/compare/uscis-apps/page.tsx"), "utf8");
    expect(page).toContain(`const TITLE = "${appRows().length} USCIS Case Tracker Apps Compared";`);
  });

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
    const cards = appCards("/uscis-case-status");
    expect(keptBy(cards, [])).toHaveLength(cards.length);
    expect(keptBy(cards, ["android", "spanish"]).map((r) => r.slug)).toEqual(appRows().filter((r) => r.android && r.spanish).map((r) => r.slug));
    expect(keptBy(cards, ["spanish"]).some((r) => r.ours)).toBe(false);
  });

  it("counts a site under a tile on /compare only for a mark that says yes, and lists every site once", () => {
    const cards = siteCards("/perm-case-status");
    expect(new Set(cards.map((r) => r.slug)).size).toBe(RIVALS.length + 1);
    for (const t of RIVALS) expect(cards.find((r) => r.slug === t.slug)!.has.includes("wage"), t.slug).toBe(t.cells.wage.mark === "yes");
  });

  it("prices every app from its own price line, and nothing the line doesn't say", () => {
    expect(Object.keys(PLANS).sort()).toEqual(appRows().map((r) => r.slug).sort());
    for (const r of appRows()) {
      const p = PLANS[r.slug]!;
      if (p.kind === "monthly") {
        expect(r.cost, r.slug).toContain(money(p.amount));
        expect(r.cost, r.slug).toMatch(/a month/);
      }
      if (p.kind === "once") expect(r.cost, r.slug).toContain(money(p.amount));
      if (p.kind === "none") expect(r.cost, r.slug).toMatch(/^Free/);
    }
    expect(monthlyPlans()[0]!.amount).toBe(0);
  });

  it("backs each of the four picks with the marks it rests on", () => {
    const row = (slug: string) => appRows().find((r) => r.slug === slug)!;
    expect(PICKS.map((p) => p.slug)).toEqual(["permtracker", "lawfully", "micaso", "casesignal"]);
    expect(row("permtracker")).toMatchObject({ browser: true, noAccount: true, emailAlerts: true, phoneAlerts: true, spanish: false });
    expect(row("lawfully")).toMatchObject({ iphone: true, android: true });
    expect(row("micaso")).toMatchObject({ iphone: true, spanish: true });
    expect(row("casesignal")).toMatchObject({ iphone: true, android: false, readsAccount: true });
  });

  it("finds three neighbours from the same comparison", () => {
    for (const t of RIVALS) {
      const near = nearest(t);
      expect(near.length, t.slug).toBe(3);
      for (const n of near) expect(!!n.apps, `${t.slug} ${n.slug}`).toBe(!!t.apps);
    }
  });
});
