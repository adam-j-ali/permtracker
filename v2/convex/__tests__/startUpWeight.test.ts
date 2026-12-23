/**
 * Three parts no ordinary function needs when it starts: the sign-in library (270 KB, for one read of the user's id:
 * lib/authUserId.ts), the whole schema (every table, for the cases table's validators: lib/casesTable.ts) and the mail
 * client's library (170 KB, loaded when an email goes out: lib/realMail.ts). Convex loads everything a file imports each
 * time it starts cold. Size alone costs little (1.5 MB of our own code starts in about 0.2 s, read on production Dec 23
 * 2026); a library that does work as it loads costs seconds (the email renderer took 1.8 s of every sign-in), so none of
 * them belongs in a function that doesn't use it.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { reaches, ROOT } from "../../test-utils/convexImports";

// The sign-in functions and the web routes are built from the sign-in library; the schema holds its tables.
const NEEDS_IT = new Set(["auth.ts", "http.ts", "schema.ts"]);
const HEAVY = /^(@convex-dev\/auth\/server|resend|convex\/schema\.ts)$/;

describe("what a Convex function loads when it starts", () => {
  const files = readdirSync(join(ROOT, "convex")).filter(
    (f) => f.endsWith(".ts") && !/\.(test|config|d)\.ts$/.test(f) && !NEEDS_IT.has(f) && !/^["']use node["']/m.test(readFileSync(join(ROOT, "convex", f), "utf8")),
  );

  it("never the sign-in library, the whole schema or the mail client", () => {
    expect(files.length).toBeGreaterThan(100);
    expect([...new Set(files.flatMap((f) => reaches(`convex/${f}`, HEAVY)))]).toEqual([]);
  });

  it("would see one: the sign-in functions reach the library", () => {
    expect(reaches("convex/auth.ts", HEAVY)).toContain("convex/auth.ts imports @convex-dev/auth/server");
  });
});
