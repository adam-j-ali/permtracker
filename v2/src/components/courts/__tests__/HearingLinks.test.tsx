import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { HearingLinks } from "@/components/courts/HearingLinks";

const doc = { read_on: "2026-12-21", updated: "2026-12-18", source: "https://www.justice.gov/eoir/access-internet-based-hearings", dial_in: "1-415-527-5035" };
const courts = [
  {
    name: "Orlando Immigration Court",
    state: "FL",
    page: null,
    codes: ["ORL"],
    judges: [
      { name: "Judge One", link: "https://eoir.webex.com/meet/judge.one", access_code: "1234567890", note: null },
      { name: "Judge Two", link: null, access_code: null, note: "Assistant chief" },
    ],
  },
];

describe("HearingLinks", () => {
  it("keeps a space between every heading and cell, so a text reader never runs two into one word", () => {
    const html = renderToStaticMarkup(<HearingLinks doc={doc as never} courts={courts as never} />);
    const text = html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    // Text that ends one cell and starts the next with no space between: "JudgeVideo", "codeJudge".
    const glued = [...html.matchAll(/([A-Za-z0-9.])<\/t[hd]>\s*<t[hd][^>]*>\s*([A-Za-z0-9])/g)].map((m) => m[0]);
    expect(glued).toEqual([]);
    expect(text).toContain("Judge |");
  });
});
