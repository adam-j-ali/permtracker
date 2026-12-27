import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { questionFor } from "@/lib/search/questions";
import { shapedPage } from "@/lib/search/shapedPage";

import { OTHER_SPELLINGS, POST_COUNTRY, postCountry } from "../postCountries";
import { postSlug } from "../scheduling";
import { WAIT_ONLY_COUNTRY } from "../waitPosts";

/** The posts State's IV Scheduling Status Tool listed on its Oct 7 2026 update. */
function toolPosts(): string[] {
  const text = readFileSync(join("scripts", "__fixtures__", "iv-tool-2026-10-07.txt"), "utf8");
  return [
    ...new Set(
      text
        .split("\n")
        .slice(2)
        .map((l) => l.split("|")[0]!.trim())
        .filter((p) => p && p !== "null"),
    ),
  ];
}

describe("the country of each immigrant visa post", () => {
  it("names one for every post on State's tool, and besides them only the two its issuance tables alone name", () => {
    // Arrange
    const slugs = toolPosts().map(postSlug);
    // Act
    const missing = slugs.filter((s) => !POST_COUNTRY[s]);
    const extra = Object.keys(POST_COUNTRY).filter((k) => !slugs.includes(k));
    // Assert
    expect(slugs.length).toBeGreaterThan(130);
    expect(missing).toEqual([]);
    expect(extra).toEqual(["lisbon", "mexico-city"]);
  });

  it("is kept once: the wait table's own list names no post this one holds", () => {
    expect(Object.keys(WAIT_ONLY_COUNTRY).filter((name) => POST_COUNTRY[postSlug(name)])).toEqual([]);
  });

  it("shows the first name of a country that goes by two", () => {
    // Arrange, Act, Assert
    expect(postCountry("rangoon")).toBe("Burma");
    expect(postCountry("mumbai")).toBe("India");
    expect(postCountry("nowhere")).toBeNull();
  });
});

describe("a post State spells two ways", () => {
  it("is Kuwait City and Ulaanbaatar, each with a page under the spelling its issuance tables use", () => {
    expect([...OTHER_SPELLINGS]).toEqual([["kuwait", "kuwait-city"], ["ulaanbataar", "ulaanbaatar"]]);
  });

  it.each([
    ["Kuwait", "kuwait-city"],
    ["Kuwait City", "kuwait-city"],
    ["Ulaanbataar", "ulaanbaatar"],
    ["Ulaanbaatar", "ulaanbaatar"],
  ])("%s opens its page from a search and from a question", (name, page) => {
    expect(postSlug(name)).toBe(page);
    expect(shapedPage(`${name} consulate`)?.href).toBe(`/consular-posts/${page}`);
    expect(questionFor(`221g at the ${name} embassy how long`)?.page).toBe(`/consular-posts/${page}#221g`);
  });
});
