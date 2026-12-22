/**
 * Where each tracker on /compare can be used: its page in Apple's store and in Google's, or neither. "Is it on
 * Android?" is what people type about an app they saw on someone else's phone, so it gets a checked answer.
 *
 * Read from each store's own pages on `STORES_READ`. An app with no Google link was searched for by name on Google
 * Play that day and none by its maker came up. A tracker left out of this list is a website: no store app was linked
 * from its pages the day it was read (its `app` mark in rivals.ts says what was checked).
 */
import { longDate } from "@convex/lib/months";

import type { Tracker } from "./trackers";

export const STORES_READ = "2026-12-22";

interface Stores {
  ios: string | null;
  android: string | null;
  /** Its own privacy policy names an Android app that Google Play didn't show. Both halves get said. */
  androidNamed?: boolean;
}

const APPLE = "https://apps.apple.com/us/app";
const GOOGLE = "https://play.google.com/store/apps/details?id=";

const STORES: Readonly<Record<string, Stores>> = {
  lawfully: { ios: `${APPLE}/id1435063223`, android: `${GOOGLE}com.lawfully.lawfully_ai_tracker` },
  immivision: { ios: `${APPLE}/case-tracker-for-uscis-nvc/id921827126`, android: `${GOOGLE}com.saldous.casetracker` },
  inmigreat: { ios: `${APPLE}/inmigreat-case-tracker/id6450058436`, android: `${GOOGLE}com.changayaf.inmigreat` },
  migraconnect: { ios: `${APPLE}/migraconnect-case-tracker/id6596770726`, android: `${GOOGLE}com.tecso.MigraConnect` },
  trackmyvisa: { ios: `${APPLE}/track-my-visa/id6802897282`, android: `${GOOGLE}com.trackmyvisa.app` },
  casesignal: { ios: `${APPLE}/casesignal-case-tracker/id6788494044`, android: null },
  summi: { ios: `${APPLE}/summi-uscis-case-tracker/id6474602940`, android: null },
  immigratus: { ios: `${APPLE}/immigratus-uscis-case-tracker/id6463831522`, android: `${GOOGLE}com.inmigracionapps.tracker` },
  "1point3acres": { ios: `${APPLE}/case-tracker-for-uscis/id6452083950`, android: `${GOOGLE}com.onepointthreeacres.CaseTracker` },
  "uscis-status-tracker": { ios: `${APPLE}/case-tracker-for-uscis-status/id1585545181`, android: null },
  "uscis-cases-tracker": { ios: `${APPLE}/case-tracker-for-uscis-cases/id6461161165`, android: null },
  migrausa: { ios: `${APPLE}/migrausa-uscis-case-tracker/id6747954923`, android: null, androidNamed: true },
  micaso: { ios: `${APPLE}/micaso-uscis-case-tracker/id6783467927`, android: `${GOOGLE}com.petitionpro.micaso` },
};

export type PhoneKind = "both" | "iphoneOnly" | "androidNamed" | "browser";

export const storesOf = (slug: string): Stores | null => STORES[slug] ?? null;

export function phoneKind(slug: string): PhoneKind {
  const s = STORES[slug];
  return !s ? "browser" : s.android ? "both" : s.androidNamed ? "androidNamed" : "iphoneOnly";
}

const read = longDate(STORES_READ) ?? STORES_READ;

/** "Is it on Android?", answered in a sentence that stands on its own when quoted. */
export function androidAnswer(t: Pick<Tracker, "slug" | "name" | "checkedOn">): string {
  const kind = phoneKind(t.slug);
  if (kind === "both") return `Yes. ${t.name} has an Android app on Google Play and an iPhone app on the App Store, both there on ${read}.`;
  if (kind === "iphoneOnly") return `No. ${t.name} is an iPhone app, and a search of Google Play on ${read} found no Android version.`;
  if (kind === "androidNamed") return `The privacy policy for ${t.name} names an Android app, and a search of Google Play on ${read} found none by its maker.`;
  return `There's no Android app we could find. ${t.name} is a website, and none of its pages we read on ${longDate(t.checkedOn) ?? t.checkedOn} linked to a phone app.`;
}

/** "Is it on iPhone?", the same way. */
export function iphoneAnswer(t: Pick<Tracker, "slug" | "name" | "checkedOn">): string {
  if (phoneKind(t.slug) !== "browser") return `Yes. ${t.name} was on Apple's App Store on ${read}.`;
  return `There's no iPhone app we could find. ${t.name} is a website, and none of its pages we read on ${longDate(t.checkedOn) ?? t.checkedOn} linked to a phone app.`;
}
