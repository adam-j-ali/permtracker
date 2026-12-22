/**
 * An H-4 spouse's own work permit (Form I-765, category (c)(26)): when it can be renewed, what a renewal does and
 * doesn't do to the card, and the stay it rests on. The switch that keeps an H-4 road closed until its Privacy Policy
 * line is live is H4_ROAD (./roadSwitches.ts). Who can apply is h4EadEligibility (./perm/calculators/h4Ead.ts).
 *
 * The rules, read on Tuesday, December 22 2026 (the regulations in Cornell's copy of 8 CFR):
 *  - 8 CFR 274a.12(c)(26): "An H-4 nonimmigrant spouse of an H-1B nonimmigrant described as eligible for employment
 *    authorization in 8 CFR 214.2(h)(9)(iv)."
 *  - USCIS, "Employment Authorization for Certain H-4 Dependent Spouses" (last updated August 2 2024): "You will not be
 *    authorized to work until USCIS approves your Form I-765"; the card's expiration date "should be the same date as
 *    the expiration date on your most recent Form I-94 indicating your H-4 nonimmigrant status"; "Generally, you are
 *    only authorized to work through the expiration date on your EAD"; and "You cannot file for a renewal EAD more than
 *    180 days before your original EAD expires".
 *  - 8 CFR 274a.13(e), for a renewal filed on or after October 30, 2025: the card and the work authorization "will not be
 *    automatically extended by a request for renewal". One filed before that day may be extended, by the one rule in
 *    src/lib/eadExtension.ts.
 *
 * The first day to renew and the 90 days USCIS advises are the shared work permit rule (./perm/calculators/eadRenewal.ts).
 *
 * Pure: the road (./road/caseRoadView.ts), the case page and the Monday email read the same rules.
 */
import { eadExtension } from "../../src/lib/eadExtension";
import { WEEK_NOTE_LEAD_DAYS } from "./digestHelpers";
import { EAD_RENEWAL_LATEST_ADVISED_DAYS, eadRenewalOpens } from "./perm/calculators/eadRenewal";
import { isValidISODate } from "./perm/dates";
import { dayFromNumber, dayNumber } from "./time";

/** The public page on automatic extensions and H-4 work permits, linked under the renewal. */
export const H4_EAD_PAGE = "/tools/ead-extension";

/** A case, read for its H-4 facts: any object, its other fields ignored. */
type H4Facts = object;

const dayOf = (c: H4Facts, field: string): string | null => {
  const v = (c as Record<string, unknown>)[field];
  return typeof v === "string" && isValidISODate(v) ? v : null;
};

export interface H4Renewal {
  /** The first day USCIS takes a renewal: 180 days before the card ends. */
  opens: string;
  /** The last day USCIS advises filing by: 90 days before the card ends. */
  advised: string;
  /** The card's last day, a day of work still. */
  ends: string;
}

/** The renewal's days for the card in hand; null without the day it ends. */
export function h4RenewalOf(c: H4Facts): H4Renewal | null {
  const ends = dayOf(c, "h4CardEndDate");
  return ends ? { opens: eadRenewalOpens(ends), advised: dayFromNumber(dayNumber(ends) - EAD_RENEWAL_LATEST_ADVISED_DAYS), ends } : null;
}

/**
 * The day the renewal of the card in hand was filed, or null. USCIS takes one no earlier than 180 days before the card
 * ends, so an earlier day is the renewal of a card before this one and doesn't count. With no end date saved, any does.
 */
export function h4RenewalFiled(c: H4Facts): string | null {
  const filed = dayOf(c, "h4RenewalFilingDate");
  const r = h4RenewalOf(c);
  return filed && (!r || filed >= r.opens) ? filed : null;
}

/** Beside the road's renewal step: the day it opens, until it's filed, and the day the card ends. */
export function h4RenewalEvents(c: H4Facts): { label: string; date: string }[] {
  const r = h4RenewalOf(c);
  if (!r) return [];
  return [...(h4RenewalFiled(c) ? [] : [{ label: "Renewal can be filed", date: r.opens }]), { label: "Work permit card ends", date: r.ends }];
}

/** The day an automatic extension carries the card to, for a renewal filed before October 30, 2025; null otherwise. */
function extendedTo(c: H4Facts, ends: string, filed: string): string | null {
  const v = eadExtension({ cardExpires: ends, renewalReceived: filed, category: "C26", sameCategory: true, i94Until: dayOf(c, "i94ExpirationDate") });
  return v.kind === "extended" && v.through > ends ? v.through : null;
}

/**
 * What an H-4 case's page says under its renewal step, in sentences: when the renewal can be filed or whether the card
 * still lets the person work, that a renewal doesn't extend it, and an I-94 that ends before the card. Empty without the
 * card's end. `day` writes a date the way the page does.
 */
export function h4RenewalLines(c: H4Facts, today: string, day: (iso: string) => string): string[] {
  const r = h4RenewalOf(c);
  if (!r || !isValidISODate(today)) return [];
  const i94 = dayOf(c, "i94ExpirationDate");
  const stay =
    i94 && i94 < r.ends && i94 >= today
      ? [`Your I-94 ends ${day(i94)}, before your card does. The work permit rests on your H-4 status, so that stay has to be extended too, on Form I-539.`]
      : [];
  const filed = h4RenewalFiled(c);
  if (filed) {
    const to = extendedTo(c, r.ends, filed);
    if (to && today <= to) return [`Your renewal was filed before October 30, 2025, so your card is extended to ${day(to)}, unless USCIS denies the renewal first.`, ...stay];
    if (today <= r.ends) return [`Your renewal is filed. You can work through ${day(r.ends)}, and after that only once USCIS approves it.`, ...stay];
    return [`Your card ended ${day(r.ends)}. You can work again once USCIS approves your renewal.`];
  }
  const noExtension = "Filing the renewal doesn't extend your card: after it ends, you can't work until USCIS approves the new one.";
  if (today < r.opens) return [`You can file your renewal from ${day(r.opens)}, 180 days before your card ends on ${day(r.ends)}.`, noExtension, ...stay];
  if (today <= r.ends) {
    return [
      `You can file your renewal now. Your card ends ${day(r.ends)}.`,
      ...(today <= r.advised ? [`USCIS says to file at least 90 days before that, by ${day(r.advised)}.`] : []),
      noExtension,
      ...stay,
    ];
  }
  return [`Your card ended ${day(r.ends)}. You can't work until USCIS approves a new one.`];
}

/**
 * What an H-4 road says this week, for the Monday email, while the renewal isn't filed: the day it can be filed once
 * that's WEEK_NOTE_LEAD_DAYS off or nearer, and from then the day the card ends. Nothing otherwise. `day` writes a date
 * the way the email does.
 */
export function h4WeekLines(c: H4Facts, today: string, day: (iso: string) => string): string[] {
  const r = h4RenewalOf(c);
  if (!r || h4RenewalFiled(c) || !isValidISODate(today) || today > r.ends) return [];
  if (today < r.opens) return dayNumber(r.opens) - dayNumber(today) <= WEEK_NOTE_LEAD_DAYS ? [`You can file to renew your H-4 work permit from ${day(r.opens)}.`] : [];
  return [`Your H-4 work permit card ends ${day(r.ends)}. You can file the renewal now, and filing it doesn't extend the card.`];
}
