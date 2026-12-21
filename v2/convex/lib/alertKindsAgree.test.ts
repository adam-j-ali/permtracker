/**
 * The lists of alert kinds stay one list: every kind of alert email (alertKinds.ts, what deliverAlert sends) is a
 * kind a person sees and stops (mailKinds.ts, what Settings, the dashboard and the emailed preferences page list),
 * and the stop's own argument (emailPrefs.turnOffMine) takes exactly those kinds. A kind added to one and not the
 * others is an email nobody can see or stop.
 */
import { describe, expect, it } from "vitest";
import type { FunctionArgs } from "convex/server";

import type { api } from "../_generated/api";
import { ALERT_KINDS, type AlertKind } from "./alertKinds";
import { MAIL_KINDS, PREFS_KINDS, SUBSCRIBER_KINDS, subscriptionRows, type PrefsKind } from "./mailKinds";

type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/** "alerts" is the daily bundle's one click that stops every alert kind at once. */
type StopKind = Exclude<FunctionArgs<typeof api.emailPrefs.turnOffMine>["kind"], "alerts">;
const stopTakesEveryListedKind: Same<StopKind, PrefsKind> = true;
void stopTakesEveryListedKind;

/** "match" rides on a case alert (a PERM that may follow a watched wage request) and stops with it. */
type ListedAlert = Exclude<AlertKind, "match">;
const everyAlertIsListed: Same<ListedAlert extends PrefsKind ? true : false, true> = true;
void everyAlertIsListed;

describe("the alert kinds agree", () => {
  it("lists every kind of alert email where a person can see and stop it", () => {
    const listed = new Set<string>(SUBSCRIBER_KINDS);
    expect(ALERT_KINDS.filter((k) => k !== "match" && !listed.has(k))).toEqual([]);
  });

  it("counts every listed kind but the two newsletters as an alert that deliverAlert sends", () => {
    const alerts = new Set<string>(ALERT_KINDS);
    expect(SUBSCRIBER_KINDS.filter((k) => k !== "news" && k !== "newsletter" && !alerts.has(k))).toEqual([]);
  });

  it("names and words every kind the preferences list", () => {
    for (const k of PREFS_KINDS) {
      expect(MAIL_KINDS[k].name.length).toBeGreaterThan(0);
      expect(MAIL_KINDS[k].one.length).toBeGreaterThan(0);
    }
  });

  it("keeps the receipt alerts and the block follows side by side, in the kinds and in every list of rows", () => {
    const at = (k: string) => SUBSCRIBER_KINDS.indexOf(k as (typeof SUBSCRIBER_KINDS)[number]);
    expect(at("block") - at("uscis")).toBe(1);
    const rows = subscriptionRows({
      email: "a@example.com",
      queueAlerts: [{ id: "q", filingMonth: "2025-01", queue: "perm", active: true, notified: false }],
      caseAlerts: [{ id: "c", caseNumber: "G-100-25001-123456", active: true }],
      uscisAlerts: [{ id: "u", receipt: "IOE0000000001", active: true, status: null, checkedAt: null, notFound: false }],
      bulletinAlerts: [{ id: "b", category: "EB2", country: "india", active: true }],
      employerAlerts: [{ id: "e", employerName: "Acme", active: true }],
      blockAlerts: [{ id: "k", block: "IOE00000", active: true }],
      monthAlerts: [{ id: "m", form: "I-765", month: "2026-10", active: true }],
      postedAlerts: [{ id: "p", what: "the I-485", active: true }],
      news: false,
      newsletter: false,
      weeklyDigest: null,
    }).alerts.map((r) => r.kind);
    expect(rows).toEqual(["case", "uscis", "block", "month", "posted", "queue", "bulletin", "employer"]);
  });
});
