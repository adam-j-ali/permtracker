/**
 * CBP's waits at the land crossings, as the pages, the search and the API say them: the crossings themselves
 * (scripts/data/border_crossings.json, the list the reader in scripts/ingest_border_waits.py fills), a lane's newest
 * reading in words, and the usual wait by hour. A wait is CBP's figure; nothing here forecasts one.
 */
import registry from "../../scripts/data/border_crossings.json";
import { MONTH_ABBR } from "@convex/lib/months";
import { upperFirst } from "@/lib/format";

export const BORDER_WAITS_PATH = "/border-wait-times";

export type Border = "canada" | "mexico";

export interface Crossing {
  slug: string;
  name: string;
  border: Border;
  city: string;
  state: string;
  /** The crossing's own IANA time zone: every hour about it is on this clock. */
  tz: string;
  /** The town on the other side. */
  across: string;
}

export const CROSSINGS: readonly Crossing[] = registry.crossings.map((c) => ({ ...c, border: c.border as Border }));
export const LANES: readonly { key: string; label: string }[] = registry.lanes;

const BY_SLUG = new Map(CROSSINGS.map((c) => [c.slug, c]));
export const crossingBySlug = (slug: string): Crossing | undefined => BY_SLUG.get(slug);
export const crossingHref = (slug: string): string => `${BORDER_WAITS_PATH}/${slug}`;
export const BORDER_WORDS: Record<Border, string> = { canada: "Canada", mexico: "Mexico" };

/** The crossings a driver could turn to instead: the same stretch of border (the registry's `near` groups). */
export function nearby(slug: string): Crossing[] {
  const group = registry.near.find((g) => g.includes(slug));
  return group ? group.filter((s) => s !== slug).flatMap((s) => BY_SLUG.get(s) ?? []) : [];
}

export interface LaneNow {
  lane: string;
  status: "open" | "closed" | "pending";
  minutes: number | null;
  lanesOpen: number | null;
  /** "YYYY-MM-DDTHH" on the crossing's own clock: CBP's hour for a wait, else when the status began. */
  readAt: string | null;
}

/** The lanes a page leads with, in order: cars, then people on foot, then trucks. */
export const HEADLINE_LANES = ["car", "walk", "truck"] as const;
const WHO: Record<(typeof HEADLINE_LANES)[number], { subject: string; verb: string; lanes: string; wait: string }> = {
  car: { subject: "cars", verb: "wait", lanes: "Car lanes", wait: "car wait" },
  walk: { subject: "people on foot", verb: "wait", lanes: "Walking lanes", wait: "wait on foot" },
  truck: { subject: "trucks", verb: "wait", lanes: "Truck lanes", wait: "truck wait" },
};

/** The lane to lead with: the first of cars, foot and trucks that has a wait, else the first the crossing has. */
export function headlineLane(lanes: readonly LaneNow[]): LaneNow | undefined {
  const of = HEADLINE_LANES.flatMap((k) => lanes.find((l) => l.lane === k) ?? []);
  return of.find((l) => l.status === "open") ?? of[0];
}

/** "no wait", "5 minutes", "1 hour 10 minutes". */
export function waitWords(minutes: number): string {
  if (minutes === 0) return "no wait";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  const part = (n: number, one: string) => (n === 0 ? "" : `${n} ${one}${n === 1 ? "" : "s"}`);
  return [part(h, "hour"), part(m, "minute")].filter(Boolean).join(" ");
}

export const hourWords = (hour: number): string =>
  hour === 0 ? "midnight" : hour === 12 ? "noon" : `${hour % 12} ${hour < 12 ? "a.m." : "p.m."}`;

/** The day and hour it is at a crossing, with Sunday as weekday 0 (as the stored averages count them). */
export function portNow(tz: string, now: Date): { day: string; hour: number; weekday: number } {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const day = `${p.year}-${p.month}-${p.day}`;
  return { day, hour: Number(p.hour), weekday: new Date(`${day}T00:00:00Z`).getUTCDay() };
}

const zoneName = (tz: string, day: string): string =>
  new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })
    .formatToParts(new Date(`${day}T12:00:00Z`))
    .find((x) => x.type === "timeZoneName")?.value ?? "";

