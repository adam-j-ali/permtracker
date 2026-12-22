/**
 * Google Analytics 4 beside PostHog (the Privacy Policy, section 7). On by default with its cookies, except where the
 * law asks first, the European Union and the rest of the EEA, the United Kingdom and Switzerland, where it waits for a
 * yes; never for a browser its account or the footer switch turned off, or one sending a Global Privacy Control
 * signal. A visitor whose country can't be read is asked, the safe side. Every address sent to Google has its private
 * parameters and identifiers taken out first (src/lib/analyticsRedact.ts), so no case or receipt number reaches it.
 *
 * The measurement ID is NEXT_PUBLIC_GA4_ID, read at build: unset, nothing loads anywhere. That variable is the switch.
 */
import { redactAddress } from "@/lib/analyticsRedact";

export const GA4_ID: string = process.env.NEXT_PUBLIC_GA4_ID || "";

/**
 * Whether Google Analytics is told of a new account and an alert (src/lib/ga4Counts.ts). On since the Privacy Policy's
 * line about the two counts went live; policy-covers-switches.test.ts holds the two together.
 */
export const GA4_COUNTS_OPEN: boolean = true;

/** Where a visitor is asked before any analytics cookie: the 27 EU countries, Iceland, Liechtenstein, Norway, the UK
 *  and Switzerland. */
export const ASK_FIRST: ReadonlySet<string> = new Set([
  "AT", "BE", "BG", "HR", "CY", "CZ", "DK", "EE", "FI", "FR", "DE", "GR", "HU", "IE", "IT", "LV", "LT", "LU", "MT", "NL",
  "PL", "PT", "RO", "SK", "SI", "ES", "SE",
  "IS", "LI", "NO",
  "GB", "CH",
]);

/** Whether a visitor from this country (Cloudflare's two letters, or null when unknown) is asked first. */
export function asksFirst(country: string | null): boolean {
  // XX is Cloudflare's "unknown" and T1 is Tor: neither says where the visitor is.
  if (!country || !/^[A-Z]{2}$/.test(country) || country === "XX" || country === "T1") return true;
  return ASK_FIRST.has(country);
}

/** The visitor's answer to the question, kept in their browser: "yes" or "no". */
export const GA4_CONSENT_KEY = "pt_ga4_consent";

/** A page address as Google may see it: the path kept, private parameters and identifiers taken out. */
export function gaAddress(href: string): string {
  return redactAddress(href);
}
