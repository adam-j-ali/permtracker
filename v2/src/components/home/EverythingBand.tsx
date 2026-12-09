import { AgencyFigure } from "@/components/community/StepBothSources";
import { FigureRow } from "@/components/data/FigureRow";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getVisaBulletins } from "@/lib/db/publicData";
import { getSampleDayMoves } from "@/lib/db/uscisSample";
import { bulletinHeadline, dayMovesHeadline } from "@/lib/homeHeadlines";
import type { BulletinMonth } from "@/lib/perm";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";

/**
 * Where every program stands, right after the homepage's first screen: one card each, in the order a case meets them
 * (wage requests, PERM, H-1B, the I-140, the visa bulletin, the I-485, consulates, USCIS's day), each the program's
 * newest figure with its source kind, its date and its page. The agency's figures come from the same readers as each
 * step's own page (src/lib/db/officialHeadlines.ts), so the homepage never shows a second number for one thing. A
 * card whose read fails is left out, never shown as a zero.
 */

export interface BandCard {
  key: string;
  h: OfficialHeadline;
  g?: StepGroup;
  linkText?: string;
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
    step("h1b"),
    step("i140"),
    bulletin ? { key: "bulletin", h: bulletin, linkText: "Visa bulletin: the State Department's dates" } : null,
    step("i485"),
    step("consular"),
    uscisDay ? { key: "uscis-day", h: uscisDay, linkText: "USCIS decisions: our daily count" } : null,
  ].filter((c): c is BandCard => c !== null);
}

const GROUPS: StepGroup[] = ["pwd", "perm", "h1b", "i140", "i485", "consular"];

export async function EverythingBand() {
  const [heads, bulletins, day] = await Promise.all([
    getOfficialHeadlines(GROUPS).catch(softFail<Partial<Record<StepGroup, OfficialHeadline>>>("home/EverythingBand.headlines", {})),
    getVisaBulletins().catch(softFail<Awaited<ReturnType<typeof getVisaBulletins>>>("home/EverythingBand.bulletins", [])),
    getSampleDayMoves().catch(softFail("home/EverythingBand.dayMoves", null)),
  ]);
  const months: BulletinMonth[] = bulletins.map((b) => ({
    bulletinMonth: b.bulletinMonth,
    finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
    datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
  }));
  const cards = bandCards(heads, bulletinHeadline(months), dayMovesHeadline(day));
  if (cards.length === 0) return null;
  return (
    <section aria-labelledby="home-everything-h" className="border-b-3 border-border">
      <div className={`mx-auto ${HOME_WIDTH} px-4 py-12 sm:px-8 sm:py-16`}>
        <h2 id="home-everything-h" className="font-heading text-2xl font-bold sm:text-3xl">
          Where everything stands
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">
          Each program&apos;s newest figure, from the agency or our own daily count, dated and linked to its page.
        </p>{" "}
        {/* A grid, never a wrap: eight cards in rows of four (two on a phone), so none is left alone on a row. */}
        <FigureRow className="mt-8 grid grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <AgencyFigure key={c.key} g={c.g} h={c.h} linkText={c.linkText} />
          ))}
        </FigureRow>
      </div>
    </section>
  );
}
