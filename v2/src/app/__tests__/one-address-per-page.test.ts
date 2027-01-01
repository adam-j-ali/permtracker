import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { beforeAll, describe, expect, it, vi } from "vitest";

/**
 * A page has one address. The analytics relay needs its slash, so Next's own redirect is off and the first entry of
 * redirects() stands in for it. Without that entry /perm-queue/ and /perm-queue are two pages with the same words.
 */

vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));

type Redirect = { source: string; destination: string; permanent?: boolean };

let first: Redirect;
let matches: (path: string) => boolean;

beforeAll(async () => {
  const config = (await import("../../../next.config")).default as { redirects: () => Promise<Redirect[]> };
  first = (await config.redirects())[0];
  const shape = pathToRegexp(first.source, [], { strict: true, sensitive: false });
  matches = (path) => shape.test(path);
});

describe("an address ending in a slash", () => {
  it.each(["/uscis-case-status/", "/perm-case-status/", "/embed/case-status/", "/uscis-receipt-blocks/IOE0900000/numbers/", "/perm-queue/"])(
    "%s goes to the page's own address",
    (path) => {
      expect(matches(path)).toBe(true);
      expect(first).toMatchObject({ destination: "/:path", permanent: true });
    },
  );

  it.each(["/", "/perm-queue", "/ingest/e/", "/ingest/decide/", "/c/block-queue/", "/api/auth/", "/v1/records/", "/mcp/", "/.well-known/security.txt/"])(
    "%s is left alone",
    (path) => {
      expect(matches(path)).toBe(false);
    },
  );
});
