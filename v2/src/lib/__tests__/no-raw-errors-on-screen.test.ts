import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

/**
 * An error's own message is for the logs: from the backend it can read "[Request ID: ...] Server Error". What a person
 * sees goes through plainError (src/lib/caseWriteErrors.ts), which keeps the server's reason when it gave one and says
 * the caller's plain sentence when it didn't. The admin pages, which one person reads, keep the raw text.
 */
const files = execFileSync("git", ["ls-files", "src/app", "src/components", "src/hooks"], { encoding: "utf8" })
  .split("\n")
  .filter((f) => /\.tsx?$/.test(f) && !/__tests__|\.test\.|\.stories\.|\/admin\//.test(f));

/** A raw message handed to a toast, a form's error or a result shown on screen, on one line or the next two. */
const SHOWN = /(?:toast\.error\(|setErrors?\(|setError\w*\(|\berror:\s*|errorMsg\s*=\s*|const message\s*=\s*)[^;]{0,80}?instanceof Error\s*\?\s*\w+\.message/g;

/**
 * Where the raw text is read to choose the words, or goes to a log and an API's own answer, never to the screen as it
 * is: the sign-in pages map it, the chat's tools and the cron route log it, and the import's reader names what's wrong
 * with the person's own file.
 */
const READS_IT = [
  /\(auth\)\/(login|signup|reset-password)\//,
  /^src\/components\/error\/auth-error\.ts$/,
  /^src\/app\/api\/(chat\/create-tools|cron\/dispatch|google\/disconnect)/,
];
const PARSES_THE_FILE = "src/components/cases/ImportModal.tsx";

describe("errors a person sees", () => {
  it("never carry the raw message", () => {
    const found = files.filter((f) => !READS_IT.some((re) => re.test(f))).flatMap((f) => [...readFileSync(f, "utf8").matchAll(SHOWN)].map((m) => `${f}: ${m[0].replace(/\s+/g, " ").slice(0, 90)}`));
    expect(found.filter((x, i) => !(x.startsWith(PARSES_THE_FILE) && found.findIndex((y) => y.startsWith(PARSES_THE_FILE)) === i))).toEqual([]);
  });
});
