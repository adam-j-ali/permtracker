import Link from "next/link";
import {
  AirplaneTiltIcon,
  ArrowRightIcon,
  BriefcaseIcon,
  CalendarDotsIcon,
  ChartLineUpIcon,
  CurrencyDollarIcon,
  FilesIcon,
  IdentificationCardIcon,
  SealCheckIcon,

} from "@phosphor-icons/react/ssr";

import type { Icon } from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { getOfficialHeadlines, type OfficialHeadline } from "@/lib/db/officialHeadlines";
import { getVisaBulletins } from "@/lib/db/publicData";
import { getSampleDayMoves } from "@/lib/db/uscisSample";
import { bulletinHeadline, dayMovesHeadline } from "@/lib/homeHeadlines";
import type { BulletinMonth } from "@/lib/perm";
import type { StepGroup } from "@/lib/reportedSummary";
import { softFail } from "@/lib/softRead";
import { OVERVIEW } from "@/lib/siteMap";
import { cn } from "@/lib/utils";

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

/** Each stop's name on the road and its picture. */
export const STOP: Record<string, { name: string; Icon: Icon }> = {
  h1b: { name: "H-1B", Icon: BriefcaseIcon },
  pwd: { name: "Wage request", Icon: CurrencyDollarIcon },
  perm: { name: "PERM", Icon: SealCheckIcon },
  i140: { name: "I-140", Icon: FilesIcon },
  bulletin: { name: "Visa bulletin", Icon: CalendarDotsIcon },
  i485: { name: "I-485", Icon: IdentificationCardIcon },
  consular: { name: "Consulate", Icon: AirplaneTiltIcon },
  "uscis-day": { name: "USCIS today", Icon: ChartLineUpIcon },
};

/** The roads beside the main one, and the pages every step shares. */
const BESIDE = [
  { href: "/sponsor-finder", label: "Find a sponsor" },
  { href: "/self-petition", label: "Self-petition (EB-1A, NIW)" },
  { href: "/visa-bulletin/family", label: "Family-based" },
  { href: "/immigration-courts", label: "Immigration court" },
  { href: "/for-attorneys", label: "For professionals" },
] as const;
const SHARED = [
  { href: "/uscis-case-status", label: "Check a USCIS receipt" },
  { href: "/uscis-receipt-blocks", label: "Every receipt block" },
  { href: "/after-perm", label: "The steps after PERM" },
  { href: "/green-card-timelines", label: "People's own timelines" },
  { href: OVERVIEW.href, label: "Every figure and calculator" },
] as const;

function RoadStop({ card, n }: { card: BandCard; n: number }) {
  const stop = STOP[card.key] ?? { name: card.h.label, Icon: ChartLineUpIcon };
  const { Icon } = stop;
  return (
    <li className="relative flex min-w-0 flex-col gap-2 border-2 border-foreground bg-card p-3 sm:p-4 transition-shadow hover:shadow-hard-sm focus-within:shadow-hard-sm">
      <span className="flex items-center gap-2">
        <span aria-hidden="true" className="flex size-8 shrink-0 items-center justify-center bg-foreground font-mono text-sm font-bold text-background">
          {n}
        </span>{" "}
        <Icon aria-hidden="true" weight="bold" className="size-5 text-data-info-ink" />{" "}
        <span className="font-heading text-lg font-bold leading-tight">
          <KeepWhole>{stop.name}</KeepWhole>
        </span>
      </span>{" "}
      <span className="font-mono text-xl font-bold tabular-nums leading-tight sm:text-2xl">{card.h.value}</span>{" "}
      <span className="text-sm leading-snug">
        <KeepWhole>{card.h.label}</KeepWhole>
      </span>{" "}
      <span className="text-sm text-soft">
        <KeepWhole>{card.h.when}</KeepWhole>
      </span>{" "}
      {/* Whose figure it is, in words: the agency's own, or our daily count of its records (the information blue). */}
      <span
        className={cn(
          "self-start px-1.5 py-0.5 text-xs font-semibold",
          card.h.kind === "official" ? "border-2 border-border text-soft" : "bg-soft-info text-data-info-ink",
        )}
      >
        {card.h.kind === "official" ? "The agency's figure" : "Our daily count"}
      </span>{" "}
      {/* The whole stop opens its page: the link's box covers the card, its words name where it goes. */}
      <Link
        href={card.h.href}
        className="link mt-auto inline-flex min-h-11 items-center gap-1 text-sm font-semibold after:absolute after:inset-0 after:content-['']"
      >
        <KeepWhole>{`${stop.name} page`}</KeepWhole>
        <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0" />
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
          Tap your step. Each one shows its newest figure, dated, and opens its own page.
        </p>{" "}
        {/* The road's order is the information: numbered stops, in rows of four on a wide screen and two on a phone. */}
        <ol className="mt-8 grid grid-cols-2 gap-2 [&>*]:min-w-0 sm:gap-3 lg:grid-cols-4">
          {cards.map((c, i) => (
            <RoadStop key={c.key} card={c} n={i + 1} />
          ))}
        </ol>{" "}
        <div className="mt-8 grid grid-cols-1 gap-6 [&>*]:min-w-0 lg:grid-cols-2">
          <nav aria-labelledby="home-beside-h">
            <h3 id="home-beside-h" className="font-heading text-lg font-bold">
              Beside the road
            </h3>{" "}
            <ul className="mt-3 flex flex-wrap gap-2">
              {BESIDE.map((b) => (
                <li key={b.href}>
                  <Link href={b.href} className="inline-flex min-h-11 items-center border-2 border-foreground bg-card px-3 text-sm font-semibold hover:bg-tint">
                    <KeepWhole>{b.label}</KeepWhole>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>{" "}
          <nav aria-labelledby="home-shared-h">
            <h3 id="home-shared-h" className="font-heading text-lg font-bold">
              Along the way
            </h3>{" "}
            <ul className="mt-3 flex flex-wrap gap-2">
              {SHARED.map((b) => (
                <li key={b.href}>
                  <Link href={b.href} className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-sm font-semibold hover:bg-tint">
                    <KeepWhole>{b.label}</KeepWhole>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>
    </section>
  );
}
