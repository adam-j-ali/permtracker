import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * One hub, one name: the data overview that lived at /tools folded into /today, where every step stands. Its old
 * address, and the older ones that pointed at it, answer a permanent redirect to /today in one hop. Only the exact
 * address moves: every calculator keeps its own page under /tools/.
 */

vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));

type Redirect = { source: string; destination: string; permanent?: boolean };

const PUBLIC = join(__dirname, "..", "(site)", "(public)");

async function redirects(): Promise<Redirect[]> {
  const config = (await import("../../../next.config")).default as { redirects: () => Promise<Redirect[]> };
  return config.redirects();
}

describe("the hub's old addresses", () => {
  it.each([
    ["/tools", "/today"],
    ["/demo", "/today"],
    ["/demo.html", "/today"],
  ])("%s answers a permanent redirect to %s", async (from, to) => {
    // Arrange
    const rules = await redirects();
    // Act
    const rule = rules.find((r) => r.source === from);
    // Assert
    expect(rule?.destination).toBe(to);
    expect(rule?.permanent).toBe(true);
  });

  it("moves the exact address only, never a calculator under /tools/", async () => {
    // Arrange
    const rules = await redirects();
    // Act
    const wide = rules.filter((r) => r.source.startsWith("/tools/:") || r.source.startsWith("/tools(") || r.source === "/tools/(.*)");
    // Assert
    expect(wide).toEqual([]);
  });

  it("points at a page that exists, and leaves no page behind at the old address", () => {
    expect(existsSync(join(PUBLIC, "today", "page.tsx"))).toBe(true);
    expect(existsSync(join(PUBLIC, "tools", "page.tsx"))).toBe(false);
    expect(existsSync(join(PUBLIC, "tools", "perm-timeline-calculator", "page.tsx"))).toBe(true);
  });
});
