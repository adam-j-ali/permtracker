/**
 * What a visit's record may hold, for the browser (src/lib/foundUs.ts) and the server alike: the outside site's name,
 * the first page's path, a campaign tag, the first day and how many days the browser visited. Never a search phrase, a
 * full address, or a case or receipt number. Small on purpose: the browser's part ships with every page.
 */
import { isPrivatePath, redactIdentifiers } from "../../src/lib/analyticsRedact";
import { outsideHost } from "../../src/lib/cameFrom";
import { MS_PER_DAY } from "./time";

/** The choices of "How did you hear about us?", in the order shown. */
export const HEARD_CHOICES = {
  google: "Google",
  assistant: "An AI assistant",
  friend: "A friend or colleague",
  group: "A group chat",
  email: "An email from us",
  other: "Somewhere else",
} as const;

export type Heard = keyof typeof HEARD_CHOICES | "skipped";

/** Only an account this new is recorded or asked: it's about signing up. */
export const FOUND_US_DAYS = 30;

export function isNewAccount(createdAt: number, now: number): boolean {
  return now - createdAt <= FOUND_US_DAYS * MS_PER_DAY;
}

export type Visit = { site?: string; page?: string; campaign?: string; firstDay?: string; visitDays?: number };
export type FoundUs = Visit & { heard?: Heard };

const PATH_MAX = 200;
const CAMPAIGN = /^[\w.-]{1,60}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAYS_MAX = 999;

/** A path alone, or nothing: no query, no fragment, no page whose address is a key, private shapes redacted. */
function pathOnly(value: string | undefined): string | undefined {
  const path = value?.split(/[?#]/)[0];
  if (!path?.startsWith("/") || path.length > PATH_MAX || isPrivatePath(path)) return undefined;
  return redactIdentifiers(path);
}

/** A visit as it may be kept: anything that isn't the shape above is dropped, whoever sent it. */
export function cleanVisit(raw: Visit): Visit {
  const site = raw.site ? outsideHost(`https://${raw.site}/`) : null;
  const campaign = raw.campaign && CAMPAIGN.test(raw.campaign) && redactIdentifiers(raw.campaign) === raw.campaign;
  const days = raw.visitDays;
  const visit: Visit = {
    site: site ?? undefined,
    page: pathOnly(raw.page),
    campaign: campaign ? raw.campaign : undefined,
    firstDay: raw.firstDay && DAY.test(raw.firstDay) ? raw.firstDay : undefined,
    visitDays: days !== undefined && Number.isInteger(days) && days >= 1 && days <= DAYS_MAX ? days : undefined,
  };
  return Object.fromEntries(Object.entries(visit).filter(([, value]) => value !== undefined));
}
