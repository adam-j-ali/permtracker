import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import { policyGroupOf, POLICY_GROUPS } from "@convex/lib/policyAlerts";

/**
 * The Privacy Policy names the policy change follow (convex/policyAlerts.ts) with the sentence the owner approved, word
 * for word, among the emails asked for without an account. It ships with the follow, never before.
 */

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");
const page = read("src/app/(site)/(public)/privacy/page.tsx").replace(/&apos;/g, "'").replace(/\s+/g, " ");

describe("the privacy page and following policy changes", () => {
  it("carries the approved sentence in the alerts without an account", () => {
    const at = page.indexOf(
      "If you follow policy changes, we keep your email address and the kinds of change you picked, and email you when one is recorded, until you stop",
    );
    expect(at).toBeGreaterThan(page.indexOf('id="email-alerts"'));
  });
});

describe("the kinds a person picks from", () => {
  it("cover every document type the record holds, so nothing recorded is followed by nobody", () => {
    const feed = read("src/lib/policyFeed.ts");
    const types = [...feed.matchAll(/export const \w+_TYPE = "([^"]+)"/g)].map((m) => m[1]!);
    expect(types.length).toBeGreaterThan(8);
    expect([...types, "Rule", "Proposed Rule", "Notice", "Presidential Document"].filter((t) => policyGroupOf(t) === null)).toEqual([]);
    expect(new Set(POLICY_GROUPS.map((g) => g.key)).size).toBe(4);
  });
});
