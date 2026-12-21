import { describe, expect, it } from "vitest";

import { hearingCourtsFor, telHref, webexHref, webexText, type HearingJudge, type HearingLinksDoc } from "../eoirHearingLinks";

const judge = (name: string, link: string | null, code: string | null = "199 938 9070"): HearingJudge => ({
  name,
  code: null,
  note: null,
  link,
  access_code: code,
});

/** Shaped as scripts/ingest_eoir_hearing_links.py stores EOIR's directory (its test holds the parser). */
const doc: HearingLinksDoc = {
  read_on: "2026-12-21",
  source: "https://www.justice.gov/eoir/find-immigration-court-and-access-internet-based-hearings",
  updated: "2026-12-18",
  dial_in: "1-415-527-5035",
  courts: [
    {
      name: "Memphis Immigration Court",
      state: "Tennessee",
      page: "https://www.justice.gov/eoir/memphis-immigration-court",
      codes: ["MEM"],
      judges: [judge("ACIJ Robert P. Driscoll", "https://eoir.webex.com/meet/ACIJ.Driscoll")],
    },
    {
      name: "Memphis Immigration Court - Louisville",
      state: "Tennessee",
      page: null,
      codes: ["MEM", "LOU"],
      judges: [
        judge("Lettricea Jefferson-Webb", "https://eoir.webex.com/meet/IJ.Jefferson-Webb"),
        judge("A link elsewhere", "https://example.org/meet/IJ.X"),
        judge("Neither", "javascript:alert(1)", null),
      ],
    },
    { name: "Eloy Immigration Court", state: "Arizona", page: null, codes: ["ELO"], judges: [] },
  ],
};

describe("the links a court page prints", () => {
  it("opens only a room on EOIR's own Webex, over https", () => {
    expect(webexHref("https://eoir.webex.com/meet/IJ.Duvall")).toBe("https://eoir.webex.com/meet/IJ.Duvall");
    for (const bad of [
      "http://eoir.webex.com/meet/IJ.Duvall",
      "//eoir.webex.com/meet/IJ.Duvall",
      "https://eoir.webex.com.example.org/meet/IJ.Duvall",
      "https://example.org/meet/IJ.Duvall",
      "https://eoir.webex.com/meet/IJ.Duvall?next=https://example.org",
      "https://eoir.webex.com/meet/IJ.Duvall#x",
      "https://someone@eoir.webex.com/meet/IJ.Duvall",
      "https://eoir.webex.com/join/IJ.Duvall",
      "javascript:alert(1)",
      "",
      null,
      undefined,
    ]) {
      expect(webexHref(bad), String(bad)).toBeNull();
    }
    expect(webexText("https://eoir.webex.com/meet/IJ.Duvall")).toBe("eoir.webex.com/meet/IJ.Duvall");
  });

  it("calls the dial-in number EOIR prints", () => {
    expect(telHref("1-415-527-5035")).toBe("tel:+14155275035");
    expect(telHref("call the court")).toBeNull();
  });
});

describe("which hearing rooms a court page carries", () => {
  it("every EOIR court listed under its code, in the directory's order", () => {
    expect(hearingCourtsFor(doc, "MEM").map((c) => c.name)).toEqual([
      "Memphis Immigration Court",
      "Memphis Immigration Court - Louisville",
    ]);
    expect(hearingCourtsFor(doc, " lou ").map((c) => c.name)).toEqual(["Memphis Immigration Court - Louisville"]);
  });

  it("drops a link off EOIR's Webex and keeps the phone code; a row with neither goes", () => {
    const rows = hearingCourtsFor(doc, "LOU")[0]!.judges;
    expect(rows.map((j) => [j.name, j.link, j.access_code])).toEqual([
      ["Lettricea Jefferson-Webb", "https://eoir.webex.com/meet/IJ.Jefferson-Webb", "199 938 9070"],
      ["A link elsewhere", null, "199 938 9070"],
    ]);
  });

  it("nothing for a court with no judges, a code nobody claims or no directory", () => {
    expect(hearingCourtsFor(doc, "ELO")).toEqual([]);
    expect(hearingCourtsFor(doc, "SFR")).toEqual([]);
    expect(hearingCourtsFor(null, "MEM")).toEqual([]);
  });
});
