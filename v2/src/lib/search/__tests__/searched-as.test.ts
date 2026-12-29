/**
 * The plain words people type for a page open that page first. A new public page adds its words here and to
 * searchedAs.ts (or, for an address worked out from the words, to shapedPage.ts).
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postsHref, postsNamed } from "@/lib/consular/postNamed";
import { rankGroups } from "@/lib/search/paletteRank";
import { questionComesFirst, questionFor, TYPED_QUESTIONS } from "@/lib/search/questions";
import { SEARCHED_AS } from "@/lib/search/searchedAs";
import { shapedPage } from "@/lib/search/shapedPage";
import { staticIndex } from "@/lib/search/siteIndex";
import { FORM_PAGES } from "@/lib/uscisForms";
import { FORM_SAID, trackerHref } from "@/lib/uscisFormFaces";

const NOW = new Date("2026-12-23T17:00:00Z");
const CITIES = [{ label: "Austin, TX", href: "/perm-cities/austin-tx" }];
const PAGES = staticIndex().map((e) => ({ ...e, name: e.label }));
const QUESTIONS = TYPED_QUESTIONS.map((q) => ({ href: q.page, name: q.question }));

/** The palette's first row for a line, from what it holds before any list or lookup arrives. */
function first(line: string): string | undefined {
  const shaped = shapedPage(line, NOW, CITIES);
  if (shaped) return shaped.href;
  const asked = questionFor(line, NOW);
  if (asked && questionComesFirst(line)) return asked.page;
  const consulates = postsNamed(line);
  if (consulates) return postsHref(consulates);
  return rankGroups<{ href: string; name: string }>(line, [
    { heading: "Pages", rows: PAGES, priority: 4 },
    { heading: "Questions", rows: QUESTIONS, priority: 1 },
  ])[0]?.rows[0]?.href;
}

const SHAPED: readonly [string, string][] = [
  ["january 2027 visa bulletin", "/visa-bulletin/2027-01"],
  ["visa bulletin march 2019", "/visa-bulletin/2019-03"],
  ["june 2031 visa bulletin", "/visa-bulletin"],
  ["perm filed march 10 2025", "/perm-queue/2025-03/10"],
  ["pwd march 2025", "/pwd-cases/2025-03"],
  ["pwd processing time march 2025", "/pwd-cases/2025-03"],
  ["pwd march 2031", "/pwd-cases"],
  ["eb2 india priority date", "/visa-bulletin/categories/eb2-india"],
  ["eb-3 china cutoff", "/visa-bulletin/categories/eb3-china"],
  ["eb2 priority date", "/visa-bulletin/categories"],
  ["india perm approvals", "/perm-countries/india"],
  ["south korea perm cases", "/perm-countries/south-korea"],
  ["perm employers in austin", "/perm-cities/austin-tx"],
  ["perm rfi issued what happens", "/perm-rfi-audit/rfi-issued"],
  ["software perm approvals", "/perm-industries"],
  ["i-765 ead case tracker", "/uscis-case-status/i-765"],
  ["work permit tracking", "/uscis-case-status/i-765"],
  ["check green card status", "/uscis-case-status/i-485"],
  ["485 tracker", "/uscis-case-status/i-485"],
  ["asylum case status", "/uscis-case-status"],
  ["niw processing time", "/niw-processing-time"],
  ["o1 processing time", "/o1-visa-processing-time"],
  ["visa processing time by visa", "/visa-processing-times"],
  ["opt tracker", "/opt-tracker"],
  ["green card timeline tracker", "/green-card-timelines"],
  ["i-130 edition date", "/uscis-form-editions#i-130"],
  ["i-485j edition date", "/uscis-form-editions#i-485-supplement-j"],
  ["uscis i-864a form edition", "/uscis-form-editions#i-864a"],
  ["naturalization edition date", "/uscis-form-editions#n-400"],
  ["n400 version date", "/uscis-form-editions#n-400"],
  ["travel h-1b without advance parole", "/guides/travel-while-i-485-is-pending#can-i-travel-on-h-1b-or-l-1-without-advance-parole"],
];

describe("the words people type open their page first", () => {
  const plain = Object.entries(SEARCHED_AS).flatMap(([href, lines]) => lines.map((l) => [l, href] as const));

  it.each(plain)("%s", (line, href) => {
    expect(first(line)).toBe(href);
  });

  it.each(SHAPED)("%s", (line, href) => {
    expect(first(line)).toBe(href);
  });

  // Every form, by number and by each everyday name, so a new form is covered by itself.
  const named = FORM_PAGES.flatMap((f) => [f.form.toLowerCase(), ...(FORM_SAID[f.form] ?? [])].map((name) => [name, f] as const));
  const whole = new Set(plain.map(([line]) => line));

  it.each(named)("%s, tracked", (name, f) => {
    const tracker = trackerHref(f.form) ?? "/uscis-case-status";
    for (const end of ["tracker", "case tracker", "receipt tracker", "tracking", "case status", "status", "status check", "check status"]) {
      if (!whole.has(`${name} ${end}`)) expect(first(`${name} ${end}`), `${name} ${end}`).toBe(tracker);
    }
  });

  it.each(named.filter(([name]) => !["niw", "o1", "l1", "reentry permit"].includes(name)))("%s, processing time", (name, f) => {
    for (const end of ["processing time", "processing times"]) {
      expect(first(`${name} ${end}`), `${name} ${end}`).toBe(`/uscis-processing-times/${f.slug}`);
    }
  });

  it("an unknown city or country opens no page of its own", () => {
    expect(shapedPage("perm employers in nowhere", NOW, CITIES)).toBeNull();
    expect(shapedPage("narnia perm approvals", NOW, CITIES)).toBeNull();
  });
});
