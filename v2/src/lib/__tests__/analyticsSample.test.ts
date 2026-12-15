import { describe, expect, it } from "vitest";

import {
  CLICKS_ONE_IN,
  SEEN_ONE_IN,
  VITALS_ONE_IN,
  droppedForAllowance,
  keepsVitals,
  tagSampleRate,
} from "../analyticsSample";

/** Evenly spaced draws in [0, 1): a count that divides by every rate, so a share is exact. */
const DRAWS = Array.from({ length: 1600 }, (_, i) => i / 1600);

// The standing rates, read after the Dec 21 2026 reset (the pause before it has its own test below).
const kept = (event: { event: string; properties?: Record<string, unknown> }) =>
  DRAWS.filter((d) => !droppedForAllowance({ ...event, properties: { ...(event.properties ?? {}) } }, d, Date.UTC(2026, 11, 22))).length;

describe("what PostHog's free allowance carries", () => {
  // The owner's rates: one page load in four from Nov 5 2026, one in five from Dec 9 2026.
  it("sends web vitals and clicks from one page load in five", () => {
    expect(VITALS_ONE_IN).toBe(5);
    expect(CLICKS_ONE_IN).toBe(5);
    expect(kept({ event: "$web_vitals", properties: {} })).toBe(DRAWS.length / 5);
    expect(kept({ event: "$autocapture", properties: { $event_type: "click" } })).toBe(DRAWS.length / 5);
  });

  it("keeps about one signed-in session in five for web vitals, the same answer every time for a session", () => {
    const ids = Array.from({ length: 4000 }, (_, i) => `0192f3a4-${i.toString(16).padStart(4, "0")}-7c3e-9b1a-${(i * 7919).toString(16).padStart(12, "0")}`);
    const share = ids.filter((id) => keepsVitals(id)).length / ids.length;
    expect(share).toBeGreaterThan(1 / VITALS_ONE_IN - 0.04);
    expect(share).toBeLessThan(1 / VITALS_ONE_IN + 0.04);
    for (const id of ids.slice(0, 50)) expect(keepsVitals(id)).toBe(keepsVitals(id));
  });

  it("drops page leaves and leaves page views, the funnel's later steps and errors whole", () => {
    expect(droppedForAllowance({ event: "$pageleave" })).toBe(true);
    for (const event of ["$pageview", "alert_form_started", "alert_signup", "case_lookup_submitted", "case_finder_answered", "$exception", "$rageclick"]) {
      expect(kept({ event })).toBe(DRAWS.length);
    }
  });

  // Nov 5 2026: in cookie-free mode no event carries a session id when before_send runs (PostHog adds it on its
  // server), and keeping every such event kept them all.
  it("samples vitals with no session id by the page load's draw", () => {
    expect(droppedForAllowance({ event: "$web_vitals", properties: {} }, 0.1, Date.UTC(2026, 11, 22))).toBe(false);
    expect(droppedForAllowance({ event: "$web_vitals", properties: {} }, 0.6, Date.UTC(2026, 11, 22))).toBe(true);
    expect(droppedForAllowance({ event: "$web_vitals", properties: { $session_id: "" } }, 0.9, Date.UTC(2026, 11, 22))).toBe(true);
  });

  it("a session id, where there is one, decides it whatever the draw", () => {
    const id = "0192f3a4-0001-7c3e-9b1a-000000001eef";
    expect(keepsVitals(id, 0)).toBe(keepsVitals(id, 0.99));
  });

  it("keeps all of a page load's clicks together, by the same draw as its vitals", () => {
    const click = (draw: number) => droppedForAllowance({ event: "$autocapture", properties: { $event_type: "click" } }, draw);
    expect(click(0.1)).toBe(false);
    expect(click(0.6)).toBe(true);
    expect(droppedForAllowance({ event: "$autocapture", properties: {} }, 0.1)).toBe(false);
  });

  it("drops automatic field-change and form-submit events: the site's own events count lookups and sign-ups", () => {
    expect(droppedForAllowance({ event: "$autocapture", properties: { $event_type: "change" } }, 0.01)).toBe(true);
    expect(droppedForAllowance({ event: "$autocapture", properties: { $event_type: "submit" } }, 0.01)).toBe(true);
  });

  // Dec 1 2026: an alert form coming into view and an estimate being shown were 19% of all events, one for most
  // page views of the case page. A fifth of page loads still counts them by the thousand each week.
  it("sends the two 'came into view' events from one page load in five", () => {
    expect(SEEN_ONE_IN).toBe(5);
    for (const event of ["alert_form_viewed", "estimate_shown"]) {
      expect(kept({ event, properties: { kind: "case" } })).toBe(DRAWS.length / 5);
      expect(droppedForAllowance({ event, properties: {} }, 0.19)).toBe(false);
      expect(droppedForAllowance({ event, properties: {} }, 0.21)).toBe(true);
    }
  });

  it("nests the draws: a page load that sends its vitals sends its clicks, and one that sends clicks sends what came into view", () => {
    for (const d of DRAWS) {
      const vitals = !droppedForAllowance({ event: "$web_vitals", properties: {} }, d);
      const clicks = !droppedForAllowance({ event: "$autocapture", properties: { $event_type: "click" } }, d);
      const seen = !droppedForAllowance({ event: "alert_form_viewed", properties: {} }, d);
      if (vitals) expect(clicks).toBe(true);
      if (clicks) expect(seen).toBe(true);
    }
  });
});

