import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { HIDDEN_NOTICE } from "../../../convex/lib/policyNoticeMark";

const V2 = join(__dirname, "../../..");

/** Reads that need no mark: they look a row up by its number, or read one source that never carries it. */
const NEEDS_NONE: Record<string, string> = {
  "src/lib/db/consularPosts.ts": "embassy notices alone",
  "scripts/daily_monitor.py": "Federal Register numbers alone",
  "scripts/render_policy_pdfs.py": "Federal Register PDFs alone",
  "scripts/ingest_policy_notices.py": "the Register's own rows, and a count of what's stored",
  "scripts/ingest_court_opinions.py": "writes the mark",
  "scripts/lib_policy_feed.py": "the writer",
};

const files = (dir: string, end: RegExp): string[] =>
  readdirSync(join(V2, dir), { recursive: true, encoding: "utf8" })
    .filter((f) => end.test(f) && !/__tests__|_generated|\.test\.|(^|\/)test_|node_modules/.test(f))
    .map((f) => `${dir}/${f}`);

describe("a notice marked off subject is shown nowhere", () => {
  const readers = [...files("src", /\.tsx?$/), ...files("convex", /\.ts$/), ...files("scripts", /\.py$/)].filter((f) => {
    const text = readFileSync(join(V2, f), "utf8");
    return /FROM policy_notices\b|table: "policy_notices"/.test(text);
  });

  it("finds the readers it exists for", () => {
    expect(readers).toEqual(expect.arrayContaining(["src/lib/db/policyNotices.ts", "convex/newsletter.ts", "scripts/policy_update.py"]));
  });

  it("every reader leaves the marked rows out, or says why it needn't", () => {
    // An ingest reads its own source's rows by number to know what's stored; the courts' is the one that marks them.
    const open = readers.filter((f) => !(f in NEEDS_NONE) && !/^scripts\/ingest_/.test(f))
      .filter((f) => !/\b(SHOWN_NOTICE|HIDDEN)\b/.test(readFileSync(join(V2, f), "utf8")));
    expect(open).toEqual([]);
  });

  it("both languages write the same word", () => {
    expect(readFileSync(join(V2, "scripts/lib_policy_feed.py"), "utf8")).toContain(`HIDDEN = "${HIDDEN_NOTICE}"`);
  });
});
