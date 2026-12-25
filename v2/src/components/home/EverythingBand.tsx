import { Fragment } from "react";
import Link from "next/link";

import { RoadBoard } from "@/components/home/RoadBoard";
import { answerOf, type StepAnswerValue } from "@/lib/stepAnswer";
import { STOP } from "@/lib/roadStops";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getVisaBulletins } from "@/lib/db/publicData";
import { getSampleDayMoves } from "@/lib/db/uscisSample";
import { bulletinHeadline, dayMovesHeadline } from "@/lib/homeHeadlines";
import type { BulletinMonth } from "@/lib/perm";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The road, right after the homepage's first screen: one stop per step of the employment green card in the order a case meets
 * them (the wage request, PERM, the I-140, the visa bulletin, the I-485, the consulate), then the H-1B and USCIS's day, each the step's newest
 * figure with its date, the whole stop a link to its page. The agency's figures come from the same readers as each
 * step's own page (src/lib/db/officialHeadlines.ts), so the homepage never shows a second number for one thing. A
 * stop whose read fails is left out, never shown as a zero. Under it, the roads beside it and the pages the road's
 * steps share.
 */
export interface BandCard {
  key: string;
  h: OfficialHeadline;
  g?: StepGroup;
}

/** The cards in road order, from whatever could be read: pure, so the order and the gaps are tested apart. */
export function bandCards(
  heads: Partial<Record<StepGroup, OfficialHeadline>>,
  bulletin: OfficialHeadline | null,
  uscisDay: OfficialHeadline | null,
): BandCard[] {
  const step = (g: StepGroup): BandCard | null => (heads[g] ? { key: g, g, h: heads[g] } : null);
  return [
    step("pwd"),
    step("perm"),
    step("i140"),
    bulletin ? { key: "bulletin", h: bulletin } : null,
    step("i485"),
    step("consular"),
    step("h1b"),
    uscisDay ? { key: "uscis-day", h: uscisDay } : null,
  ].filter((c): c is BandCard => c !== null);
}

// Each stop's name and its question live in one module, read by the hub's previews too.
export { STOP };


/** A stop's figure as the answer to its question: the one rule each step's own page uses too (answerOf). */
export function stopAnswer(card: BandCard): StepAnswerValue {
  return answerOf(card.key, card.h);
}

/** The roads beside the main one, named once in a sentence under it; every other page is in the menu and search. */
const BESIDE = [
  { href: "/self-petition", label: "self-petition" },
  { href: "/visa-bulletin/family", label: "family-based" },
  { href: "/immigration-courts", label: "immigration court" },
  { href: "/after-perm", label: "every USCIS and visa page" },
  { href: "/green-card-timelines", label: "timelines people share" },
  { href: "/sponsor-finder", label: "finding a sponsor" },
] as const;

const GROUPS: StepGroup[] = ["pwd", "perm", "h1b", "i140", "i485", "consular"];

/**
 * The road's cards, each step's newest figure read once from the readers each step's own page uses (a read that fails
 * leaves its stop out). `keys` keeps the stops a page shows, in road order: the homepage shows them all, the USCIS and
 * visas hub the steps past PERM.
 */
export async function loadBandCards(keys?: readonly string[], where = "home/EverythingBand"): Promise<BandCard[]> {
  const [heads, bulletins, day] = await Promise.all([
    getOfficialHeadlines(GROUPS).catch(softFail<Partial<Record<StepGroup, OfficialHeadline>>>(`${where}.headlines`, {})),
    getVisaBulletins().catch(softFail<Awaited<ReturnType<typeof getVisaBulletins>>>(`${where}.bulletins`, [])),
    getSampleDayMoves().catch(softFail(`${where}.dayMoves`, null)),
  ]);
  const months: BulletinMonth[] = bulletins.map((b) => ({
    bulletinMonth: b.bulletinMonth,
    finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
    datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
  }));
  const cards = bandCards(heads, bulletinHeadline(months), dayMovesHeadline(day));
  return keys ? cards.filter((c) => keys.includes(c.key)) : cards;
}

export async function EverythingBand() {
  const cards = await loadBandCards();
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="home-everything-h" className="border-b-3 border-border">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-12 sm:px-8 sm:py-16`}>
        <h2 id="home-everything-h" className={SECTION_TITLE}>
          Where are you on the green card road?
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">What&apos;s happening at each step right now. Tap yours.</p>{" "}
        <RoadBoard cards={cards} className="mt-6" />{" "}
        <p className="mt-6 max-w-3xl text-base leading-relaxed">
          Off the main road:{" "}
          {BESIDE.map((b, i) => (
            <Fragment key={b.href}>
              <Link href={b.href} className="link">
                {b.label}
              </Link>
              {i < BESIDE.length - 2 ? ", " : i === BESIDE.length - 2 ? " and " : "."}
            </Fragment>
          ))}
        </p>
      </div>
    </section>
  );
}
