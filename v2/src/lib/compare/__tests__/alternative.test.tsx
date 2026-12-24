import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { alternativeAnswer, alternativeDescription, alternativeFaq, alternativeTitle, oursAlone, pairRows } from "../alternative";
import { androidAnswer, phoneKind, storesOf } from "../phones";
import { RIVALS } from "../rivals";

const by = (slug: string) => RIVALS.find((t) => t.slug === slug)!;

describe("a tracker's own page", () => {
  it("answers Android from the store record, and never says yes without a Google Play link", () => {
    expect(androidAnswer(by("casesignal"))).toMatch(/^No\. CaseSignal is an iPhone app/);
    expect(androidAnswer(by("lawfully"))).toMatch(/^Yes\./);
    for (const t of RIVALS) expect(androidAnswer(t).startsWith("Yes")).toBe(!!storesOf(t.slug)?.android);
  });

  it("agrees with the tracker's own app mark: a store app only where the mark says one", () => {
    for (const t of RIVALS) expect(phoneKind(t.slug) !== "browser", t.slug).toBe(t.cells.app.mark === "yes");
  });

  it("claims as ours alone only what the other's pages were read to lack", () => {
    for (const t of RIVALS) for (const r of oursAlone(pairRows(t))) expect(t.cells[r.key].mark, `${t.slug} ${r.key}`).toBe("no");
  });

  it("keeps every title short, unique and with the name people type, and every answer whole", () => {
    const titles = RIVALS.map(alternativeTitle);
    expect(new Set(titles).size).toBe(titles.length);
    for (const t of RIVALS) {
      expect(alternativeDescription(t).length, t.slug).toBeLessThanOrEqual(155);
      expect(alternativeTitle(t).length, t.slug).toBeLessThanOrEqual(60);
      expect(alternativeAnswer(t).split(/\s+/).length, t.slug).toBeLessThanOrEqual(25);
      for (const text of [alternativeAnswer(t), ...alternativeFaq(t).map((f) => f.a)]) expect(text, t.slug).not.toMatch(/\.\.|undefined|\. ;|;\./);
    }
  });

  it("links every tracker's own page from the comparison", () => {
    const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/compare/page.tsx"), "utf8");
    expect(page).toContain("href={`/compare/${t.slug}`}");
  });
});
