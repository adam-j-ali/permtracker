/** What a possible PERM match says in a browser notification and a Telegram message (convex/lib/matchWords.ts). */
import { describe, expect, it } from "vitest";

import { MATCH_CAVEAT, matchPush } from "./matchWords";
import { caseMessage, linkedReply, matchMessage, STOP_LINE } from "./telegramWords";

const WAGE = "P-100-26118-846661";
const PERM = "G-100-26286-296040";
const match = {
  pwdCaseNumber: WAGE,
  issuedOn: "2026-09-02",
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
    expect(m.text).toContain(MATCH_CAVEAT);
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
