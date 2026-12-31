import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * Every Convex function is called by the site, a cron, a script or another function, or is listed here with what it's
 * run by hand for. A finished one-time job is deleted with its tests once nothing is left for it to do.
 */

/** Run by hand (`npx convex run`), or kept for tabs opened before a release. */
const BY_HAND: Record<string, string> = {
  "caseFillFromRecord:countFillable": "counts, and writes nothing, what our record would fill on saved cases",
  "abuseDetection:checkEmailSuspension": "asked by sign-in pages opened on earlier releases",
  "calendarFeeds:serveFeed": "served by convex/http.ts, which imports it",
  "caseRestore:fromDeletedCopy": "puts a deleted case's facts back on request",
  "certificationFromDol:backfillCertificationDays": "fills certification days at once after a new DOL file",
  "communityTimelines:hide": "takes a timeline off the pages",
  "congratsNotes:due": "the congratulations notes' list",
  "congratsNotes:markScheduled": "the congratulations notes' record",
  "congratsNotes:markSent": "the congratulations notes' record",
  "congratsNotes:optOut": "the congratulations notes' stop",
  "congratsNotes:skip": "the congratulations notes' record",
  "congratsNotes:status": "the congratulations notes' counts",
  "congratsNotes:unhold": "the congratulations notes' record",
  "consularReports:deleteById": "a removal asked for by email",
  "consularReports:hide": "takes a consulate report off the pages",
  "documents:serveCaseFile": "served by convex/http.ts, which imports it",
  "inboundFilter:deleteHeld": "admin pages opened before `act` replaced it, gone from Jan 2, 2027",
  "inboundFilter:markSpam": "admin pages opened before `act` replaced it, gone from Jan 2, 2027",
  "inboundFilter:release": "admin pages opened before `act` replaced it, gone from Jan 2, 2027",
  "inboundFilter:setSenderVerdict": "marks a sender as wanted or spam",
  "lib/rag/ingest:ingestAllKnowledge": "loads the assistant's whole knowledge again",
  "marketingEmail:syncContacts": "matches Resend's contacts to the accounts",
  "policyConsent:startNotices": "starts the notice of a policy change",
  "retention:eraseLoggedWords": "takes a person's words out of the change log, by an approved count",
  "siteReviews:rebuildTally": "counts the review stars again",
  "siteReviews:removeById": "removes a test's review",
  "supportEmail:markSpamOrMarketing": "files a support message that gets no reply",
  "testData:removeOwnerBulletinTest": "removes a test's rows",
  "testData:removeOwnerTest": "removes a test's rows",
  "whatsNewEmail:count": "counts who the what's new note would reach",
  "whatsNewEmail:start": "starts the what's new note",
};

const COMMENT = /^\s*(?:\*|\/\/|#|\/\*)/;
const isTest = (path: string) => /\.test\.|__tests__|\/test_/.test(path);
const read = (path: string) => readFileSync(path, "utf8");

const files = execFileSync("git", ["ls-files", "--", "convex", "src", "scripts", "extension", "public", "../.github"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => f && !f.includes("_generated") && !isTest(f) && (/\.(?:tsx?|m?js|cjs|py|sh|yml)$/.test(f) || f.includes("/bin/")) && existsSync(f));

/** `module:function` for each exported Convex function. */
const defined = files
  .filter((f) => f.startsWith("convex/") && f.endsWith(".ts"))
  .flatMap((f) =>
    [...read(f).matchAll(/^export const (\w+) = \w*(?:[qQ]uery|[mM]utation|[aA]ction)\(/gm)].map((m) => `${f.slice("convex/".length, -".ts".length)}:${m[1]!}`),
  );

/** Each `module.function` and `module:function` a file writes outside its comments, the module by its last name. */
function calledIn(path: string): string[] {
  const code = read(path)
    .split("\n")
    .filter((line) => !COMMENT.test(line))
    .join("\n");
  return [...code.matchAll(/(?=\b(\w+)"?\]?\s*[.:]\s*(\w+)\b)/g)].map((m) => `${m[1]!}:${m[2]!}`);
}

describe("Convex functions", () => {
  const called = new Set(files.flatMap(calledIn));
  const uncalled = defined.filter((name) => !called.has(name.split("/").at(-1)!)).sort();

  it("reads the functions and their callers at all", () => {
    expect(defined.length).toBeGreaterThan(900);
    expect(uncalled).not.toContain("cases:list");
    expect(uncalled).toContain("caseRestore:fromDeletedCopy");
  });

  it("each have a caller, or a line above saying what it's run by hand for", () => {
    expect(uncalled).toEqual(Object.keys(BY_HAND).sort());
  });
});
