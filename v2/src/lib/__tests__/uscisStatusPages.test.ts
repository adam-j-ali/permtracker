import { describe, expect, it } from "vitest";

import { USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import type { NextStatusesDoc } from "@/lib/uscisNext";
import { OLD_WORDINGS, OWN_MEANING, SAME_STATUS, statusAt, statusDescription, statusHref, statusPages, statusPageTitle, statusSlugs } from "@/lib/uscisStatusPages";

const entry = (status: string, moves: number, form: string | null = null) => ({ form, status, moves, timed: 0, next: [] });
const doc = (...entries: ReturnType<typeof entry>[]): NextStatusesDoc => ({ as_of: "2026-12-24", from: "2026-11-23", days: 31, window: 90, floor: 30, entries });
const titles = USCIS_STATUS_GROUPS.flatMap((g) => g.titles);

describe("which statuses have a page", () => {
  it("holds a status to 300 moves over every form, and only titles USCIS uses", () => {
    const d = doc(entry("Case Was Received", 300), entry("Case Was Denied", 299), entry("Card Was Produced", 5000, "I-90"), entry("Not a USCIS title", 9000));
    expect(statusPages(d).map((p) => p.title)).toEqual(["Case Was Received"]);
    expect(statusAt(d, "case-was-denied")).toBeNull();
    expect(statusHref(null, "Case Was Received")).toBeNull();
  });

  it("gives two spellings one page, the commoner one's, and sends the other to it", () => {
    const d = doc(entry("Case Transferred And New Office Has Jurisdiction", 900), entry("Case Was Transferred And A New Office Has Jurisdiction", 400));
    expect(statusPages(d).map((p) => p.title)).toEqual(["Case Transferred And New Office Has Jurisdiction"]);
    expect(statusAt(d, "case-was-transferred-and-a-new-office-has-jurisdiction")).toEqual({
      to: "/uscis-case-statuses/case-transferred-and-new-office-has-jurisdiction",
    });
    expect(statusHref(d, "Case Was Transferred And A New Office Has Jurisdiction")).toBe("/uscis-case-statuses/case-transferred-and-new-office-has-jurisdiction");
    expect(statusSlugs(d)).toHaveLength(2);
  });

  it("gives an old wording a page on the current one's figures, only while the current one has a page", () => {
    const [old] = OLD_WORDINGS;
    const d = doc(entry(old!.standIn, 900));
    const page = statusPages(d).find((p) => p.title === old!.title);
    expect(page?.standIn).toEqual({ title: old!.standIn, seen: false });
    expect(page?.slug).not.toBe(statusPages(d)[0]!.slug);
    expect(statusPages(doc(entry(old!.standIn, 900), entry(old!.title, 40)))[1]?.standIn?.seen).toBe(true);
    expect(statusPages(doc(entry(old!.standIn, 900), entry(old!.title, 400))).find((p) => p.title === old!.title)?.standIn).toBeUndefined();
    expect(statusPages(doc(entry(old!.standIn, 299)))).toEqual([]);
  });

  it("names only listed titles in its pairs and its own lines, and fits every title", () => {
    for (const t of [...SAME_STATUS.flat(), ...Object.keys(OWN_MEANING), ...OLD_WORDINGS.flatMap((w) => [w.title, w.standIn])]) expect(titles).toContain(t);
    for (const t of titles) expect(`${statusPageTitle(t)} | PERM Tracker`.length, t).toBeLessThanOrEqual(60);
  });

  it("says what every status means in a search description of 100 to 155 characters", () => {
    const all = USCIS_STATUS_GROUPS.flatMap((group) => group.titles.map((title) => ({ title, group })));
    for (const p of all) {
      const d = statusDescription(p);
      expect(d.length, `${d.length} ${d}`).toBeGreaterThanOrEqual(100);
      expect(d.length, `${d.length} ${d}`).toBeLessThanOrEqual(155);
    }
    expect(statusDescription(all.find((p) => p.title === "Case Was Received")!)).toBe(
      "“Case Was Received”: USCIS has the case and hasn't decided it. See what to do, and what usually comes next and how soon.",
    );
  });
});
