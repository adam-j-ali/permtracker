import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

/**
 * The Terms forbid getting around the limits that protect our data, and training an AI model on the compiled dataset,
 * while welcoming assistants that read a page to answer a person (approved Nov 29 2026, 11:13 PM EST).
 */
const page = readFileSync(join(process.cwd(), "src/app/(site)/(public)/terms/page.tsx"), "utf8")
  .replace(/&apos;/g, "'")
  .replace(/\s+/g, " ");

describe("the Terms on our data", () => {
  it("forbid getting around a limit, from a script, over many addresses or with another person's key", () => {
    expect(page).toContain("Get around a limit or check that protects the Service or its data.");
    expect(page).toContain("Sending a browser's identity from a script counts, and so do spreading requests over many addresses or accounts and using another person's API key");
  });

  it("forbid training an AI model on the compiled dataset, apart from the open data files, and welcome assistants that answer a person and link to the page", () => {
    expect(page).toContain("to train or tune an artificial intelligence model, apart from the files on Open data.");
    expect(page).toContain("Search engines and assistants that read a page to answer a person's question, and link to it, are welcome");
  });

  it("are dated for the change, or a later one", () => {
    // Nov 30 2026 added the data limits; Dec 13 2026 the session replay window; Dec 14 2026 training on the open data files.
    const m = /Last Updated: ([A-Z][a-z]+ \d{1,2}, \d{4})/.exec(page);
    expect(Date.parse(m![1]!)).toBeGreaterThanOrEqual(Date.parse("December 22, 2026"));
  });
});
