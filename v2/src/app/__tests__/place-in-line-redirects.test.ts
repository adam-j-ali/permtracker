import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

/**
 * One page per question: "where am I in the green card line?" was three pages (the priority date calculator, the
 * green card line and the I-485 queue position), and they're one at the address readers used most. Each old address
 * answers a permanent redirect to its own part of that page, and leaves no page behind.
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

describe("the place-in-line page's old addresses", () => {
  it.each([
    ["/tools/priority-date-calculator", "/tools/i485-queue-position#bulletin"],
    ["/tools/green-card-line", "/tools/i485-queue-position#people-ahead"],
    ["/priority-date-calculator", "/tools/i485-queue-position#bulletin"],
    ["/green-card-line", "/tools/i485-queue-position#people-ahead"],
  ])("%s answers a permanent redirect to %s", async (from, to) => {
    // Arrange
    const rules = await redirects();
    // Act
    const rule = rules.find((r) => r.source === from);
    // Assert
    expect(rule?.destination).toBe(to);
    expect(rule?.permanent).toBe(true);
  });

  it("lands each on a section the page carries", () => {
    // Arrange
    const page = readFileSync(join(PUBLIC, "tools", "i485-queue-position", "page.tsx"), "utf8");
    const lib = readFileSync(join(__dirname, "..", "..", "lib", "placeInLine.ts"), "utf8");
    // Act + Assert: the anchors are the page's own section ids, by name.
    expect(lib).toMatch(/bulletin: "bulletin"/);
    expect(lib).toMatch(/line: "people-ahead"/);
    expect(page).toContain("id={PLACE_SECTION.bulletin}");
    expect(page).toContain("id={PLACE_SECTION.line}");
  });

  it("points at a page that exists, and leaves no page behind at the old addresses", () => {
    expect(existsSync(join(PUBLIC, "tools", "i485-queue-position", "page.tsx"))).toBe(true);
    expect(existsSync(join(PUBLIC, "tools", "priority-date-calculator", "page.tsx"))).toBe(false);
    expect(existsSync(join(PUBLIC, "tools", "green-card-line", "page.tsx"))).toBe(false);
  });
});
