/**
 * "How long does an O-1 visa take?" The petition is Form I-129, and USCIS posts one time for its O category ("O -
 * Extraordinary ability", O-1 and O-2 together): the time within which it finished 80% of the O petitions it decided
 * over the past six months. Premium processing's time is USCIS's own rule, from its premium processing page.
 *
 * Plain module: the page, its FAQ markup and its opening line read the same words, each built from the figures.
 */

import { formatAsOf } from "@/lib/dolFormat";
import type { OfficeLine, OfficeTimes } from "@/lib/postedOffices";
import { monthsLabel, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import type { WaitSource } from "@/lib/uscisWaits";

/** The O petitions' row in `uscis_posted_times`. */
export const O_POSTED = { form: "I-129", subtype: "137-O" } as const;

/**
 * USCIS's premium processing page lists O-1 and O-2 petitions under Form I-129's "adjudicative action to be taken
 * within 15 business days" (read Dec 9 2026; USCIS's own date on the page, Nov 10 2026). The clock starts when USCIS
 * receives Form I-907, and a request for evidence stops it; a new one starts when USCIS receives the answer.
 */
export const O_PREMIUM = {
  businessDays: 15,
  quote: "adjudicative action to be taken within 15 business days",
  source: {
    name: "How Do I Request Premium Processing?",
    href: "https://www.uscis.gov/forms/all-forms/how-do-i-request-premium-processing",
    updated: "2026-11-10",
    read: "2026-12-09",
  } satisfies WaitSource,
} as const;

const day = (iso: string) => formatAsOf(iso) ?? iso;
const PREMIUM_LINE = `With premium processing, it acts within ${O_PREMIUM.businessDays} business days.`;

/** "16 months", or "9.5 to 16 months" across several offices. */
function postedRange(now: readonly OfficeLine[]): string {
  if (now.length === 1) return now[0]!.last.text;
  const months = now.map((l) => l.last.months);
  const lo = Math.min(...months);
  const hi = Math.max(...months);
  return lo === hi ? monthsPhrase(hi) : `${monthsLabel(lo)} to ${monthsPhrase(hi)}`;
}

/** The opening line under the heading: the posted time with its date, then premium processing. 25 words at most. */
export function o1Lead(times: OfficeTimes | null): string {
  if (!times) return `How long USCIS takes with an O-1 petition, from its own posted times. ${PREMIUM_LINE}`;
  if (times.now.length === 0) return `USCIS's ${day(times.published)} posting prints no time for O-1 petitions. ${PREMIUM_LINE}`;
  return `USCIS posts ${postedRange(times.now)} for an O-1 petition, as of ${day(times.published)}. ${PREMIUM_LINE}`;
}

/** "A and B", "A, B and C". */
function list(items: readonly string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export interface O1Faq {
  q: string;
  a: string;
}

/** The questions the figures answer, each answer worded from them. Premium processing's is always there. */
export function o1Faqs(times: OfficeTimes | null): O1Faq[] {
  const out: O1Faq[] = [];
  const when = times ? day(times.published) : null;
  if (times && when) {
    const together = "It posts one time for O-1 and O-2 petitions together.";
    if (times.now.length === 1) {
      const l = times.now[0]!;
      out.push({
        q: "How long does an O-1 petition take at USCIS?",
        a:
          `USCIS posts ${l.last.text} for O petitions at ${l.name} in its ${when} posting: the time within which it ` +
          `finished 8 in 10 of the O petitions it decided over the past six months. ${together}`,
      });
    } else if (times.now.length > 1) {
      out.push({
        q: "How long does an O-1 petition take at USCIS?",
        a:
          `In its ${when} posting, USCIS posts ${list(times.now.map((l) => `${l.last.text} at ${l.name}`))} for O ` +
          `petitions: at each, the time within which it finished 8 in 10 of the O petitions decided there over the past six months. ${together}`,
      });
    } else {
      const last = times.ended[0]!;
      out.push({
        q: "How long does an O-1 petition take at USCIS?",
        a: `USCIS's ${when} posting prints no time for O petitions. Its last, in its ${day(last.last.published)} posting, was ${last.last.text} at ${last.name}.`,
      });
    }
  }
  out.push({
    q: "How long does O-1 premium processing take?",
    a:
      `USCIS takes action within ${O_PREMIUM.businessDays} business days of receiving Form I-907, the premium processing ` +
      "request, for an O-1 or O-2 petition: it approves or denies it, or sends a request for evidence or a notice of " +
      `intent to deny. A request for evidence stops the clock, and a new ${O_PREMIUM.businessDays} business days begins ` +
      `when USCIS receives the answer. From USCIS's premium processing page, updated ${day(O_PREMIUM.source.updated)}.`,
  });
  const only = times?.now.length === 1 ? times.now[0]! : null;
  if (only && only.points.length > 1) {
    const { first, last } = only;
    const a =
      last.months === first.months
        ? `Neither. USCIS's posted time at ${only.name} was ${first.text} in its ${day(first.published)} posting, as it is in its ${day(last.published)} posting.`
        : `${last.months > first.months ? "Up" : "Down"}. USCIS's posted time at ${only.name} went from ${first.text} in its ${day(first.published)} posting to ${last.text} in its ${day(last.published)} posting.`;
    out.push({ q: "Is the O-1 processing time going up or down?", a });
  }
  if (only?.last.requestDate) {
    out.push({
      q: "When can I ask USCIS about my O-1 petition?",
      a: `USCIS takes a question about an O petition it received before ${day(only.last.requestDate)}: the case inquiry date in its ${day(only.last.published)} posting for ${only.name}.`,
    });
  }
  const move = officeMove(times);
  if (move) {
    out.push({
      q: "Does each service center post its own O-1 time?",
      a:
        `Not since its ${day(move.since)} posting: USCIS posts one time for O petitions, under ${move.under}. ` +
        `Until its ${day(move.until)} posting, ${move.centers} each posted their own.`,
    });
  }
  return out;
}

export interface OfficeMove {
  /** The first posting under the office that posts now. */
  since: string;
  under: string;
  /** The last posting of the offices that stopped. */
  until: string;
  /** "the California Service Center and the Vermont Service Center". */
  centers: string;
}

/**
 * When the offices that stopped posting O petitions handed them to the one that posts now: only when one office posts
 * now and its first posting came after the others' last, so the two never overlapped.
 */
export function officeMove(times: OfficeTimes | null): OfficeMove | null {
  const only = times?.now.length === 1 ? times.now[0]! : null;
  const until = times?.ended.map((l) => l.last.published).sort().at(-1);
  if (!only || !times || !until || only.first.published <= until) return null;
  return {
    since: only.first.published,
    under: only.name,
    until,
    centers: list([...times.ended].sort((a, b) => a.name.localeCompare(b.name)).map((l) => `the ${l.name}`)),
  };
}
