/** What a possible PERM match says in a browser notification and a Telegram message (convex/lib/matchWords.ts). */
import { describe, expect, it } from "vitest";

import { matchCaveat, matchFooter, matchPush, matchTitle } from "./matchWords";
import { caseMessage, linkedReply, matchMessage, STOP_LINE } from "./telegramWords";

const WAGE = "P-100-26118-846661";
const PERM = "G-100-26286-296040";
const match = {
  pwdCaseNumber: WAGE,
  since: "2026-09-02",
  acted: true,
  employerName: "Example Systems, Inc.",
  jobTitle: "IT Project Manager Lead",
  candidate: { caseNumber: PERM, filingDate: "2026-10-13", employerName: "EXAMPLE SYSTEMS INC", jobTitle: "IT Project Manager Lead" },
};

describe("a possible PERM match's browser notification", () => {
  it("says it may be theirs, names the wage request, the employer and the day, and opens the PERM's page", () => {
    // Arrange, act
    const push = matchPush(match);
    // Assert
    expect(push.title).toBe("A PERM application that may be yours");
    expect(push.body).toContain(WAGE);
    expect(push.body).toContain("Example Systems, Inc.");
    expect(push.body).toContain("October 13, 2026");
    expect(push.body).toContain("DOL doesn't say whose it is yet");
    expect(push.body.length).toBeLessThanOrEqual(240);
    expect(push.url).toBe(`https://permtracker.app/perm-case-status?case=${PERM}`);
    // One notification a PERM: a second match never folds into the first.
    expect(push.tag).toBe(`match-${PERM}`);
    expect(push.body).not.toMatch(/\bis your (PERM|case)\b/i);
  });

  it("stays inside a lock screen's few lines however long DOL's names run", () => {
    const push = matchPush({ ...match, employerName: "E".repeat(200), jobTitle: "T".repeat(200) });
    expect(push.body.length).toBeLessThanOrEqual(240);
  });
});

describe("a possible PERM match's Telegram message", () => {
  it("is the email's own words: the wage, the PERM, the caveat, and the way to follow it here", () => {
    const m = matchMessage(match);
    expect(m.text).toContain(`DOL issued the prevailing wage for ${WAGE} on September 2, 2026.`);
    expect(m.text).toContain(`${PERM}, filed October 13, 2026`);
    expect(m.text).toContain(matchCaveat(WAGE));
    expect(m.text).toContain(`To follow that case too, send its number here: ${PERM}`);
    expect(m.text.endsWith(STOP_LINE)).toBe(true);
    expect(m.url).toBe(`https://permtracker.app/perm-case-status?case=${PERM}`);
    expect(m.button).toBe("Open the PERM case");
  });
});

describe("a wage request's own Telegram messages", () => {
  it("say, once DOL issues the wage, that its status is done and what comes next", () => {
    const m = caseMessage({ caseNumber: WAGE, from: "IN PROCESS", to: "DETERMINATION ISSUED", isFinal: true });
    expect(m.text).toContain("this is the last message about its status");
    expect(m.text).toContain("a PERM application that may follow it");
    // A PERM case decided is the last word, as before.
    expect(caseMessage({ caseNumber: PERM, from: "ANALYST REVIEW", to: "CERTIFIED", isFinal: true }).text).toContain(
      "this is the last message about it.",
    );
  });

  it("say, when the chat starts, that the match comes after the wage", () => {
    expect(linkedReply({ kind: "case", caseNumber: WAGE })).toContain("a PERM application that may follow it");
    expect(linkedReply({ kind: "case", caseNumber: PERM })).not.toContain("may follow");
  });
});

describe("the words for a seasonal filing's next step", () => {
  const h2b = {
    pwdCaseNumber: "P-400-26240-000101",
    since: "2026-10-05",
    acted: true,
    employerName: "Example Landscaping, Inc.",
    jobTitle: "Landscape Laborer",
    candidate: { caseNumber: "H-400-27001-000202", filingDate: "2027-01-01", employerName: "EXAMPLE LANDSCAPING INC", jobTitle: "Landscape Laborer" },
  };

  it("stays a possibility while only the employer and title match", () => {
    const push = matchPush(h2b);
    expect(push.title).toBe("An H-2B application that may be yours");
    expect(push.body).toContain("DOL doesn't say whose it is yet");
    const m = matchMessage(h2b);
    expect(m.text).toContain("has filed an H-2B application for the same job title:");
    expect(m.text).toContain("we can't tell whether this is yours");
    expect(m.text).not.toContain("PERM application");
    expect(m.button).toBe("Open the H-2B application");
  });

  it("says it as a fact where the application itself names the wage request, and never whose it is", () => {
    const m = matchMessage({ ...h2b, candidate: { ...h2b.candidate, named: true } });
    expect(m.text).toContain("An H-2B application filed on your wage request");
    expect(m.text).toContain("has filed an H-2B application that uses it:");
    expect(m.text).toContain("DOL's record names your wage request on this application. It doesn't name any worker.");
    expect(m.text).not.toMatch(/same job title|may be yours/);
  });

  it("speaks of a job order, never a wage, for an H-2A one", () => {
    const jo = { ...h2b, pwdCaseNumber: "JO-A-300-26300-000301", candidate: { ...h2b.candidate, caseNumber: "H-300-26310-000302", named: true } };
    const all = [matchPush(jo).title, matchPush(jo).body, matchMessage(jo).text, matchFooter(jo.pwdCaseNumber)].join("\n");
    expect(all).toContain("DOL approved job order JO-A-300-26300-000301 on October 5, 2026.");
    expect(all).toContain("DOL's record names your job order on this application.");
    expect(all).not.toMatch(/\bwage\b/);
    // Before an approval is on record, the day it was submitted, and never a word of approval.
    const open = { ...jo, acted: false };
    const early = [matchPush(open).title, matchPush(open).body, matchMessage(open).text, matchFooter(jo.pwdCaseNumber)].join("\n");
    expect(early).toContain("Job order JO-A-300-26300-000301 was submitted on October 5, 2026.");
    expect(early).toContain("DOL's record names your job order on this application.");
    expect(early).not.toMatch(/approve/);
  });

  it("names a firm's case, and counts more than one", () => {
    expect(matchTitle("P-500-26240-000101", { firm: true })).toBe("A CW-1 application that may be for this case");
    expect(matchTitle("P-100-26118-846661", { count: 2 })).toBe("PERM applications that may be yours");
  });
});
