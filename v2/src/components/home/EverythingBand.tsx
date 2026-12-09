import { Fragment } from "react";
import Link from "next/link";

import { KeepWhole } from "@/components/ui/keep-whole";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getVisaBulletins } from "@/lib/db/publicData";
import { getSampleDayMoves } from "@/lib/db/uscisSample";
import { bulletinHeadline, dayMovesHeadline } from "@/lib/homeHeadlines";
import type { BulletinMonth } from "@/lib/perm";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";

/**
 * The road, right after the homepage's first screen: one stop per step in the order a case meets them (the H-1B, the
 * wage request, PERM, the I-140, the visa bulletin, the I-485, the consulate, USCIS's day), each the step's newest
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
    step("h1b"),
    step("pwd"),
    step("perm"),
    step("i140"),
    bulletin ? { key: "bulletin", h: bulletin } : null,
    step("i485"),
    step("consular"),
    uscisDay ? { key: "uscis-day", h: uscisDay } : null,
  ].filter((c): c is BandCard => c !== null);
}

/** Each stop's name on the road. */
export const STOP: Record<string, { name: string }> = {
  h1b: { name: "H-1B" },
  pwd: { name: "Wage request" },
  perm: { name: "PERM" },
  i140: { name: "I-140" },
  bulletin: { name: "Visa bulletin" },
  i485: { name: "I-485" },
  consular: { name: "Consulate" },
  "uscis-day": { name: "USCIS today" },
};

/** The roads beside the main one, named once in a sentence under it; every other page is in the menu and search. */
const BESIDE = [
  { href: "/self-petition", label: "self-petition" },
  { href: "/visa-bulletin/family", label: "family-based" },
  { href: "/immigration-courts", label: "immigration court" },
  { href: "/sponsor-finder", label: "finding a sponsor" },
] as const;

/**
 * One stop on the road: its name and what the figure counts on the left, the figure itself large on the right, its
 * date and whose figure it is under that. The whole row opens the step's page; the line runs through its marker.
 */
function RoadStop({ card }: { card: BandCard }) {
  const name = STOP[card.key]?.name ?? card.h.label;
  const whose = card.h.kind === "official" ? "the agency's figure" : "our daily count";
  return (
    <li className="relative">
      <Link
        href={card.h.href}
        className="group relative grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 py-4 outline-offset-4 sm:grid-cols-[2.25rem_minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-6 sm:py-5"
      >
        {/* The stop's marker on the line: an ink square, filled with the information blue while pointed at. */}
        <span
          aria-hidden="true"
          className="relative z-10 mt-1.5 size-4 justify-self-center border-2 border-foreground bg-background transition-colors group-hover:bg-data-info group-focus-visible:bg-data-info sm:mt-2"
        />
        <span className="min-w-0">
          <span className="block font-heading text-xl font-bold leading-tight underline-offset-4 group-hover:underline sm:text-2xl">
            <KeepWhole>{name}</KeepWhole>
          </span>{" "}
          <span className="mt-1 block text-base leading-snug">
            <KeepWhole>{card.h.label}</KeepWhole>
          </span>
        </span>{" "}
        <span className="col-start-2 mt-2 sm:col-start-3 sm:row-start-1 sm:mt-0 sm:text-right">
          <span className="block font-mono text-3xl font-bold tabular-nums leading-none sm:text-4xl">{card.h.value}</span>{" "}
          <span className="mt-1.5 block text-sm text-soft">
            <KeepWhole>{`${card.h.when}, ${whose}`}</KeepWhole>
          </span>
        </span>
      </Link>
    </li>
  );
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
          Where are you on the road?
        </h2>{" "}
        <p className="mt-2 max-w-2xl text-base text-soft">
          Each step&apos;s newest figure, in the order a case meets them. Tap yours to open it.
        </p>{" "}
        {/* The road's order is the information: one line runs down through every stop's marker. */}
        <ol className="relative mt-8 max-w-4xl before:absolute before:bottom-6 before:left-[0.8125rem] before:top-6 before:w-[3px] before:bg-foreground sm:before:left-[1.0625rem]">
          {cards.map((c) => (
            <RoadStop key={c.key} card={c} />
          ))}
        </ol>{" "}
        <p className="mt-8 max-w-3xl text-base leading-relaxed">
          Off the main road:{" "}
          {BESIDE.map((b, i) => (
            <Fragment key={b.href}>
              <Link href={b.href} className="link">
                {b.label}
              </Link>
              {i < BESIDE.length - 2 ? ", " : i === BESIDE.length - 2 ? " and " : "."}
            </Fragment>
          ))}{" "}
          Anything else is a search away, from the box at the top of every page.
        </p>
      </div>
    </section>
  );
}
