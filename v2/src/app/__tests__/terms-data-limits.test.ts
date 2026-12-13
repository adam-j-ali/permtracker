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

  it("forbid training an AI model on the compiled dataset, and welcome assistants that answer a person and link to the page", () => {
    expect(page).toContain("to train or tune an artificial intelligence model.");
    expect(page).toContain("Search engines and assistants that read a page to answer a person's question, and link to it, are welcome");
  });

  it("are dated for the change, or a later one", () => {
    // Nov 30 2026 added the data limits; Dec 13 2026 the session replay window.
    expect(page).toContain("Last Updated: December 13, 2026");
  });
});
