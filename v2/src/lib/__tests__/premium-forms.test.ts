import { describe, expect, it } from "vitest";

import { FORM_PAGES } from "../uscisForms";
import { offersPremium, PREMIUM_FORMS } from "../uscisPremium";

describe("the forms whose months count premium cases", () => {
  it("are the registry's forms that carry a premium line, no more and no fewer", () => {
    const fromRegistry = FORM_PAGES.filter((p) => p.sampleMix?.premium).map((p) => p.slug.toUpperCase());
    expect([...PREMIUM_FORMS].sort()).toEqual(fromRegistry.sort());
  });

  it("answers by the form's name, any case", () => {
    expect(offersPremium("I-140")).toBe(true);
    expect(offersPremium("i-140")).toBe(true);
    expect(offersPremium("I-485")).toBe(false);
  });
});