describe("a sampled event says how far it was sampled", () => {
  const tagged = (event: string, properties: Record<string, unknown> = {}) => {
    const e = { event, properties: { ...properties } };
    tagSampleRate(e, Date.UTC(2026, 11, 22));
    return e.properties.sampled_one_in;
  };

  it("carries sampled_one_in, so a count multiplies back to the whole", () => {
    expect(tagged("$web_vitals")).toBe(5);
    expect(tagged("$autocapture", { $event_type: "click" })).toBe(5);
    expect(tagged("alert_form_viewed", { kind: "case" })).toBe(5);
    expect(tagged("estimate_shown")).toBe(5);
  });

  it("leaves every event that's sent whole without the property", () => {
    for (const event of ["$pageview", "alert_form_started", "alert_signup", "case_lookup_submitted", "$exception", "$rageclick", "$identify"]) {
      expect(tagged(event)).toBeUndefined();
    }
  });

  it("keeps the event's other properties, and gives a sampled event with none a place to say it", () => {
    const e: { event: string; properties?: Record<string, unknown> } = { event: "estimate_shown", properties: { model: "queue", dated: true } };
    tagSampleRate(e);
    expect(e.properties).toEqual({ model: "queue", dated: true, sampled_one_in: 5 });
    const bare: { event: string; properties?: Record<string, unknown> } = { event: "alert_form_viewed" };
    tagSampleRate(bare);
    expect(bare.properties).toEqual({ sampled_one_in: 5 });
  });
});

describe("until PostHog's period resets on Dec 21 2026", () => {
  const before = Date.UTC(2026, 11, 15, 12);
  const after = Date.UTC(2026, 11, 21, 14);

  it("sends page views from one load in ten, tagged, and no web vitals; both whole again after the reset", () => {
    expect(droppedForAllowance({ event: "$pageview" }, 0.05, before)).toBe(false);
    expect(droppedForAllowance({ event: "$pageview" }, 0.2, before)).toBe(true);
    // PostHog's period runs to 12:39 UTC on Dec 21, so the small hours of that day still count against it.
    expect(droppedForAllowance({ event: "$pageview" }, 0.2, Date.UTC(2026, 11, 21, 10))).toBe(true);
    expect(droppedForAllowance({ event: "$pageview" }, 0.5, after)).toBe(false);
    expect(droppedForAllowance({ event: "$web_vitals", properties: {} }, 0.01, before)).toBe(true);
    expect(droppedForAllowance({ event: "$web_vitals", properties: {} }, 0.01, after)).toBe(false);
    const view: { event: string; properties?: Record<string, unknown> } = { event: "$pageview" };
    tagSampleRate(view, before);
    expect(view.properties?.sampled_one_in).toBe(10);
    const later: { event: string; properties?: Record<string, unknown> } = { event: "$pageview" };
    tagSampleRate(later, after);
    expect(later.properties).toBeUndefined();
  });
});
