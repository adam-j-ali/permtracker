import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { land } from "../../../test-utils/redirects";
import { employerKeys, nearAddress, nearPost } from "@/lib/nearAddress";
import { nearEmployerPage } from "@/lib/db/nearPages";
import proxy, { config as proxyConfig } from "@/proxy";
import { maskRowsIndexed, prepareStatement } from "@/lib/privacy/withheld";

/**
 * Addresses that are nearly ours, one table of asked and answered: a fixed rename in next.config.ts, or the rule in
 * src/lib/nearAddress.ts that the proxy asks. The ones with two meanings, or none, stay as they were.
 */

// A made-up name, withheld as the server's setting would write it. Hoisted: the list is read when the module loads.
vi.hoisted(() => {
  process.env.WITHHELD_EMPLOYERS = "quietfield-labs-inc|Quietfield Labs Inc|Employer||7";
});
const read = vi.hoisted(() => vi.fn<(sql: string, args: string[]) => Promise<{ page_slug: string }[]>>());
vi.mock("@/lib/db/client", () => ({ rows: read }));
vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));
const signInPath = vi.hoisted(() => vi.fn());
vi.mock("@convex-dev/auth/nextjs/server", () => ({
  convexAuthNextjsMiddleware: () => signInPath,
  createRouteMatcher: () => () => false,
  nextjsMiddlewareRedirect: () => undefined,
}));

/** Where the first hop goes: next.config first, then the proxy, in Next's order. */
async function answered(address: string): Promise<string | null> {
  return (await land(address))?.to ?? nearAddress(new URL(address, "https://permtracker.app").pathname);
}

