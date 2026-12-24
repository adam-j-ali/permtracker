import { describe, expect, it } from "vitest";

import { TITLE_LIMIT } from "@/lib/pageTitle";
import { FORM_FACES, FORM_GROUPS } from "@/lib/uscisFormFaces";
import { FORM_PAGES } from "@/lib/uscisForms";

/** Every form page says what its form is for in plain words, and its title still fits a search result. */
describe("FORM_FACES", () => {
  it("names every form page, and nothing else", () => {
    expect(Object.keys(FORM_FACES).sort()).toEqual(FORM_PAGES.map((p) => p.form).sort());
  });

  it("keeps each plain title whole in a search result, brand included, and gives no two forms the same one", () => {
    const titles = Object.entries(FORM_FACES).flatMap(([form, f]) => (f.title ? [`${form} Processing Time: ${f.title} | PERM Tracker`] : []));
    for (const t of titles) expect(t.length, t).toBeLessThanOrEqual(TITLE_LIMIT);
    const words = Object.values(FORM_FACES).flatMap((f) => f.title ?? []);
    expect(new Set(words).size).toBe(words.length);
  });

  it("puts every form in exactly one group of the hub", () => {
    expect(FORM_GROUPS.flatMap((g) => g.forms).sort()).toEqual(FORM_PAGES.map((p) => p.form).sort());
  });
});
