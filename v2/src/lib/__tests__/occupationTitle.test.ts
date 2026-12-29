import { describe, expect, it } from "vitest";

import { codeShown, occupationTitle } from "@/lib/occupationTitle";
import { renderedTitle, TITLE_LIMIT } from "@/lib/pageTitle";
import names from "./occupation-names.json";

/** Every occupation name with a page (read off /perm-wages/browse, Dec 29 2026), each with the longest code there is. */
describe("an occupation page's title", () => {
  it.each(["15-1252.00", "15-1299.08"])("fits, keeps the code and cuts only between words (%s)", (code) => {
    const shown = codeShown(code)!;
    for (const name of names) {
      const t = renderedTitle(occupationTitle(name, code));
      expect(t.length, name).toBeLessThanOrEqual(TITLE_LIMIT);
      expect(t, name).toContain(shown);
      const kept = t.slice(t.indexOf(`${shown}: `) + shown.length + 2).split("…")[0]!.replace(/( PERM Wages| Wages)?( \| PERM Tracker)?$/, "");
      const next = name.slice(kept.length);
      expect(name.startsWith(kept), t).toBe(true);
      expect(next === "" || /^[\s,;:/()[\]–—&-]/.test(next), t).toBe(true);
    }
  });

  it("leads with the code, and names the code alone where DOL prints no title", () => {
    expect(renderedTitle(occupationTitle("Software Developers", "15-1252.00"))).toBe(
      "SOC Code 15-1252: Software Developers Wages | PERM Tracker",
    );
    expect(renderedTitle(occupationTitle(null, "15-1252.00"))).toBe("SOC Code 15-1252: PERM Wages | PERM Tracker");
  });
});
