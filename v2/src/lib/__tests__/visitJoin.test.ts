/**
 * The real PostHog library, started by src/instrumentation-client.ts as the live site starts it: a browser allowed to
 * keep a cookie gets one before its one page view, and signing in carries the first page and the site it came from to
 * the account. The library starts once per test file, so this holds one visit.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The shared setup mocks posthog-js; this file is about the library itself.
vi.unmock("posthog-js");

type Sent = { event: string; properties: Record<string, unknown>; $set_once?: Record<string, unknown> };

const CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36";

async function visit(country: string) {
  vi.resetModules();
  window.localStorage.clear();
  document.cookie.split(";").forEach((c) => (document.cookie = `${c.split("=")[0]!.trim()}=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/`));
  (window as unknown as { happyDOM: { setURL(u: string): void } }).happyDOM.setURL(
    "https://permtracker.app/perm-case-status?case=G-100-26001-000001&utm_source=newsletter",
  );
  Object.defineProperty(document, "referrer", { configurable: true, get: () => "https://www.google.com/" });
  Object.defineProperty(navigator, "userAgent", { configurable: true, get: () => CHROME });
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(String(url).includes("trace") ? `loc=${country}\n` : "{}")));
  Object.defineProperty(navigator, "sendBeacon", { configurable: true, value: () => true });

  vi.stubGlobal(
    "XMLHttpRequest",
    class {
      open() {}
      setRequestHeader() {}
      send() {}
    },
  );

  const sent: Sent[] = [];
  const posthog = (await import("posthog-js")).default;
  posthog.on("eventCaptured", (event: unknown) => sent.push(event as Sent));
  // The library drops events from anything it takes for a robot, this test browser included.
  const init = posthog.init.bind(posthog);
  posthog.init = ((key: string, config: object) => init(key, { ...config, opt_out_useragent_filter: true })) as typeof posthog.init;
  await import("@/instrumentation-client");
  const { analytics } = await import("@/lib/analytics");
  await vi.waitFor(() => expect(sent.length).toBeGreaterThan(0), { timeout: 3000 });
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { sent, posthog, analytics };
}

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "phc_test_only");
  vi.stubEnv("NEXT_PUBLIC_VISIT_LINKS", "1");
  // Every page load sends its page view here, not one in three.
  vi.spyOn(Math, "random").mockReturnValue(0);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("a browser allowed to keep a cookie", () => {
  it("sends one page view and no opt-in event, then carries where it came from to the sign-in", async () => {
    const { sent, posthog, analytics } = await visit("US");
    expect(posthog.has_opted_in_capturing()).toBe(true);
    expect(sent.map((e) => e.event)).toEqual(["$pageview"]);
    expect(sent[0]!.properties.distinct_id).not.toBe("$posthog_cookieless");

    analytics.identify("profile-1");
    const identify = sent.find((e) => e.event === "$identify")!;
    expect(identify.$set_once).toMatchObject({
      $initial_referring_domain: "www.google.com",
      $initial_pathname: "/perm-case-status",
      $initial_utm_source: "newsletter",
    });
    expect(JSON.stringify(sent)).not.toContain("G-100-26001-000001");
  });
});
