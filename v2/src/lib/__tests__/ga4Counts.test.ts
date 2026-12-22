import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ga = vi.hoisted(() => ({ GA4_COUNTS_OPEN: true, GA4_ID: "G-TEST" }));
const off = vi.hoisted(() => ({ value: false }));
vi.mock("@/lib/ga4", () => ga);
vi.mock("@/lib/analytics", () => ({ analytics: { capture: vi.fn() }, analyticsOffHere: () => off.value }));

const { countInGoogle, countNewAccount, dropWaitingCounts, sendWaitingCounts } = await import("@/lib/ga4Counts");
const { trackAlertSignup } = await import("@/lib/alertSignupEvent");

type W = { gtag?: unknown };
const gtag = vi.fn();
const start = () => { (window as W).gtag = gtag; };
/** All Google may be told: the site itself, whatever page the visitor is on. */
const BARE = { page_location: `${window.location.origin}/`, page_referrer: `${window.location.origin}/`, page_title: "PERM Tracker" };

beforeEach(() => {
  ga.GA4_COUNTS_OPEN = true;
  ga.GA4_ID = "G-TEST";
  off.value = false;
  gtag.mockClear();
  dropWaitingCounts();
});
afterEach(() => {
  delete (window as W).gtag;
  window.history.replaceState(null, "", "/");
  document.title = "";
});

describe("the two counts Google Analytics gets", () => {
  it("says an alert was asked for, and nothing about which, whose or on what page", () => {
    start();
    window.history.replaceState(null, "", "/perm-case-status?case=made-up-case");
    document.title = "A made-up case";
    trackAlertSignup("case", "accepted", { program: "perm", status: 200 });
    expect(gtag.mock.calls).toEqual([["event", "alert_sign_up", BARE]]);
  });

  it("counts no alert that was refused or failed", () => {
    start();
    trackAlertSignup("case", "refused");
    trackAlertSignup("case", "error");
    expect(gtag).not.toHaveBeenCalled();
  });

  it("counts an account at its first sign-in only", () => {
    start();
    countNewAccount({ newAccount: false });
    countNewAccount(null);
    countNewAccount(undefined);
    expect(gtag).not.toHaveBeenCalled();
    countNewAccount({ newAccount: true });
    expect(gtag.mock.calls).toEqual([["event", "sign_up", BARE]]);
  });

  it("waits for Google Analytics to start, then goes once", () => {
    countInGoogle("sign_up");
    start();
    sendWaitingCounts();
    sendWaitingCounts();
    expect(gtag).toHaveBeenCalledTimes(1);
  });

  it("is dropped by a no, by analytics switched off while it waited, and by analytics off", () => {
    countInGoogle("sign_up");
    dropWaitingCounts();
    start();
    sendWaitingCounts();
    delete (window as W).gtag;
    countInGoogle("sign_up");
    off.value = true;
    start();
    sendWaitingCounts();
    countInGoogle("alert_sign_up");
    expect(gtag).not.toHaveBeenCalled();
  });

  it("sends and keeps nothing while its switch is off, or with no Google Analytics on the site", () => {
    ga.GA4_COUNTS_OPEN = false;
    countInGoogle("sign_up");
    ga.GA4_COUNTS_OPEN = true;
    ga.GA4_ID = "";
    countInGoogle("sign_up");
    ga.GA4_ID = "G-TEST";
    start();
    sendWaitingCounts();
    expect(gtag).not.toHaveBeenCalled();
  });
});
