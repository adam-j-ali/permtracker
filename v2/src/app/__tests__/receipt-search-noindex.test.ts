import { pathToRegexp } from "next/dist/compiled/path-to-regexp";
import { matchHas } from "next/dist/shared/lib/router/utils/prepare-destination";
import { describe, expect, it, vi } from "vitest";

/**
 * The search's pages that list the USCIS receipts our sample checked are kept out of search engines (Dec 9 2026): the
 * Privacy Policy says so of every page that lists a receipt number we checked, the search among them. The real config
 * is loaded and its rules applied the way Next applies them, its `has` conditions by Next's own matcher, a later rule's
 * key overriding an earlier one's.
 */

vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));

type Has = { type: "query"; key: string; value?: string };
type Rule = { source: string; has?: Has[]; headers: { key: string; value: string }[] };

async function robotsOf(address: string): Promise<string | undefined> {
  const config = (await import("../../../next.config")).default as { headers: () => Promise<Rule[]> };
  const url = new URL(address, "https://permtracker.app");
  const query = Object.fromEntries(url.searchParams);
  let robots: string | undefined;
  for (const rule of await config.headers()) {
    const re = pathToRegexp(rule.source, [], { strict: true, sensitive: false, delimiter: "/" });
    if (!re.test(url.pathname)) continue;
    if (rule.has && matchHas({ headers: {} } as never, query, rule.has as never, []) === false) continue;
    for (const h of rule.headers) if (h.key.toLowerCase() === "x-robots-tag") robots = h.value;
  }
  return robots;
}

describe("the search's pages that list immigration court cases one by one", () => {
  it("say noindex on both of the search's pages, and the counts stay as they were", async () => {
    for (const page of ["/case-search", "/immigration-courts/explore"]) {
      for (const ask of ["court_cases=waiting&court=MIA", "court_days=2026-03", "court_days_from=2026-03-01", "court_days_to=2026-03-31"]) {
        expect(await robotsOf(`${page}?${ask}`), ask).toBe("noindex, follow");
      }
      expect(await robotsOf(`${page}?programs=courts&court=MIA&group_by=judge`)).toBeUndefined();
    }
  });
});

describe("the search's pages that list receipts", () => {
  it("say noindex for the receipts picked, any of a receipt's filters, or a receipt in a list", async () => {
    for (const address of [
      "/case-search?programs=uscis",
      "/case-search?programs=perm,uscis&groups=approved",
      "/case-search?form=I-485",
      "/case-search?center=EAC",
      "/case-search?block=IOE00000",
      "/case-search?received=2026-03",
      "/case-search?received_from=2026-01&received_to=2026-03",
      "/case-search?moved=2026-11",
      "/case-search?moved_from=2026-11-01",
      "/case-search?numbers=G-100-26045-000001,IOE0000000002",
      "/case-search?numbers=ioe-0000000002",
      "/case-search?q=IOE0000000002%20IOE0000000003",
    ]) {
      expect(await robotsOf(address), address).toBe("noindex, follow");
    }
  });

  it("leave DOL's own searches, the search with nothing asked and every other page as they were", async () => {
    for (const address of [
      "/case-search",
      "/case-search?programs=perm",
      "/case-search?programs=perm,lca&state=CA&sort=state-asc",
      "/case-search?numbers=G-100-26045-000001,G-100-26045-000002",
      "/case-search?q=acme",
      "/case-search?q=IOE0000000002",
      "/tools/uscis-case-inquiry?form=I-140",
      "/perm-cases?programs=uscis",
    ]) {
      expect(await robotsOf(address), address).toBeUndefined();
    }
  });
});
