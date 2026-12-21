import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { explain, missingFrom, modules, partsReading, readersOf, SHARED_EXCUSES } from "../../../../../test-utils/pageReads";

// These tests walk every public page's imports (test-utils/pageReads.ts): seconds of work that passed the 10 s
// limit twice on Dec 7 2026 with the Mac's load near 30. The rest of the suite keeps the strict limit.
vi.setConfig({ testTimeout: 30_000 });

/**
 * The guards on the policy revalidation route, and the way its list can rot:
 * a page that starts reading the rule pipeline without being expired when a
 * rule moves.
 */

const revalidatePath = vi.fn();
vi.mock("next/cache", () => ({ revalidatePath, revalidateTag: vi.fn() }));

const { POST } = await import("../route");
const { POLICY_PAGES, RULE_PARTS } = await import("../paths");

const SECRET = "test-secret-value";
/** What reading the rule watch is: anything used from the rule pipeline's or the policy feed's reader. */
const READS_POLICY = modules("lib/db/rulePipeline", "lib/db/policyNotices");

function post(secret: string | null = SECRET): Request {
  return new Request("https://permtracker.app/api/revalidate-policy", {
    method: "POST",
    headers: secret === null ? {} : { "x-revalidate-secret": secret },
  });
}

beforeEach(() => {
  revalidatePath.mockReset();
  process.env.REVALIDATE_SECRET = SECRET;
});

describe("POST /api/revalidate-policy", () => {
  it("refuses no secret, a wrong secret, and an unconfigured secret", async () => {
    expect((await POST(post(null))).status).toBe(403);
    expect((await POST(post("wrong"))).status).toBe(403);
    delete process.env.REVALIDATE_SECRET;
    expect((await POST(post(null))).status).toBe(403);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("expires every listed page, and every article that shows a rule's status", async () => {
    const res = await POST(post());
    expect(res.status).toBe(200);
    for (const p of POLICY_PAGES) expect(revalidatePath).toHaveBeenCalledWith(p);
    // Control: the article on DOL's PERM proposal uses RuleStatus (its side-by-side table now lives on /policy-changes).
    expect(revalidatePath).toHaveBeenCalledWith("/blog/proposed-perm-rule-rin-1205-ac29");
    const articles = revalidatePath.mock.calls.map((c) => c[0] as string).filter((p) => !(POLICY_PAGES as readonly string[]).includes(p));
    for (const a of articles) {
      const [, type, slug] = a.split("/");
      const src = readFileSync(join(process.cwd(), "content", type!, `${slug}.mdx`), "utf8");
      expect(RULE_PARTS.some((t) => src.includes(`<${t}`)), `${a} expired without a rule part`).toBe(true);
    }
  });

  it("lists every cached page that reads the rule pipeline, through anything it renders", () => {
    const readers = readersOf(READS_POLICY);
    // Control: the known reader must be found, or the check passes over nothing.
    expect(readers.map((r) => r.route)).toContain("/policy-changes");
    const missing = missingFrom(readers, { pages: POLICY_PAGES, parts: RULE_PARTS, excused: SHARED_EXCUSES });
    expect(missing, `read the rule watch but aren't expired when a rule moves:\n${explain(missing, READS_POLICY)}`).toEqual([]);
  });

  it("names exactly the article parts that read the rule watch", () => {
    expect([...RULE_PARTS].sort()).toEqual(partsReading(READS_POLICY));
  });
});
