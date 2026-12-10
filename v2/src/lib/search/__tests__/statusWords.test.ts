/** DOL's own status words as a fixed pick list: the site's vocabulary by program, each word once whatever its spelling. */
import { describe, expect, it } from "vitest";

import { statusSpellings, statusWordsFor } from "@/lib/search/statusWords";

describe("statusWordsFor", () => {
  it("lists a program's words once each, the spaced spelling kept", () => {
    const perm = statusWordsFor(["perm"]);
    expect(perm).toContain("CERTIFIED - EXPIRED");
    expect(perm).not.toContain("CERTIFIED-EXPIRED");
    expect(perm).toContain("ANALYST REVIEW");
    expect(new Set(perm).size).toBe(perm.length);
  });

  it("reads the seasonal programs from the seasonal vocabulary, and every program's words when none is picked", () => {
    expect(statusWordsFor(["h2a"])).toContain("ACCEPTED - PENDING RECRUITMENT");
    const all = statusWordsFor([]);
    expect(all).toEqual(expect.arrayContaining(["ANALYST REVIEW", "DETERMINATION ISSUED", "INVALIDATED"]));
  });

  it("lists none for people's reports, which carry no DOL word", () => {
    expect(statusWordsFor(["report"])).toEqual([]);
  });

  // Dec 9 2026: the receipts our sample checked are in the search, picked by USCIS's own words.
  it("lists USCIS's own titles for its receipts, in capitals as a pick is held, beside DOL's when both are picked", () => {
    const uscis = statusWordsFor(["uscis"]);
    expect(uscis).toEqual(expect.arrayContaining(["CASE WAS APPROVED", "CASE WAS RECEIVED", "INTERVIEW WAS SCHEDULED"]));
    expect(uscis).not.toContain("ANALYST REVIEW");
    expect(new Set(uscis).size).toBe(uscis.length);
    expect(statusWordsFor(["perm", "uscis"])).toEqual(expect.arrayContaining(["ANALYST REVIEW", "CASE WAS APPROVED"]));
    expect(statusWordsFor([])).not.toContain("CASE WAS APPROVED");
  });
});

describe("statusSpellings", () => {
  it("matches a hyphenated word however DOL's file spelled it", () => {
    expect(statusSpellings("CERTIFIED - EXPIRED").sort()).toEqual(["CERTIFIED - EXPIRED", "CERTIFIED-EXPIRED"]);
    expect(statusSpellings("ANALYST REVIEW")).toEqual(["ANALYST REVIEW"]);
  });
});