describe("an address that's nearly ours opens the page it means", () => {
  it.each([
    // An employer's page under a name of ours that never was.
    ["/employers/acme-inc", "/perm-employers/acme-inc"],
    ["/employer/acme-inc", "/perm-employers/acme-inc"],
    ["/company/acme-inc", "/perm-employers/acme-inc"],
    ["/perm-sponsors/acme-inc", "/perm-employers/acme-inc"],
    ["/h1b-employers/acme-inc", "/perm-employers/acme-inc"],
    ["/employers/Acme%20Trust,%20Inc", "/perm-employers/acme-trust-inc"],
    ["/company/about", "/about"],
    ["/company/team", "/about"],
    ["/h1b-employers/houston-tx", "/h1b-employers"],
    ["/perm-employers/city/cheyenne-wy", "/perm-cities/cheyenne-wy"],
    // A city with no state.
    ["/i485-by-field-office/tampa", "/i485-by-field-office/tampa-florida"],
    ["/i485-by-field-office/tampa-fl", "/i485-by-field-office/tampa-florida"],
    ["/i485-by-field-office/san-jose", "/i485-by-field-office/san-jose-california"],
    ["/i485-by-field-office/washington-dc", "/i485-by-field-office/washington-district-of-columbia"],
    ["/i485-by-field-office/new-york-city", "/i485-by-field-office/new-york-new-york"],
    ["/n400-by-field-office/san-francisco", "/n400-by-field-office/san-francisco-california"],
    ["/uscis-field-offices/tampa", "/i485-by-field-office/tampa-florida"],
    ["/uscis-field-offices/tampa-florida", "/i485-by-field-office/tampa-florida"],
    // Two offices, or a city that is also a state: the list.
    ["/i485-by-field-office/portland", "/i485-by-field-office"],
    ["/i485-by-field-office/washington", "/i485-by-field-office"],
    ["/n400-by-field-office/texas", "/n400-by-field-office"],
    // States.
    ["/perm-states/california", "/immigration-by-state/california"],
    ["/perm-sponsors/washington", "/immigration-by-state/washington"],
    // Occupations and industries, whose pages read the name or the code.
    ["/perm-occupations/15-1232", "/perm-wages/15-1232"],
    ["/perm-jobs/software-developers", "/perm-wages/software-developers"],
    ["/perm-industry/311615", "/perm-industries/311615"],
    ["/consulates/seoul", "/consular-posts/seoul"],
    // The visa bulletin.
    ["/visa-bulletin/january-2027", "/visa-bulletin/2027-01"],
    ["/visa-bulletin/eb-2", "/visa-bulletin/categories"],
    ["/visa-bulletin/eb3", "/visa-bulletin/categories"],
    ["/visa-bulletin/eb-3/china", "/visa-bulletin/categories/eb3-china"],
    ["/visa-bulletin/categories/eb-2-india", "/visa-bulletin/categories/eb2-india"],
    ["/visa-bulletin/categories/eb5-china", "/visa-bulletin/categories"],
    ["/visa-bulletin/uscis-filing-charts", "/visa-bulletin"],
    // Forms, processing times and statuses.
    ["/uscis-processing-times/niw", "/niw-processing-time"],
    ["/uscis-processing-times/eb-1a", "/eb-1-green-card"],
    ["/uscis-processing-times/I-485", "/uscis-processing-times/i-485"],
    ["/uscis-processing-times/n400", "/uscis-processing-times/n-400"],
    ["/uscis-processing-times/i-485/san-antonio", "/i485-by-field-office/san-antonio-texas"],
    ["/uscis-processing-times/n-400/harlingen-tx", "/n400-by-field-office/harlingen-texas"],
    ["/uscis-processing-times/i-129/l-1", "/l-1-visa-processing-time"],
    ["/uscis-processing-times/i-131%23this-week", "/uscis-processing-times/i-131#this-week"],
    ["/uscis-case-status/n-648", "/uscis-processing-times/n-648"],
    ["/uscis-case-status/interview-was-scheduled", "/uscis-case-statuses#interview-was-scheduled"],
    ["/uscis-case-status/card-is-being-produced", "/uscis-case-statuses#card-is-being-produced"],
    ["/uscis-case-status/case-approved", "/uscis-case-statuses#case-approved"],
    ["/uscis/receipt-blocks/IOE09366", "/uscis-receipt-blocks/IOE09366"],
    ["/uscis/processing-times", "/uscis-processing-times"],
    ["/uscis/i485", "/uscis-processing-times/i-485"],
    // Receipt blocks, and a link broken in copying.
    ["/uscis-receipt-blocks/ioe09388/i-485", "/uscis-receipt-blocks/IOE09388"],
    ["/uscis-receipt-blocks/IOE09362/IOE0936270", "/uscis-receipt-blocks/IOE09362/numbers"],
    ["/uscis-receipt-blocks/I-129F", "/uscis-processing-times/i-129f"],
    ["/uscis-receipt-blocks/IOE09376](https:/permtracker.app/uscis-receipt-blocks/IOE09376", "/uscis-receipt-blocks/IOE09376"],
    ["/v1/queue%60", "/v1/queue"],
    // Fixed renames.
    ["/feed", "/feed.xml"],
    ["/rss", "/feed.xml"],
    ["/docs/mcp", "/developers/mcp"],
    ["/api-docs", "/developers"],
    ["/api/v1/queue", "/v1/queue"],
    ["/legal/security", "/security"],
    ["/security/subprocessors", "/privacy"],
    ["/responsible-disclosure", "/security#report"],
    ["/pricing", "/#faq"],
    ["/perm-updates/today", "/perm-queue#today"],
    ["/guides/what-is-perm-labor-certification", "/blog/what-is-perm-labor-certification"],
    ["/tools/h1b-lottery-odds", "/h1b-lottery-odds"],
  ])("%s answers %s", async (from, to) => {
    expect(await answered(from)).toBe(to);
  });
});

describe("what has no one meaning, or is already a page, is left alone", () => {
  it.each([
    "/company/careers",
    "/careers",
    "/jobs",
    "/legal/dpa",
    "/perm-states/atlantis",
    "/i485-by-field-office/atlantis",
    "/i485-by-field-office/tampa-florida",
    "/n400-by-field-office/tampa-florida",
    "/uscis-case-status/i-485",
    "/uscis-case-status/a-wording-nobody-uses",
    "/uscis-processing-times/i-485",
    "/uscis-processing-times/i-485/2026-01",
    "/uscis-processing-times/i-485j",
    "/visa-bulletin/categories",
    "/visa-bulletin/categories/eb2-india",
    "/visa-bulletin/family",
    "/visa-bulletin/2026-12",
    "/uscis-receipt-blocks/IOE09362",
    "/uscis-receipt-blocks/IOE09362/numbers",
    "/h1b-employers/texas",
    "/h1b-employers/american-samoa-x/opengraph-image",
    "/perm-attorneys/someone-example-com",
    "/perm-employers/acme-inc",
    "/v1/queue",
    "/developers",
  ])("%s", async (address) => {
    expect(await answered(address)).toBeNull();
  });
});

describe("an address can't tell a withheld name from a made-up one", () => {
  it.each(["quietfield-labs-inc", "made-up-trading-inc"])("/employers/%s is renamed", async (slug) => {
    expect(await answered(`/employers/${slug}`)).toBe(`/perm-employers/${slug}`);
  });
});

