/**
 * Which events PostHog's free million can carry (Nov 4 2026). The period from Oct 22 12:39:55 UTC was on course for
 * about 1.15 million events (513,600 in its first 13.4 days), past the free million, and the owner chose to send
 * fewer rather than pay. Page-leave events stop at the SDK (`capture_pageleave: false`, about 4,000 a day), and web
 * vitals come from one page load in four (about 4,500 a day saved): a quarter still gives PostHog's speed medians,
 * and nothing in this codebase reads either event. Bounce rate and time on page in PostHog's own web dashboard lean
 * on page-leave events, so they read lower from Nov 5 2026.
 *
 * WHY A PAGE LOAD AND NOT THE SESSION (Nov 5 2026). The first version kept a session's vitals by hashing its
 * `$session_id`, and kept every event that had none. In this site's cookie-free mode PostHog gives an event its
 * session on its own server, after `before_send` has run, so no event had one there and every one was kept: on Nov 5
 * vitals ran at 1.1 for each page view, more than before. A signed-in browser does carry a session id and still
 * hashes it; everyone else is drawn once per page load.
 *
 * CLICKS TOO (Nov 5 2026). With page leaves off and vitals sampled the period still ran past the free million, so
 * PostHog would have stopped recording before the month ended.
 * Clicks now come from the same one page load in four as its vitals, and the automatic field-change and form-submit
 * events stop: the site's own events (case_lookup_submitted, alert_signup and the rest) already count what those
 * did. Rage clicks, page views and every event of the site's own stay whole.
 *
 * FEWER AGAIN (Dec 1 2026). Traffic grew into it, and the period was on course to pass the free million again. The
 * two events that only say something came into view, `alert_form_viewed` and
 * `estimate_shown`, now come from one page load in four, like the vitals and clicks: the case page sent one of each for
 * half or more of its views, and a quarter still counts them by the thousand a week. Starting an alert form, signing
 * up, lookups, page views, rage clicks and errors stay whole. The draws nest, so a page load that sends its vitals
 * sends its clicks and what came into view too. Every sampled event carries `sampled_one_in`, so a count multiplies
 * back: sum(coalesce(toInt(properties.sampled_one_in), 1)) reads the whole across the change. The vitals and clicks
 * rates are the next lever if heavy days hold.
 *
 * ONE IN FIVE (Dec 9 2026, for good). The week's lookups grew 45% and the period was on course for about 1.1 million
 * by its Dec 21 reset. Vitals, clicks and the two "came into view" events now come from one page load in five, still
 * the same draw for all three, so they nest as before; `sampled_one_in` carries 5 from here on.
 */

/** The share of page loads (or signed-in sessions) whose web vitals are sent: one in this many. */
export const VITALS_ONE_IN = 5;

/** The share of page loads whose automatic click events are sent: one in this many. */
export const CLICKS_ONE_IN = 5;

/** The share of page loads that send the site's own "came into view" events: one in this many. */
export const SEEN_ONE_IN = 5;

/**
 * The share of page loads whose page view is sent: one in this many, for good (Dec 22 2026). The first full day of the
 * new period sent 27,558 page views, on course to pass the free million about Jan 13. The same draw as the clicks, so
 * a load that sends its clicks sends its page view too.
 */
export const PAGEVIEWS_ONE_IN = 3;

/** The site's own events that only say something came into view; the funnel's later steps are sent whole. */
const SEEN_EVENTS = new Set(["alert_form_viewed", "estimate_shown"]);

/** Automatic events of these kinds are never sent: the site's own events count the same moments. */
const DROPPED_AUTOCAPTURE = new Set(["change", "submit"]);

/** FNV-1a over the session id: the same session is always in or always out, so its figures stay whole. */
function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** This page load's draw, made once: every vitals event of one load is in or out together. */
const LOAD_DRAW = Math.random();

/**
 * Whether a web-vitals event is kept: by its session when it has one, otherwise by the page load's draw (`draw`, in
 * [0, 1), taken as a parameter so tests can pin it).
 */
export function keepsVitals(sessionId: unknown, draw: number = LOAD_DRAW): boolean {
  if (typeof sessionId === "string" && sessionId.length > 0) return hash(sessionId) % VITALS_ONE_IN === 0;
  return draw < 1 / VITALS_ONE_IN;
}

type SampledEvent = { event?: string; properties?: Record<string, unknown> };

/** One in how many events of this kind is sent; 1 for a kind that's sent whole. */
function sampledOneIn(event: SampledEvent): number {
  if (event.event === "$pageview") return PAGEVIEWS_ONE_IN;
  if (event.event === "$web_vitals") return VITALS_ONE_IN;
  if (event.event === "$autocapture") return CLICKS_ONE_IN;
  return SEEN_EVENTS.has(String(event.event)) ? SEEN_ONE_IN : 1;
}

/** The screen a browser with no window reports. No visitor's screen has it: Dec 2026, 16,000 events in a month and no sign-in. */
const WINDOWLESS_SCREEN = { width: 800, height: 600 } as const;

/** Whether an event comes from an automated browser, which would be counted as a visitor. */
export function fromAutomatedBrowser(event: SampledEvent): boolean {
  const { $screen_width: width, $screen_height: height } = event.properties ?? {};
  return width === WINDOWLESS_SCREEN.width && height === WINDOWLESS_SCREEN.height;
}

/** Whether before_send drops this event to stay inside the free allowance. */
export function droppedForAllowance(event: SampledEvent, draw: number = LOAD_DRAW): boolean {
  if (event.event === "$pageleave") return true;
  if (event.event === "$web_vitals") return !keepsVitals(event.properties?.$session_id, draw);
  if (event.event === "$autocapture" && DROPPED_AUTOCAPTURE.has(String(event.properties?.$event_type ?? ""))) return true;
  return draw >= 1 / sampledOneIn(event);
}

/** Marks a kept event of a sampled kind with `sampled_one_in`, so a count of them can be multiplied back. */
export function tagSampleRate(event: SampledEvent): void {
  const oneIn = sampledOneIn(event);
  if (oneIn === 1) return;
  event.properties ??= {};
  event.properties.sampled_one_in = oneIn;
}
