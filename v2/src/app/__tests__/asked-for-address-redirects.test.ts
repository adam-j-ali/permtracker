import { existsSync } from "node:fs";
import { join } from "node:path";
import { getPathMatch } from "next/dist/shared/lib/router/utils/path-match";
import { prepareDestination } from "next/dist/shared/lib/router/utils/prepare-destination";
import { describe, expect, it, vi } from "vitest";

/**
 * Addresses the server's log showed people, assistants, search engines and messages asking for, that answered 404:
 * guessed page names, a case number or receipt written into the address, a form's name glued onto a link, occupation
 * pages' retired "-2" addresses, and two pictures crawlers ask for by old or borrowed names. Each answers a permanent
 * redirect to what answers it.
 *
 * Every address is run through the whole list the way Next runs it (its own matcher, first rule wins, any case), so a
 * pattern that catches too much or an earlier rule that gets there first fails here, not on the live site.
 */

vi.mock("@sentry/nextjs/config", () => ({ withSentryConfig: (c: unknown) => c }));
vi.mock("@serwist/next", () => ({ default: () => (c: unknown) => c }));
vi.mock("@next/bundle-analyzer", () => ({ default: () => (c: unknown) => c }));

type Redirect = { source: string; destination: string; permanent?: boolean };

const APP = join(__dirname, "..");
const PUBLIC_PAGES = join(APP, "(site)", "(public)");

async function redirects(): Promise<Redirect[]> {
  const config = (await import("../../../next.config")).default as { redirects: () => Promise<Redirect[]> };
  return config.redirects();
}

/** Where an address lands after one hop, as Next's router works it out (resolve-routes, "handle redirect"), or null. */
async function land(address: string): Promise<{ to: string; permanent: boolean } | null> {
  const url = new URL(address, "https://permtracker.app");
  const query = Object.fromEntries(url.searchParams);
  for (const rule of await redirects()) {
    const match = getPathMatch(rule.source, {
      strict: true,
      removeUnnamedParams: true,
      sensitive: false,
      regexModifier: (re: string) => re.replace(/\^/, "^(?!\\/_next)").replace(/\$$/, "(?:\\/)?$"),
    });
    const params = match(url.pathname);
    if (!params) continue;
    const { parsedDestination } = prepareDestination({ appendParamsToQuery: false, destination: rule.destination, params, query });
    const search = new URLSearchParams(parsedDestination.query as Record<string, string>).toString();
    return { to: `${parsedDestination.pathname}${search ? `?${search}` : ""}${parsedDestination.hash ?? ""}`, permanent: rule.permanent === true };
  }
  return null;
}

describe("addresses people ask for that were never pages", () => {
  it.each([
    ["/about-us", "/about"],
    ["/team", "/about"],
    ["/our-team", "/about"],
    ["/leadership", "/about"],
    ["/contact-us", "/contact"],
    ["/privacy-policy", "/privacy"],
    ["/legal/privacy", "/privacy"],
    ["/terms-of-service", "/terms"],
    ["/employers", "/perm-employers"],
    ["/perm-backlog", "/perm-queue"],
    ["/global-visa-wait-times", "/visa-wait-times"],
    ["/llm.txt", "/llms.txt"],
    ["/n400", "/n400-by-field-office"],
    ["/N-400", "/n400-by-field-office"],
    ["/i485", "/uscis-processing-times/i-485"],
    ["/i-129f", "/uscis-processing-times/i-129f"],
    ["/n600", "/uscis-processing-times/n-600"],
    ["/perm", "/perm-queue"],
    ["/perm-", "/perm-queue"],
    ["/pwd", "/pwd-cases"],
    ["/support", "/contact"],
    ["/consulates", "/consular-posts"],
    ["/uscis-field-offices", "/i485-by-field-office"],
    ["/h1b-employers/metro/houston-pasadena-the-woodlands-tx", "/h1b-employers"],
    ["/images/favicon-196x196.png", "/icon-192.png"],
    ["/search?q=acme", "/find?q=acme"],
    ["/search", "/find"],
    ["/perm-queue/perm-2026-11.png", "/perm-queue/2026-11/share.png"],
    ["/og/salary-explorer.jpg", "/og/perm-wages.jpg"],
  ])("%s lands on %s", async (from, to) => {
    // Act
    const hop = await land(from);
    // Assert
    expect(hop).toEqual({ to, permanent: true });
  });
});

