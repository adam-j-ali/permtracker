import { describe, expect, it } from "vitest";

import { FORM_PAGES } from "@/lib/uscisForms";
import { WAIT_SOURCES, waitAnswers, waitFaqs } from "@/lib/uscisWaits";

/**
 * "Does X wait for Y" answers on the form pages (N27 section Q.1, Nov 29 2026): asked in a PERM group about an H-4
 * work permit, answered from USCIS's own page, quoted short, linked and dated.
 */
describe("what waits for what", () => {
  it("answers the H-4 work permit's question first on the I-765 page", () => {
    const first = waitAnswers("I-765")[0]!;
    expect(first.question).toBe("Does an H-4 work permit wait for the H-4 extension?");
    expect(first.answer).toMatch(/I-539/);
    expect(first.answer).toMatch(/I-94/);
    expect(first.source).toBe("h4Ead");
  });

  it("puts each answer where people ask it", () => {
    expect(waitAnswers("I-765").map((a) => a.id)).toEqual(["h4-ead-and-extension", "work-permit-and-i485", "spouse-work-permit-first"]);
    expect(waitAnswers("I-131").map((a) => a.id)).toEqual(["travel-document-not-arrived", "travel-document-expiring", "travel-document-and-i485", "travel-unlawful-presence"]);
    expect(waitAnswers("I-485").map((a) => a.id)).toEqual(["i485j-and-i485"]);
    expect(waitAnswers("I-129").map((a) => a.id)).toEqual(["h4-and-h1b-extension"]);
    expect(waitAnswers("I-539").map((a) => a.id)).toEqual(["h4-ead-and-extension"]);
    expect(waitAnswers("I-140").map((a) => a.id)).toEqual(["i140-premium"]);
  });

  it("names only forms that have a page", () => {
    const forms = new Set(FORM_PAGES.map((p) => p.form));
    for (const form of ["I-765", "I-131", "I-485", "I-129", "I-539", "I-140"]) expect(forms.has(form), form).toBe(true);
  });

  it("quotes USCIS in under 15 words, from a USCIS page with its update and the day we read it", () => {
    for (const s of Object.values(WAIT_SOURCES)) {
      expect(s.href).toMatch(/^https:\/\/www\.uscis\.gov\//);
      expect(s.updated).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(s.read).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    for (const form of ["I-765", "I-131", "I-485", "I-129", "I-539"]) {
      for (const a of waitAnswers(form)) {
        if (a.quote) expect(a.quote.split(/\s+/).length, a.id).toBeLessThan(15);
        // The quote appears in the answer word for word, inside quotation marks.
        if (a.quote) expect(a.answer, a.id).toContain(`"${a.quote}"`);
        expect(a.answer, a.id).not.toMatch(/—|!/);
      }
    }
  });

  it("gives the page's FAQ markup the same words", () => {
    const faqs = waitFaqs("I-765");
    expect(faqs[0]).toEqual({ q: waitAnswers("I-765")[0]!.question, a: waitAnswers("I-765")[0]!.answer });
  });
});
