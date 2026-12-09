/**
 * The words of a page that answers "How long does it take?" from one row of USCIS's posted processing times (a form's
 * category at every office, src/lib/postedOffices.ts) and premium processing's time from USCIS's own premium
 * processing page: the opening line under the heading and the questions the figures answer, each worded from them,
 * so a question they can't answer isn't asked. Each page names its row and its words (src/lib/o1Visa.ts,
 * src/lib/niwTime.ts); the page itself is drawn by src/components/uscis/PostedTimePage.tsx.
 *
 * Plain module: the page, its FAQ markup and its opening line read the same words.
 */

import { andList } from "@/lib/describe";
import { formatAsOf } from "@/lib/dolFormat";
import { officeMove, postedRange, type OfficeTimes } from "@/lib/postedOffices";
import type { WaitSource } from "@/lib/uscisWaits";

/** Premium processing's rule for the row, as USCIS's premium processing page states it. */
export interface PremiumRule {
  businessDays: number;
  /** USCIS's own words for the time, quoted on the page. */
  quote: string;
  /** Whom USCIS's page lists under the rule, inside a sentence: "O-1 and O-2 petitions on Form I-129". */
  lists: string;
  /** One of them, after "for": "an O-1 or O-2 petition". */
  forOne: string;
  source: WaitSource;
}

/** One posted row and the words its page says it in. */
export interface PostedSubject {
  /** The row in `uscis_posted_times`. */
  posted: { form: string; subtype: string };
  premium: PremiumRule;
  /** The cases the row counts, inside a sentence: "O petitions". */
  plural: string;
  /** One of them: "an O petition". */
  one: string;
  /** What USCIS prints one time for, inside a sentence: "O petitions, O-1 and O-2 together". */
  printsOne: string;
  /** What the opening line calls one, and calls them: "an O-1 petition", "O-1 petitions". */
  leadOne: string;
  leadPlural: string;
  /** The page's questions, each answered from the figures. */
  ask: { howLong: string; premium: string; trend: string; inquiry: string; offices: string };
  /** A sentence after the how-long answer, where the row counts more than its name says. */
  howLongAfter?: string;
}

export interface PostedFaq {
  q: string;
  a: string;
}

const day = (iso: string) => formatAsOf(iso) ?? iso;

/** The opening line under the heading: the posted time with its date, then premium processing. 25 words at most. */
export function postedLead(times: OfficeTimes | null, s: PostedSubject): string {
  const premium = `With premium processing, it acts within ${s.premium.businessDays} business days.`;
  if (!times) return `How long USCIS takes with ${s.leadOne}, from its own posted times. ${premium}`;
  if (times.now.length === 0) return `USCIS's ${day(times.published)} posting prints no time for ${s.leadPlural}. ${premium}`;
  return `USCIS posts ${postedRange(times.now)} for ${s.leadOne}, as of ${day(times.published)}. ${premium}`;
}

/** The questions the figures answer, each answer worded from them. Premium processing's is always there. */
export function postedFaqs(times: OfficeTimes | null, s: PostedSubject): PostedFaq[] {
  const out: PostedFaq[] = [];
  const when = times ? day(times.published) : null;
  const after = s.howLongAfter ? ` ${s.howLongAfter}` : "";
  if (times && when) {
    if (times.now.length === 1) {
      const l = times.now[0]!;
      out.push({
        q: s.ask.howLong,
        a:
          `USCIS posts ${l.last.text} for ${s.plural} at ${l.name} in its ${when} posting: the time within which it ` +
          `finished 8 in 10 of the ${s.plural} it decided over the past six months.${after}`,
      });
    } else if (times.now.length > 1) {
      out.push({
        q: s.ask.howLong,
        a:
          `In its ${when} posting, USCIS posts ${andList(times.now.map((l) => `${l.last.text} at ${l.name}`))} for ${s.plural}: ` +
          `at each, the time within which it finished 8 in 10 of the ${s.plural} decided there over the past six months.${after}`,
      });
    } else {
      const last = times.ended[0]!;
      out.push({
        q: s.ask.howLong,
        a: `USCIS's ${when} posting prints no time for ${s.plural}. Its last, in its ${day(last.last.published)} posting, was ${last.last.text} at ${last.name}.`,
      });
    }
  }
  const n = s.premium.businessDays;
  out.push({
    q: s.ask.premium,
    a:
      `USCIS takes action within ${n} business days of receiving Form I-907, the premium processing ` +
      `request, for ${s.premium.forOne}: it approves or denies it, or sends a request for evidence or a notice of ` +
      `intent to deny. A request for evidence stops the clock, and a new ${n} business days begins ` +
      `when USCIS receives the answer. From USCIS's premium processing page, updated ${day(s.premium.source.updated)}.`,
  });
  const only = times?.now.length === 1 ? times.now[0]! : null;
  if (only && only.points.length > 1) {
    const { first, last } = only;
    const a =
      last.months === first.months
        ? `Neither. USCIS's posted time at ${only.name} was ${first.text} in its ${day(first.published)} posting, as it is in its ${day(last.published)} posting.`
        : `${last.months > first.months ? "Up" : "Down"}. USCIS's posted time at ${only.name} went from ${first.text} in its ${day(first.published)} posting to ${last.text} in its ${day(last.published)} posting.`;
    out.push({ q: s.ask.trend, a });
  }
  if (only?.last.requestDate) {
    out.push({
      q: s.ask.inquiry,
      a: `USCIS takes a question about ${s.one} it received before ${day(only.last.requestDate)}: the case inquiry date in its ${day(only.last.published)} posting for ${only.name}.`,
    });
  }
  const move = officeMove(times);
  if (move) {
    out.push({
      q: s.ask.offices,
      a:
        `Not since its ${day(move.since)} posting: USCIS posts one time for ${s.plural}, under ${move.under}. ` +
        `Until its ${day(move.until)} posting, ${move.centers} each posted their own.`,
    });
  }
  return out;
}