describe("a number written into the address", () => {
  it.each([
    ["/uscis-case-status/EAC3512345678", "/uscis-case-status?receipt=EAC3512345678"],
    ["/case/G-100-26045-123456", "/perm-case-status?case=G-100-26045-123456"],
    ["/case/A-12345-12345", "/perm-case-status?case=A-12345-12345"],
    ["/case/JO-A-300-26045-123456", "/perm-case-status?case=JO-A-300-26045-123456"],
    ["/case/EAC3512345678", "/perm-case-status?case=EAC3512345678"],
    ["/perm-cases/G-100-26045-123456", "/perm-case-status?case=G-100-26045-123456"],
    ["/perm-cases/P-100-26045-123456", "/perm-case-status?case=P-100-26045-123456"],
    ["/perm/G-100-26045-123456", "/perm-case-status?case=G-100-26045-123456"],
    ["/lca/I-200-26045-123456", "/perm-case-status?case=I-200-26045-123456"],
    ["/pwd-case/P-100-26045-123456", "/perm-case-status?case=P-100-26045-123456"],
    ["/uscis-receipt/EAC3512345678", "/uscis-case-status?receipt=EAC3512345678"],
  ])("%s opens the lookup on it: %s", async (from, to) => {
    expect(await land(from)).toEqual({ to, permanent: true });
  });

  it.each([
    ["/uscis-case-statusI-765", "/uscis-case-status"],
    ["/uscis-case-statusI-130", "/uscis-case-status"],
    ["/perm-case-statusI-140", "/perm-case-status"],
  ])("a form's name glued onto the lookup's address is dropped: %s", async (from, to) => {
    expect(await land(from)).toEqual({ to, permanent: true });
  });
});

describe("the occupation pages' retired -2 addresses", () => {
  it.each([
    "education-administrators-postsecondary",
    "healthcare-social-workers",
    "physics-teachers-postsecondary",
  ])("/perm-wages/%s-2 lands on its page", async (slug) => {
    expect(await land(`/perm-wages/${slug}-2`)).toEqual({ to: `/perm-wages/${slug}`, permanent: true });
  });
});

describe("what the new rules leave alone", () => {
  it.each([
    "/perm-cases",
    "/perm-case-status",
    "/uscis-case-status",
    "/case-search",
    "/perm-wages/n-a-38",
    "/perm-wages/healthcare-social-workers",
    "/perm-employers/studio-mai-100",
    "/perm-employers/acme-ds-260-inc",
    "/uscis-receipt-blocks/IOE09367",
    "/perm-cases/not-a-number",
    "/tools/n400-early-filing",
    "/uscis-processing-times/i-765",
    "/perm-queue",
    "/n400-by-field-office",
    "/h1b-employers/texas",
    "/perm-queue/2026-11",
    "/perm-queue/2026-11/share.png",
  ])("%s is answered by its own route", async (address) => {
    expect(await land(address)).toBeNull();
  });
});

describe("every landing page exists", () => {
  it.each([
    join(PUBLIC_PAGES, "about", "page.tsx"),
    join(PUBLIC_PAGES, "contact", "page.tsx"),
    join(PUBLIC_PAGES, "privacy", "page.tsx"),
    join(PUBLIC_PAGES, "terms", "page.tsx"),
    join(PUBLIC_PAGES, "perm-employers", "page.tsx"),
    join(PUBLIC_PAGES, "perm-queue", "page.tsx"),
    join(PUBLIC_PAGES, "visa-wait-times", "page.tsx"),
    join(PUBLIC_PAGES, "n400-by-field-office", "page.tsx"),
    join(PUBLIC_PAGES, "i485-by-field-office", "page.tsx"),
    join(PUBLIC_PAGES, "pwd-cases", "page.tsx"),
    join(PUBLIC_PAGES, "consular-posts", "page.tsx"),
    join(PUBLIC_PAGES, "h1b-employers", "page.tsx"),
    join(PUBLIC_PAGES, "uscis-processing-times", "[form]", "page.tsx"),
    join(PUBLIC_PAGES, "uscis-case-status", "page.tsx"),
    join(PUBLIC_PAGES, "perm-case-status", "page.tsx"),
    join(PUBLIC_PAGES, "perm-wages", "[slug]", "page.tsx"),
    join(APP, "llms.txt", "route.ts"),
    join(APP, "find", "route.ts"),
    join(APP, "..", "..", "public", "icon-192.png"),
    join(APP, "..", "..", "public", "og", "perm-wages.jpg"),
    join(PUBLIC_PAGES, "perm-queue", "[month]", "share.png", "route.ts"),
  ])("%s", (file) => {
    expect(existsSync(file)).toBe(true);
  });
});
