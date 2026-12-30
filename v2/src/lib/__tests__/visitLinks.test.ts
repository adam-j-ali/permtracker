/**
 * Who may keep a cookie, what a browser notes about its first visit, and what never goes into that note (the Privacy
 * Policy, section 7).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const ph = vi.hoisted(() => ({
  optedIn: false,
  opt_in_capturing: vi.fn(),
  opt_out_capturing: vi.fn(),
  has_opted_in_capturing: vi.fn(),
}));
vi.mock("posthog-js", () => ({ default: ph }));

import { analytics, dropKeptVisitNow, keepVisitNow } from "../analytics";
import { detachSearchMiss } from "../analyticsRedact";
import { FOUND_US_KEY, noteVisit, visitRecord } from "../foundUs";
import { GA4_CONSENT_KEY } from "../ga4";
import { COOKIES_CONSENT_KEY, cookieAnswer, visitConsent } from "../visitConsent";

function setGpc(on: boolean) {
  Object.defineProperty(navigator, "globalPrivacyControl", { value: on, configurable: true });
}

const LANDING = { path: "/perm-case-status", search: "?case=G-100-26001-000001&utm_source=newsletter", referrer: "https://www.google.com/search?q=perm+tracker" };

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  setGpc(false);
  ph.optedIn = false;
  ph.has_opted_in_capturing.mockImplementation(() => ph.optedIn);
});

describe("may this browser keep analytics storage", () => {
  it("asks first where the law does, and for an unknown country", () => {
    expect(visitConsent("DE", true)).toBe("ask");
    expect(visitConsent(null, true)).toBe("ask");
    expect(visitConsent("US", true)).toBe("yes");
  });

  it("holds a yes and a no", () => {
    window.localStorage.setItem(COOKIES_CONSENT_KEY, "yes");
    expect(visitConsent("DE", true)).toBe("yes");
    window.localStorage.setItem(COOKIES_CONSENT_KEY, "no");
    expect(visitConsent("US", true)).toBe("no");
  });

  it("keeps an earlier no to Google Analytics, but not its yes, once the question covers PostHog", () => {
    window.localStorage.setItem(GA4_CONSENT_KEY, "yes");
    expect(cookieAnswer(true)).toBeNull();
    expect(cookieAnswer(false)).toBe("yes");
    window.localStorage.setItem(GA4_CONSENT_KEY, "no");
    expect(cookieAnswer(true)).toBe("no");
  });

  it("is no for Global Privacy Control, the footer switch and the account's switch, whatever was said", () => {
    window.localStorage.setItem(COOKIES_CONSENT_KEY, "yes");
    setGpc(true);
    expect(visitConsent("US", true)).toBe("no");
    setGpc(false);
    analytics.visitorOptOut();
    expect(visitConsent("US", true)).toBe("no");
    analytics.visitorOptIn();
    analytics.optOut();
    expect(visitConsent("US", true)).toBe("no");
  });
});

describe("keeping and dropping the cookie", () => {
  it("opts in without an event of its own, once", () => {
    keepVisitNow();
    expect(ph.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
    ph.optedIn = true;
    keepVisitNow();
    expect(ph.opt_in_capturing).toHaveBeenCalledTimes(1);
  });

  it("takes back a cookie from a browser that's now off, and forgets the note", () => {
    noteVisit("2026-12-12", LANDING);
    ph.optedIn = true;
    dropKeptVisitNow();
    expect(ph.opt_out_capturing).toHaveBeenCalled();
    expect(window.localStorage.getItem(FOUND_US_KEY)).toBeNull();
  });

  it("forgets the note at sign-out", () => {
    noteVisit("2026-12-12", LANDING);
    analytics.reset();
    expect(window.localStorage.getItem(FOUND_US_KEY)).toBeNull();
  });

  it("forgets the note when analytics is switched off", () => {
    noteVisit("2026-12-12", LANDING);
    analytics.visitorOptOut();
    expect(visitRecord()).toBeNull();
  });
});

describe("the browser's note of its first visit", () => {
  it("keeps the site's name, the path alone and the campaign, never the search or the number", () => {
    noteVisit("2026-12-12", LANDING);
    expect(visitRecord()).toEqual({
      site: "www.google.com",
      page: "/perm-case-status",
      campaign: "newsletter",
      firstDay: "2026-12-12",
      visitDays: 1,
    });
    expect(window.localStorage.getItem(FOUND_US_KEY)).not.toMatch(/G-100|perm\+tracker/);
  });

  it("keeps the first visit and counts each later day once", () => {
    noteVisit("2026-12-12", LANDING);
    noteVisit("2026-12-12", LANDING);
    noteVisit("2026-12-14", { path: "/signup", search: "", referrer: "" });
    noteVisit("2026-12-14", { path: "/signup", search: "", referrer: "" });
    expect(visitRecord()).toMatchObject({ page: "/perm-case-status", firstDay: "2026-12-12", visitDays: 2 });
  });
});

describe("a missed search from a browser that keeps a cookie", () => {
  it("leaves with no id that a later sign-in could join", () => {
    const event = { event: "search_miss", properties: { distinct_id: "abc", $device_id: "abc", $session_id: "s", query: "acme" } };
    detachSearchMiss(event, () => "one-off");
    expect(event.properties).toEqual({ distinct_id: "one-off", $process_person_profile: false, query: "acme" });
  });

  it("lets through nothing that names a browser, a visit or a person, whatever the SDK adds", () => {
    const event: Parameters<typeof detachSearchMiss>[0] = {
      event: "search_miss",
      properties: {
        token: "phc",
        kind: "words",
        query: "acme",
        $lib: "web",
        $host: "permtracker.app",
        $insert_id: "i",
        $time: 1,
        distinct_id: "abc",
        $device_id: "abc",
        $user_id: "abc",
        $anon_distinct_id: "abc",
        $session_id: "s",
        $window_id: "w",
        $pageview_id: "p",
        $prev_pageview_id: "q",
        $current_url: "https://permtracker.app/x",
        $session_entry_url: "https://permtracker.app/y",
        $initial_referrer: "https://www.google.com/",
        $set: { a: 1 },
        $set_once: { b: 2 },
        $something_new: "abc",
      },
      $set: { a: 1 },
      $set_once: { b: 2 },
    };
    detachSearchMiss(event, () => "one-off");
    expect(event).toEqual({
      event: "search_miss",
      properties: {
        token: "phc",
        kind: "words",
        query: "acme",
        $lib: "web",
        $host: "permtracker.app",
        $insert_id: "i",
        $time: 1,
        distinct_id: "one-off",
        $process_person_profile: false,
      },
    });
  });

  it("is left alone when the browser is cookie-free", () => {
    const event = { event: "search_miss", properties: { distinct_id: "$posthog_cookieless", query: "acme" } };
    detachSearchMiss(event, () => "one-off");
    expect(event.properties.distinct_id).toBe("$posthog_cookieless");
  });
});
