import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { allStatusMeanings } from "@/lib/permStatus";
import { statusAnchor } from "@/lib/statusDictionary";

/**
 * Every PERM step has an address a person can send: a page, or an id on one. The
 * one step without is DOL's Atlanta processing center, which has no page.
 */
const read = (rel: string) => readFileSync(join(process.cwd(), rel), "utf8");
const PUBLIC = "src/app/(site)/(public)";

describe("every PERM step has an address", () => {
  it.each([
    ["recruitment", "perm-recruitment"],
    ["waiting period and filing window", "tools/perm-deadline-calculator"],
    ["analyst review", "perm-queue"],
    ["RFI, hold, audit and appeals", "perm-rfi-audit"],
  ])("%s has its page", (_step, route) => {
    expect(existsSync(join(process.cwd(), PUBLIC, route, "page.tsx"))).toBe(true);
  });

  it("every DOL status word has its own row on the statuses page", () => {
    const page = read(`${PUBLIC}/perm-case-statuses/page.tsx`);
    expect(page).toContain("const anchor = statusAnchor(m.status);");
    expect(page).toContain("<details key={m.status} id={anchor}");
    const ids = allStatusMeanings().map((m) => statusAnchor(m.status));
    for (const id of ["certified", "withdrawn", "denied", "nord-issued", "application-on-hold"]) {
      expect(ids).toContain(id);
    }
  });

  it("each step after a detour has its own row", () => {
    expect(read("src/components/rfi/StepByStep.tsx")).toContain("id={`step-${statusAnchor(s.status)}`}");
  });

  it.each([
    [`${PUBLIC}/perm-recruitment/page.tsx`, ["timing", "additional-steps", "notice-of-filing", "papers"]],
    [`${PUBLIC}/policy-changes/page.tsx`, ["decisions"]],
  ])("%s holds its ids", (file, ids) => {
    const page = read(file);
    for (const id of ids) expect(page).toContain(`id="${id}"`);
  });
});