const dayWords = (day: string): string => `${MONTH_ABBR[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;

/** "2 a.m. PST on Dec 29", for a stored "YYYY-MM-DDTHH". */
export function readWords(readAt: string, tz: string): string {
  const [day, hour] = readAt.split("T") as [string, string];
  return `${hourWords(Number(hour))} ${zoneName(tz, day)} on ${dayWords(day)}`;
}

/** The most hours old a reading is still said as now: CBP posts by the hour, and we read every 15 minutes. */
const CURRENT_HOURS = 2;

export function isCurrent(readAt: string, tz: string, now: Date): boolean {
  // Both are "YYYY-MM-DDTHH" on the crossing's clock, so the older sorts first.
  const oldest = portNow(tz, new Date(now.getTime() - CURRENT_HOURS * 3_600_000));
  return readAt >= `${oldest.day}T${String(oldest.hour).padStart(2, "0")}`;
}

/**
 * A lane's figure as a card, a cell or a list says it, always with the hour CBP read it: an old one is called old and
 * never stands as the wait now (`minutes` is null, so nothing ranks or sorts by it).
 */
export function laneSays(lane: LaneNow | undefined, tz: string, now: Date): { words: string; minutes: number | null; at: string } {
  if (!lane) return { words: "No lane", minutes: null, at: "" };
  const at = lane.readAt ? readWords(lane.readAt, tz) : "";
  if (lane.status === "closed") return { words: "Closed", minutes: null, at: at && `since ${at}` };
  if (lane.status !== "open" || !at) return { words: "Not posted", minutes: null, at: "" };
  const wait = upperFirst(waitWords(lane.minutes!));
  return isCurrent(lane.readAt!, tz, now)
    ? { words: wait, minutes: lane.minutes, at }
    : { words: `Old: ${waitWords(lane.minutes!)}`, minutes: null, at: `last read ${at}` };
}

/** A crossing page's first sentence. */
export function crossingAnswer(c: Crossing, lanes: readonly LaneNow[], now: Date): string {
  const lead = headlineLane(lanes);
  if (!lead) return `CBP's wait at ${c.name} isn't in yet.`;
  const who = WHO[lead.lane as (typeof HEADLINE_LANES)[number]];
  if (lead.status === "pending" || !lead.readAt) return `CBP has no current ${who.wait} posted for ${c.name}.`;
  const when = readWords(lead.readAt, c.tz);
  if (lead.status === "closed") return `${who.lanes} at ${c.name} are closed, CBP's feed said at ${when}.`;
  const wait = waitWords(lead.minutes!);
  if (!isCurrent(lead.readAt, c.tz, now)) return `CBP's last ${who.wait} at ${c.name} was ${wait}, at ${when}.`;
  const open = lead.lanesOpen ? ` with ${lead.lanesOpen} ${lead.lanesOpen === 1 ? "lane" : "lanes"} open` : "";
  return lead.minutes === 0
    ? `At ${c.name}, ${who.subject} have no wait${open}, CBP said at ${when}.`
    : `At ${c.name}, ${who.subject} ${who.verb} ${wait}${open}, CBP said at ${when}.`;
}

/** The index's first sentence: the longest current car wait, and how many crossings have one. */
export function indexAnswer(lanesBy: ReadonlyMap<string, readonly LaneNow[]>, now: Date): string {
  const waits = CROSSINGS.flatMap((c) => {
    const l = lanesBy.get(c.slug)?.find((x) => x.lane === "car");
    return l?.status === "open" && l.readAt && isCurrent(l.readAt, c.tz, now) ? [{ c, minutes: l.minutes!, readAt: l.readAt }] : [];
  });
  if (waits.length === 0) return "CBP has no current car wait posted at any land crossing. Pick yours for its last reading.";
  const top = waits.reduce((a, b) => (b.minutes > a.minutes ? b : a));
  if (top.minutes === 0) return `CBP posts no car wait at ${waits.length} of ${CROSSINGS.length} land crossings with a current reading.`;
  return `The longest current car wait is ${waitWords(top.minutes)}, at ${top.c.name}, of ${waits.length} crossings CBP has a reading for.`;
}

export interface HourSum {
  lane: string;
  hour: number;
  readings: number;
  minutesTotal: number;
}

export interface UsualHour {
  hour: number;
  minutes: number;
  readings: number;
}

/** The usual wait at each hour of one weekday, in one lane: the minutes read, over how many readings. */
export function usualByHour(sums: readonly HourSum[], lane: string): UsualHour[] {
  return sums
    .filter((s) => s.lane === lane && s.readings > 0)
    .map((s) => ({ hour: s.hour, readings: s.readings, minutes: Math.round(s.minutesTotal / s.readings) }))
    .sort((a, b) => a.hour - b.hour);
}

/** Days of readings held before the usual wait is drawn. */
const CHART_DAYS = 14;

/** The day the usual-wait chart starts, two weeks after the first reading held. */
export function chartStart(firstDay: string): string {
  return new Date(Date.parse(`${firstDay}T00:00:00Z`) + CHART_DAYS * 86_400_000).toISOString().slice(0, 10);
}

export const chartStartWords = dayWords;

const WEEKDAYS = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
export const weekdayWords = (weekday: number): string => WEEKDAYS[weekday]!;

/** The busiest or quietest hour in words, with how many hours tie it. */
export function extremeWords(hours: readonly UsualHour[], which: "busiest" | "quietest"): string {
  const best = hours.reduce((a, b) => ((which === "busiest" ? b.minutes > a.minutes : b.minutes < a.minutes) ? b : a));
  const ties = hours.filter((h) => h.minutes === best.minutes).length - 1;
  const more = ties > 0 ? ` and ${ties} other ${ties === 1 ? "hour" : "hours"}` : "";
  return `${hourWords(best.hour)}${more}: ${waitWords(best.minutes)} on average`;
}

/** Words that can only mean the border. */
const BORDER_WORD = /\b(border|crossing|port of entry)\b/i;
/** Words that ask about a crossing when the line also gives its own name ("peace arch wait"). */
const CROSSING_LINE = /\b(border|crossing|bridge|port of entry|wait|waits)\b/i;
const squash = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, " ").trim();

/**
 * The crossing a typed line names ("san ysidro wait", "peace arch", "tijuana border"), or undefined. A crossing named
 * for its town, and a town or the town across, say the border only beside a border word, so a field office's wait in
 * the same town isn't taken for it.
 */
export function crossingNamed(line: string): Crossing | undefined {
  const text = ` ${squash(line)} `;
  const distinct = (c: Crossing) => c.name !== c.city;
  const alone = CROSSINGS.find((c) => distinct(c) && squash(c.name) === text.trim());
  if (alone) return alone;
  if (!CROSSING_LINE.test(line)) return undefined;
  const border = BORDER_WORD.test(line);
  const byName = CROSSINGS.filter((c) => (border || distinct(c)) && text.includes(` ${squash(c.name)} `)).sort((a, b) => b.name.length - a.name.length)[0];
  if (byName || !border) return byName;
  return CROSSINGS.find((c) => text.includes(` ${squash(c.across)} `) || text.includes(` ${squash(c.city)} `));
}