describe("a word every object has is just a word", () => {
  it.each(["constructor", "tostring", "__proto__"])("%s", async (word) => {
    for (const family of ["uscis-processing-times", "perm-states", "i485-by-field-office", "uscis-case-status", "visa-bulletin"]) {
      expect(await answered(`/${family}/${word}`)).toBeNull();
    }
    expect(await answered(`/uscis-processing-times/i-129/${word}`)).toBeNull();
    expect((await answered(`/company/${word}`)) ?? "/perm-employers/").toMatch(/^\/perm-employers\//);
  });
});

describe("the proxy runs for every family the rule reads", () => {
  it.each(["/employers/x", "/i485-by-field-office/x", "/visa-bulletin/x", "/uscis-receipt-blocks/x/y", "/uscis-processing-times/x"])(
    "%s",
    async (path) => {
      const { getPathMatch } = await import("next/dist/shared/lib/router/utils/path-match");
      const sources = proxyConfig.matcher.filter((m): m is string => typeof m === "string");
      expect(sources.some((source) => getPathMatch(source)(path))).toBe(true);
    },
  );
});

describe("the lookup's sandbox session still reaches the sign-in code", () => {
  const go = (path: string) =>
    proxy(new NextRequest(`https://permtracker.app${path}`, { headers: { cookie: "pt_uscis_sandbox=1" } }), {} as never);

  it("on the bare address", async () => {
    signInPath.mockClear();
    await go("/uscis-case-status");
    expect(signInPath).toHaveBeenCalledTimes(1);
  });

  it("and not on a near address", async () => {
    signInPath.mockClear();
    expect((await go("/uscis-case-status/case-approved"))?.status).toBe(308);
    expect(signInPath).not.toHaveBeenCalled();
  });
});

describe("a consulate under a near name", () => {
  const posts = [
    { slug: "bucharest", country: "Romania" },
    { slug: "mumbai", country: "India" },
    { slug: "new-delhi", country: "India" },
    { slug: "abu-dhabi", country: "United Arab Emirates" },
  ];

  it.each([
    ["bucharest-romania", "bucharest"],
    ["romania", "bucharest"],
    ["abudhabi", "abu-dhabi"],
    ["mumbai-bombay", "mumbai"],
  ])("%s is %s", (asked, post) => {
    expect(nearPost(asked, posts)).toBe(post);
  });

  it.each(["india", "atlantis", "bucharest"])("%s is left alone", (asked) => {
    expect(nearPost(asked, posts)).toBeNull();
  });
});

describe("the keys a near employer name is read under", () => {
  it.each([
    ["amazoncom-services-llc", "amazon services"],
    ["kobalt-labs-inc", "kobalt labs"],
    ["north-beam-inc", "northbeam"],
    ["wispr-inc-2", "wispr"],
  ])("%s includes %s", (slug, key) => {
    expect(employerKeys(slug)).toContain(key);
  });
});

describe("the employer page a near name means", () => {
  // A name refused before the read leaves its answer waiting for the next test: each one starts with none.
  beforeEach(() => void read.mockReset());

  it.each(["quietfield-labs-inc", "employer-7"])("never answers a withheld page reached by another name: %s", async (page) => {
    read.mockResolvedValueOnce([{ page_slug: page }]);
    expect(await nearEmployerPage("pretend-former-name")).toBeNull();
  });

  it("asks a statement whose rows the withheld rule drops", async () => {
    read.mockResolvedValueOnce([]);
    await nearEmployerPage("another-pretend-name");
    const [sql, args] = read.mock.calls[0]!;
    const found = [{ page_slug: "quietfield-labs-inc" }, { page_slug: "acme-inc" }];
    expect(maskRowsIndexed(found, prepareStatement(sql, args).ctx, { drop: true }).rows).toEqual([{ page_slug: "acme-inc" }]);
  });

  it("is the one page the name's spellings name", async () => {
    read.mockResolvedValueOnce([{ page_slug: "amazon-com-services-llc" }]);
    expect(await nearEmployerPage("amazoncom-services-llc")).toBe("amazon-com-services-llc");
  });

  it("is none for two pages", async () => {
    read.mockResolvedValueOnce([{ page_slug: "acme-inc" }, { page_slug: "acme-llc" }]);
    expect(await nearEmployerPage("acme")).toBeNull();
  });

  it.each(["quietfield-labs", "quietfield-labs-llc", "quiet-field-labs"])("never reads or answers a withheld name: %s", async (asked) => {
    read.mockResolvedValueOnce([{ page_slug: "quietfield-labs-inc" }]);
    expect(await nearEmployerPage(asked)).toBeNull();
  });
});
