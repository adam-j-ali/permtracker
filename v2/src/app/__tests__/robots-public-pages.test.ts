/**
 * No public page is blocked by robots.txt.
 *
 * A robots.txt path is a prefix, so '/api' blocked '/api-terms' and Search
 * Console listed the page "indexed, though blocked by robots.txt" (Oct 4
 * 2026). Every page under the public tree is checked against the '*' group
 * with the longest-match rule crawlers use (RFC 9309).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { GET as serverCardRoute } from "../mcp/server-card/route";
import robots from "../robots";
import { GET as openapiRoute } from "../v1/openapi.json/route";
import { GET as postmanRoute } from "../v1/postman.json/route";

const PUBLIC = path.join(process.cwd(), "src/app/(site)/(public)");

function publicPaths(dir = PUBLIC, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (name.startsWith("[") || name.startsWith("_") || name.startsWith("@")) continue;
    const seg = name.startsWith("(") ? "" : `/${name}`;
    const child = path.join(dir, name);
    if (fs.existsSync(path.join(child, "page.tsx"))) out.push(prefix + seg || "/");
    out.push(...publicPaths(child, prefix + seg));
  }
  return out;
}

function list(v: string | string[] | undefined): string[] {
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
}

/** A rule matches from the start of the path; `*` is any run of characters and a final `$` ends the path (RFC 9309). */
function matches(rule: string, p: string): boolean {
  const anchored = rule.endsWith("$");
  const body = (anchored ? rule.slice(0, -1) : rule).split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"));
  return new RegExp(`^${body.join(".*")}${anchored ? "$" : ""}`).test(p);
}

/** RFC 9309: the longest matching rule decides; a tie goes to allow. */
function allowed(p: string, allow: string[], disallow: string[]): boolean {
  const longest = (rules: string[]) => Math.max(-1, ...rules.filter((r) => r && matches(r, p)).map((r) => r.length));
  return longest(allow) >= longest(disallow);
}

describe("robots.txt", () => {
  const rules = list(robots().rules as never).find((r: { userAgent?: string | string[] }) =>
    list(r.userAgent).includes("*"),
  ) as { allow?: string | string[]; disallow?: string | string[] };
  const pages = publicPaths();

  it("finds the public pages it checks", () => {
    expect(pages.length).toBeGreaterThan(80);
    expect(pages).toContain("/api-terms");
  });

  it("blocks no public page", () => {
    const blocked = pages.filter((p) => !allowed(p, list(rules.allow), list(rules.disallow)));
    expect(blocked).toEqual([]);
  });

  it("still blocks the API itself", () => {
    expect(allowed("/api/case-search", list(rules.allow), list(rules.disallow))).toBe(false);
  });

  it("opens the API's and the MCP server's documents, never their answers (Dec 25 2026)", () => {
    const [allow, disallow] = [list(rules.allow), list(rules.disallow)];
    for (const doc of ["/v1/openapi.json", "/v1/postman.json", "/mcp/server-card"]) {
      expect(allowed(doc, allow, disallow), doc).toBe(true);
    }
    for (const answer of ["/v1/lookup", "/v1/cases", "/mcp"]) {
      expect(allowed(answer, allow, disallow), answer).toBe(false);
    }
  });

  it("keeps each of those documents out of search results", async () => {
    for (const GET of [openapiRoute, postmanRoute, serverCardRoute]) {
      expect((await GET()).headers.get("X-Robots-Tag")).toBe("noindex");
    }
  });

  it("keeps crawlers off searches with a name in the address, and the search pages open", () => {
    for (const page of ["/case-search", "/lca-cases", "/pwd-cases"]) {
      expect(allowed(page, list(rules.allow), list(rules.disallow))).toBe(true);
      expect(allowed(`${page}?q=Microsoft`, list(rules.allow), list(rules.disallow))).toBe(false);
    }
    // The sponsor finder renders every ?job= variant per request, each canonical to the bare page.
    expect(allowed("/sponsor-finder", list(rules.allow), list(rules.disallow))).toBe(true);
    expect(allowed("/sponsor-finder?job=nurse&page=2", list(rules.allow), list(rules.disallow))).toBe(false);
    // A search page's own children are pages, not searches.
    expect(allowed("/perm-cases", list(rules.allow), list(rules.disallow))).toBe(true);
  });

  it("keeps crawlers off a sources view in the address, on any page (D3, Nov 25 2026)", () => {
    const disallow = list(rules.disallow);
    expect(disallow).toContain("/*?source=");
    expect(allowed("/perm-queue", list(rules.allow), disallow)).toBe(true);
  });

  it("keeps crawlers off a receipt number in the address, and the receipt page open (Nov 25 2026)", () => {
    expect(allowed("/uscis-case-status", list(rules.allow), list(rules.disallow))).toBe(true);
    expect(allowed("/uscis-case-status?receipt=EAC3512312345", list(rules.allow), list(rules.disallow))).toBe(false);
    expect(allowed("/uscis-account-reader", list(rules.allow), list(rules.disallow))).toBe(true);
  });

  it("keeps crawlers off each block's list of checked receipt numbers, and the block pages open (Nov 29 2026)", () => {
    const [allow, disallow] = [list(rules.allow), list(rules.disallow)];
    for (const page of ["/uscis-receipt-blocks", "/uscis-receipt-blocks/IOE09123", "/embed/uscis-receipt-blocks"]) {
      expect(allowed(page, allow, disallow), page).toBe(true);
    }
    for (const page of ["/uscis-receipt-blocks/IOE09123/numbers", "/uscis-receipt-blocks/IOE09123/numbers?page=4&per=100"]) {
      expect(allowed(page, allow, disallow), page).toBe(false);
    }
  });

  it("reads a wildcard rule the way crawlers do", () => {
    expect(matches("/perm-queue/*/", "/perm-queue/2026-01/15")).toBe(true);
    expect(matches("/perm-queue/*/", "/perm-queue/2026-01")).toBe(false);
    expect(matches("/*?source=", "/perm-queue?source=dol")).toBe(true);
    expect(matches("/*?source=", "/perm-queue")).toBe(false);
    expect(matches("/api", "/api-terms")).toBe(true);
    expect(matches("/api$", "/api-terms")).toBe(false);
  });
});
