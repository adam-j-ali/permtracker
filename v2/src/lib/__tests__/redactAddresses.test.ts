import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

import {
  carriesInviteKey,
  isLinkedSearchMiss,
  isPrivatePageEvent,
  isPrivatePath,
  redactEvent,
  redactIdentifiers,
  redactShareKey,
} from "@/lib/analyticsRedact";
import { scrubPrivate } from "@/lib/sentryRedact";
import { clientAcceptUrl, newClientLinkKey } from "@convex/lib/clientCaseLinks";
import { newTeamKey, teamAcceptUrl } from "@convex/lib/team";

/**
 * What a page address may tell PostHog. The Privacy Policy says case numbers are
 * taken out of page addresses before anything is sent and that a USCIS receipt
 * number is never shared; this is the code that keeps both.
 */

const run = (props: Record<string, unknown>) => {
  redactEvent({ properties: props });
  return props;
};

describe("redactEvent", () => {
  it("is wired into before_send, and the start-up file keeps no copy of its own", () => {
    const src = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(src).toContain("redactEvent(event);");
    expect(src).not.toMatch(/function redact\w*\(/);
  });

  it("covers every bag of an event: its own fields and the person properties it sets", () => {
    const lookup = "https://permtracker.app/perm-case-status?case=G-100-26125-868956";
    const clean = "https://permtracker.app/perm-case-status?case=redacted";
    const event = {
      properties: {
        $current_url: lookup,
        $set: { $current_url: lookup },
        // A signed-in person's first page, on a `$set` event.
        $set_once: { $initial_current_url: lookup },
      },
      $set: { $referrer: lookup },
      // The same first page, as posthog-js sends it with every event once someone is identified.
      $set_once: { $initial_current_url: lookup, $initial_referrer: "https://permtracker.app/uscis-case-status?receipt=IOE0000000000" },
    };
    redactEvent(event);
    expect(event.properties.$current_url).toBe(clean);
    expect(event.properties.$set.$current_url).toBe(clean);
    expect(event.properties.$set_once.$initial_current_url).toBe(clean);
    expect(event.$set.$referrer).toBe(clean);
    expect(event.$set_once.$initial_current_url).toBe(clean);
    expect(event.$set_once.$initial_referrer).toBe("https://permtracker.app/uscis-case-status?receipt=redacted");
  });

  it("reads every string at any depth: a page-speed reading carries its own copy of the address", () => {
    const lookup = "https://permtracker.app/perm-case-status?case=G-100-26125-868956";
    const entry = { toJSON: () => ({ entryType: "navigation", name: lookup }) };
    const properties = {
      $web_vitals_LCP_event: { value: 812, $current_url: lookup, entries: [entry] },
      a_field_added_later: ["IOE0000000000"],
      // Random letters and digits that look like a receipt number: the account's own id stays whole.
      distinct_id: "k17abc1234567890xyz",
    };
    redactEvent({ properties });
    expect(JSON.stringify(properties)).not.toMatch(/868956|IOE0/);
    expect(properties.$web_vitals_LCP_event).toMatchObject({ value: 812, entries: [{ entryType: "navigation" }] });
    expect(properties.distinct_id).toBe("k17abc1234567890xyz");
  });

  it("leaves an event with no bags, or none at all, alone", () => {
    expect(() => redactEvent(undefined)).not.toThrow();
    expect(() => redactEvent({})).not.toThrow();
    expect(() => redactEvent({ properties: { $set: "not a bag", $set_once: 3 } })).not.toThrow();
  });

  it("redacts a case number from a full URL", () => {
    expect(run({ $current_url: "https://permtracker.app/perm-case-status?case=G-100-26125-868956" }).$current_url).toBe(
      "https://permtracker.app/perm-case-status?case=redacted",
    );
  });

  it("redacts a USCIS receipt number, which the receipt box puts in the address", () => {
    expect(run({ $current_url: "https://permtracker.app/uscis-case-status?receipt=IOE0000000000" }).$current_url).toBe(
      "https://permtracker.app/uscis-case-status?receipt=redacted",
    );
    expect(run({ $referrer: "/uscis-case-status?form=I-140&receipt=WAC3590012345#result" }).$referrer).toBe(
      "/uscis-case-status?form=I-140&receipt=redacted#result",
    );
  });

  it("redacts a number carried to the road, a receipt's form joined to it by an underscore", () => {
    expect(run({ $current_url: "https://permtracker.app/signup?side=waiting&road=IOE0000000000_I-140" }).$current_url).toBe(
      "https://permtracker.app/signup?side=waiting&road=redacted",
    );
    expect(run({ $current_url: "/dashboard?road=G-100-26125-868956" }).$current_url).toBe("/dashboard?road=redacted");
    expect(redactIdentifiers("saved IOE0000000000_I-140 to the road")).toBe("saved [redacted]_I-140 to the road");
  });

  it("redacts a private parameter inside an encoded return address, and an identifier right after an escape", () => {
    expect(run({ $current_url: "/login?next=%2Fdashboard%3Froad%3DIOE0000000000_I-140" }).$current_url).toBe(
      "/login?next=%2Fdashboard%3Froad%3Dredacted",
    );
    expect(run({ $current_url: "/login?next=%2Fperm-case-status%3Fcase%3DG-100-26125-868956%26tab%3D1" }).$current_url).toBe(
      "/login?next=%2Fperm-case-status%3Fcase%3Dredacted%26tab%3D1",
    );
    expect(redactIdentifiers("/login?next=%2Fsearch%3Fq%3DIOE0000000000")).toBe("/login?next=%2Fsearch%3Fq%3D[redacted]");
    expect(redactIdentifiers("showcase=G-100-26125-868956")).toBe("showcase=[redacted]");
  });

  it("redacts the review-link token and keeps the rest of the address", () => {
    const p = run({
      $current_url: "https://permtracker.app/reviews?rating=5&t=abc123-_XYZ#write",
      $initial_current_url: "https://permtracker.app/reviews?t=abc123",
      $referrer: "https://permtracker.app/guides?topic=queue",
    });
    expect(p.$current_url).toBe("https://permtracker.app/reviews?rating=5&t=redacted#write");
    expect(p.$initial_current_url).toBe("https://permtracker.app/reviews?t=redacted");
    expect(p.$referrer).toBe("https://permtracker.app/guides?topic=queue");
  });

  it("redacts an identifier by its shape wherever it sits: a search, another parameter, the path", () => {
    // The site search takes a case number as readily as a name.
    expect(run({ $current_url: "/case-search?q=G-100-26125-868956&program=perm" }).$current_url).toBe(
      "/case-search?q=[redacted]&program=perm",
    );
    expect(run({ $current_url: "/case-search?q=ioe0000000000" }).$current_url).toBe("/case-search?q=[redacted]");
    expect(run({ $pathname: "/x/A-12345-67890/y" }).$pathname).toBe("/x/[redacted]/y");
    // An email address, plain or percent-encoded.
    expect(run({ url: "/prefs?who=someone@example.com" }).url).toBe("/prefs?who=[redacted]");
    expect(run({ url: "/prefs?who=someone%40example.com&x=1" }).url).toBe("/prefs?who=[redacted]&x=1");
  });

  it("redacts from a bare path, which new URL() would throw on", () => {
    expect(run({ $pathname: "/perm-case-status?case=G-100-26125-868956" }).$pathname).toBe(
      "/perm-case-status?case=redacted",
    );
  });

  it("keeps every other parameter and the fragment intact", () => {
    expect(run({ $current_url: "/x?a=1&case=G-100-26125-868956&b=2#frag" }).$current_url).toBe(
      "/x?a=1&case=redacted&b=2#frag",
    );
  });

  it("catches the referrer and the first-visit fields, which is how a number leaks from the next page", () => {
    const p = run({
      $referrer: "https://permtracker.app/perm-case-status?case=P-100-26125-868956",
      $initial_current_url: "https://permtracker.app/perm-case-status?case=G-100-26125-868956",
      $initial_referrer: "https://permtracker.app/uscis-case-status?receipt=IOE0000000000",
    });
    expect(p.$referrer).toBe("https://permtracker.app/perm-case-status?case=redacted");
    expect(p.$initial_current_url).toBe("https://permtracker.app/perm-case-status?case=redacted");
    expect(p.$initial_referrer).toBe("https://permtracker.app/uscis-case-status?receipt=redacted");
  });

  it("does not match a parameter that merely ends in a private name", () => {
    expect(run({ $current_url: "/x?showcase=yes&format=wide&nreceipt=2" }).$current_url).toBe(
      "/x?showcase=yes&format=wide&nreceipt=2",
    );
  });

  it("leaves ordinary addresses exactly as they were", () => {
    for (const url of [
      "/perm-queue",
      "/perm-queue/2026-01",
      "/perm-employers/acme-technology-inc?tab=wages",
      "https://permtracker.app/case-search?q=software+engineer&state=CA",
      "/uscis-processing-times/i-140",
      "/soc-codes/15-1252",
    ]) {
      expect(run({ $current_url: url }).$current_url).toBe(url);
    }
  });

  it("reads an address of any length in step with its length, and redacts all of it", () => {
    // A referrer can be any length, and someone else controls it. With an unbounded
    // email pattern this one took a minute; bounded, it's a few milliseconds.
    const long = `https://elsewhere.example/?case=G-100-26125-868956&x=${"a".repeat(200_000)}&receipt=IOE0000000000&who=${"b".repeat(200_000)}%40example.com`;
    const started = performance.now();
    const out = String(run({ $referrer: long }).$referrer);
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(out.startsWith("https://elsewhere.example/?case=redacted&x=aaa")).toBe(true);
    expect(out).toContain("&receipt=redacted&who=");
    expect(out).not.toContain("%40example.com");
  });

  it("redacts what a sign-in, reset or settings box is named for, and keeps a code a page is about", () => {
    for (const box of ["password", "newPassword", "confirmPassword", "currentPassword", "deleteNowPassword", "emailCode"]) {
      const address = `/login?next=%2Fcases&${box}=made%20up-Words1!&source=menu`;
      expect(run({ $current_url: address }).$current_url).toBe(`/login?next=%2Fcases&${box}=redacted&source=menu`);
      expect(scrubPrivate({ message: `GET ${address} failed` }).message).toBe(`GET /login?next=%2Fcases&${box}=redacted&source=menu failed`);
    }
    // A USCIS account code, which that page opens on.
    expect(run({ $current_url: "/uscis-account-reader?code=FTA1" }).$current_url).toBe("/uscis-account-reader?code=FTA1");
    expect(run({ $pathname: "/reset-password" }).$pathname).toBe("/reset-password");
  });

  it("rules out a long run of letters before an @ just as fast in a click's own text", () => {
    const started = performance.now();
    const out = redactIdentifiers(`${"a".repeat(200_000)} then someone@example.com`);
    expect(performance.now() - started).toBeLessThan(3_000);
    expect(out.endsWith(" then [redacted]")).toBe(true);
  });

  it("survives a missing bag and values that aren't strings", () => {
    expect(() => redactEvent({ properties: undefined })).not.toThrow();
    expect(run({ $current_url: 42 }).$current_url).toBe(42);
  });
});

/** The Privacy Policy's "What people search for": the words are never tied to an account. */
describe("a missed search", () => {
  it("goes only from a browser no account is tied to, and an unmarked one counts as tied", () => {
    const miss = (props: Record<string, unknown>) => isLinkedSearchMiss({ event: "search_miss", properties: { query: "green card for chefs", ...props } });
    expect(miss({ $is_identified: false })).toBe(false);
    expect(miss({ $is_identified: true })).toBe(true);
    expect(miss({})).toBe(true);
    expect(isLinkedSearchMiss({ event: "$pageview", properties: { $is_identified: true } })).toBe(false);
    expect(isLinkedSearchMiss(null)).toBe(false);
  });

  it("is dropped by before_send, before anything else is done with it", () => {
    const src = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(src).toContain("if (isLinkedSearchMiss(event)) return null;");
  });
});

/**
 * A recruitment record shared by link (/share/recruitment/<key>): the address is the key, and the page shows a
 * client's applicants, so nothing from that page goes to PostHog, and the key is taken out of any address that
 * carries it anywhere else (a link pasted into the site search, say).
 */
describe("a shared recruitment record", () => {
  const KEY = "Zk3_x-9QwErTyUiOpAsDfGhJkLzXcVbNm1234567890";
  const page = `https://permtracker.app/share/recruitment/${KEY}`;

  it("sends PostHog nothing from the shared page, whichever field names it", () => {
    expect(isPrivatePageEvent({ event: "$pageview", properties: { $current_url: page } })).toBe(true);
    expect(isPrivatePageEvent({ event: "$autocapture", properties: { $pathname: `/share/recruitment/${KEY}` } })).toBe(true);
    expect(isPrivatePageEvent({ event: "$exception", properties: { $current_url: "https://permtracker.app/share/recruitment/off" } })).toBe(true);
    expect(isPrivatePageEvent({ event: "$pageview", properties: { $current_url: "https://permtracker.app/perm-recruitment" } })).toBe(false);
    expect(isPrivatePageEvent({ event: "$pageview", properties: { $current_url: "https://permtracker.app/sharepoint" } })).toBe(false);
    expect(isPrivatePageEvent({ event: "$pageview" })).toBe(false);
    expect(isPrivatePageEvent(null)).toBe(false);
  });

  it("never starts PostHog on a shared page, whose flags request would carry the address", () => {
    expect(isPrivatePath("/share/recruitment/abc")).toBe(true);
    expect(isPrivatePath("/share")).toBe(true);
    expect(isPrivatePath("/sharepoint")).toBe(false);
    expect(isPrivatePath("/perm-recruitment")).toBe(false);
    const src = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(src).toMatch(/const onPrivatePage =[^;]*isPrivatePath\(window\.location\.pathname\)/);
    expect(src).toMatch(/if \(posthogKey && !onLocalHost && !onPrivatePage\) \{/);
  });

  it("is dropped in before_send too, before anything else reads the event", () => {
    const src = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(src).toMatch(/if \(isPrivatePageEvent\(event\)\) return null;/);
    expect(src.indexOf("isPrivatePageEvent(event)")).toBeLessThan(src.indexOf("redactEvent(event);"));
  });

  it("takes the key out of any address that carries it", () => {
    expect(run({ $referrer: page }).$referrer).toBe("https://permtracker.app/share/recruitment/redacted");
    expect(run({ $current_url: `https://permtracker.app/case-search?q=${encodeURIComponent(page)}` }).$current_url).not.toContain(KEY);
    expect(redactIdentifiers(`see /share/recruitment/${KEY} for it`)).toBe("see /share/recruitment/redacted for it");
  });
});

/**
 * A client's invitation to see a case someone keeps for them (convex/clientCaseLinks.ts): its key rides after the `#`
 * of /cases/shared/accept, and through sign-in in `next` or the `#`. It's taken out of every address PostHog, Sentry
 * or the browser's error reports would carry, and PostHog never starts on a page load whose address holds one.
 */
describe("a client's invitation key", () => {
  // A real key's shape, from the function that makes them.
  const KEY = newClientLinkKey((n) => new Uint8Array(n).map((_, i) => (i * 37 + 11) % 248));
  const page = clientAcceptUrl(KEY);
  const viaSignIn = `https://permtracker.app/signup?next=${encodeURIComponent(`/cases/shared/accept#${KEY}`)}`;

  it("is taken out of the page address, the sign-in page's next and its section", () => {
    expect(run({ $current_url: page }).$current_url).toBe("https://permtracker.app/cases/shared/accept#pcl_redacted");
    expect(run({ $current_url: viaSignIn }).$current_url).not.toContain(KEY);
    expect(run({ $current_url: `https://permtracker.app/login#${KEY}` }).$current_url).toBe("https://permtracker.app/login#pcl_redacted");
    expect(redactShareKey(`Failed at ${page}`)).toBe("Failed at https://permtracker.app/cases/shared/accept#pcl_redacted");
  });

  it("is taken out the same way when it opens a firm's team", () => {
    const team = teamAcceptUrl(newTeamKey((n) => new Uint8Array(n).fill(7)));
    expect(run({ $current_url: team }).$current_url).toBe("https://permtracker.app/cases/team/accept#ptm_redacted");
    expect(carriesInviteKey(team)).toBe(true);
  });

  it("is taken out of everything Sentry sends", () => {
    const event = scrubPrivate({ request: { url: page }, breadcrumbs: [{ message: `navigate ${viaSignIn}` }] });
    expect(JSON.stringify(event)).not.toContain(KEY);
  });

  it("keeps PostHog from starting on a page load whose address carries one", () => {
    expect(carriesInviteKey(page)).toBe(true);
    expect(carriesInviteKey(viaSignIn)).toBe(true);
    expect(carriesInviteKey("https://permtracker.app/cases/shared/accept")).toBe(false);
    expect(carriesInviteKey("https://permtracker.app/guides#pcl_short")).toBe(false);
    const src = readFileSync(join(process.cwd(), "src/instrumentation-client.ts"), "utf8");
    expect(src).toMatch(/const onPrivatePage =[^;]*carriesInviteKey\(window\.location\.href\)/);
  });
});
