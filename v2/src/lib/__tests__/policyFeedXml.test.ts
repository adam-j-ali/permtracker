/**
 * /policy-changes as RSS and Atom (src/lib/policyFeedXml.ts): a feed that doesn't parse fails silently in every
 * reader, so both are parsed here, with a title that needs escaping, and the newest document first.
 */
import { describe, expect, it } from "vitest";

import type { PolicyNotice } from "@/lib/db/policyNotices";
import { buildFeed } from "@/lib/policyFeed";
import { policyAtom, policyFeedEntries, policyRss } from "@/lib/policyFeedXml";

const notice = (documentNumber: string, publicationDate: string, over: Partial<PolicyNotice> = {}): PolicyNotice => ({
  documentNumber,
  publicationDate,
  type: "Rule",
  title: `Rule ${documentNumber}`,
  abstract: null,
  url: `https://www.federalregister.gov/d/${documentNumber}`,
  agencies: ["Labor Department"],
  topics: [],
  effectiveOn: null,
  commentsCloseOn: null,
  commentUrl: null,
  citation: null,
  action: null,
  dates: null,
  correctionOf: null,
  pdfUrl: null,
  source: "federal-register",
  status: "published",
  piFiled: null,
  signingDate: null,
  supersededBy: null,
  ...over,
});

const feed = buildFeed(
  [
    notice("2026-01", "2026-11-02"),
    notice("2026-02", "2026-12-10", { title: "H-1B <wage> & \"selection\" rule", abstract: "DHS's final rule." }),
    notice("2026-03", "2026-12-01", { type: "USCIS announcement", source: "uscis-news" }),
  ],
  "2026-12-14",
);
const SITE = "https://permtracker.app";
const at = new Date("2026-12-14T20:00:00Z");

describe("policy feeds", () => {
  it("lists the newest document first, each once", () => {
    expect(policyFeedEntries(feed).map((e) => e.id)).toEqual(["2026-02", "2026-03", "2026-01"]);
    expect(policyFeedEntries(feed, 2)).toHaveLength(2);
  });

  it("writes RSS that parses, with the title as printed", () => {
    const doc = new DOMParser().parseFromString(policyRss(policyFeedEntries(feed), SITE, at), "application/xml");
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    const items = doc.getElementsByTagName("item");
    expect(items).toHaveLength(3);
    expect(items[0]!.getElementsByTagName("title")[0]!.textContent).toBe('H-1B <wage> & "selection" rule');
    expect(items[0]!.getElementsByTagName("pubDate")[0]!.textContent).toBe("Thu, 10 Dec 2026 12:00:00 GMT");
    expect(items[0]!.getElementsByTagName("description")[0]!.textContent).toBe("Final rule, Labor Department. DHS's final rule.");
  });

  it("writes Atom that parses, updated at its newest entry", () => {
    const doc = new DOMParser().parseFromString(policyAtom(policyFeedEntries(feed), SITE, at), "application/xml");
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(doc.getElementsByTagName("entry")).toHaveLength(3);
    expect(doc.documentElement.getElementsByTagName("updated")[0]!.textContent).toBe("2026-12-10T12:00:00.000Z");
    expect(doc.getElementsByTagName("id")[1]!.textContent).toBe("tag:permtracker.app,2026:policy-changes/2026-02");
  });
});
