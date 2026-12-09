import { Fragment } from "react";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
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

/** Each stop's name on the road, and the question people ask most about it, which its figure answers. */
export const STOP: Record<string, { name: string; question: string }> = {
  h1b: { name: "H-1B", question: "How long does USCIS take to decide an H-1B petition?" },
  pwd: { name: "Wage request", question: "How long is DOL taking to issue a wage determination?" },
  perm: { name: "PERM", question: "How long is a PERM case taking now?" },
  i140: { name: "I-140", question: "How long does USCIS take to decide an I-140?" },
  bulletin: { name: "Visa bulletin", question: "Did the employment dates move this month?" },
  i485: { name: "I-485", question: "How many employment I-485s is USCIS holding?" },
  consular: { name: "Consulate", question: "Are consulates scheduling employment interviews on time?" },
  "uscis-day": { name: "USCIS today", question: "How many USCIS cases moved on the newest day?" },
};

type Trend = NonNullable<OfficialHeadline["trend"]>;

/** A stop's figure as the answer to its question: PERM answers with its median wait, the wage request with DOL's. */
export function stopAnswer(card: BandCard): { value: string; label: string; trend?: Trend } {
  if (card.key === "perm" && card.h.wait) return card.h.wait;
  if (card.key === "pwd" && card.h.span) return { value: card.h.span.value, label: card.h.span.name, trend: card.h.trend };
  return { value: card.h.value, label: card.h.label, trend: card.h.trend };
}

/** How the trend moved, first point to last, in words and as good, bad or about the same for a person waiting. */
export function trendWords(t: Trend): { words: string; tone: "good" | "bad" | "flat" } {
  const first = t.points[0]!;
  const last = t.points.at(-1)!;
  // The span the line covers, said exactly: thirteen months is a year, nine quarters two years.
  const steps = t.points.length - 1;
  const months = t.per === "quarter" ? steps * 3 : steps;
  const span = months === 12 ? "a year" : months === 24 ? "two years" : `${months} months`;
  const change = first > 0 ? (last - first) / first : 0;
  if (Math.abs(change) < 0.02) return { words: `About the same as ${span} ago`, tone: "flat" };
  const pct = `${Math.round(Math.abs(change) * 100)}%`;
  const up = change > 0;
  const good = t.goodWhen === "down" ? !up : up;
  return { words: `${up ? "Up" : "Down"} ${pct} from ${span} ago`, tone: good ? "good" : "bad" };
}

// Colours measured against the ink panel in both themes (globals.css: --primary-on-ink, --data-bad-on-ink).
const TONE = { good: "text-primary-on-ink", bad: "text-data-bad-on-ink", flat: "opacity-80" } as const;

/** The trend as a small line, scaled to its own range; its meaning is said in words beside it. */
function Sparkline({ t, tone }: { t: Trend; tone: keyof typeof TONE }) {
  const lo = Math.min(...t.points);
  const hi = Math.max(...t.points);
  const span = hi - lo || 1;
  const step = 100 / Math.max(1, t.points.length - 1);
  const d = t.points.map((v, i) => `${(i * step).toFixed(1)},${(30 - ((v - lo) / span) * 26).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true" className={cn("h-8 w-full", TONE[tone])}>
      <polyline points={d} fill="none" stroke="currentColor" strokeWidth="2.5" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
    </svg>
  );
}

/** The roads beside the main one, named once in a sentence under it; every other page is in the menu and search. */
const BESIDE = [
  { href: "/self-petition", label: "self-petition" },
  { href: "/visa-bulletin/family", label: "family-based" },
  { href: "/immigration-courts", label: "immigration court" },
  { href: "/sponsor-finder", label: "finding a sponsor" },
] as const;

/**
 * One stop on the road: its name and its question on one side of the line, the answer on the other in an ink tile
 * that reads as a button, with its trend and its date. On a wide screen the stops alternate sides of a centred line;
 * on a phone the line runs down the left. The whole row opens the step's page.
 */
function RoadStop({ card, flip }: { card: BandCard; flip: boolean }) {
  const stop = STOP[card.key] ?? { name: card.h.label, question: "" };
  const answer = stopAnswer(card);
  const moved = answer.trend ? trendWords(answer.trend) : null;
  const whose = card.h.kind === "official" ? "the agency's figure" : "our daily count";
  return (
    <li>
      <Link
        href={card.h.href}
        className="group grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3 gap-y-3 py-5 outline-offset-4 md:grid-cols-[minmax(0,1fr)_2.25rem_minmax(0,1fr)] md:items-center md:gap-x-8"
      >
        {/* The stop's marker on the line: an ink square, filled with the action's lime while pointed at. */}
        <span
          aria-hidden="true"
          className="relative z-10 mt-2 size-4 self-start justify-self-center border-2 border-foreground bg-background transition-colors group-hover:bg-primary group-focus-visible:bg-primary md:col-start-2 md:row-start-1 md:mt-0 md:self-center"
        />
        <span className={cn("min-w-0 md:row-start-1", flip ? "md:col-start-3" : "md:col-start-1 md:text-right")}>
          <span className="block font-heading text-2xl font-bold leading-tight">
            <KeepWhole>{stop.name}</KeepWhole>
          </span>{" "}
          <span className="mt-1 block text-base leading-snug text-soft">
            <KeepWhole>{stop.question}</KeepWhole>
          </span>
        </span>{" "}
        {/* The answer, set as a button: ink, the hard shadow of an object, the arrow at its corner. */}
        <span
          className={cn(
            "col-start-2 flex w-full items-stretch border-2 border-foreground bg-foreground text-background shadow-hard-sm motion-safe:transition-transform motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:translate-x-0.5 md:row-start-1 md:max-w-sm",
            flip ? "md:col-start-1 md:justify-self-end" : "md:col-start-3",
          )}
        >
          <span className="min-w-0 flex-1 px-4 py-3">
            <span className="block font-mono text-3xl font-bold tabular-nums leading-none">{answer.value}</span>{" "}
            <span className="mt-2 block text-sm leading-snug opacity-90">
              <KeepWhole>{answer.label}</KeepWhole>
            </span>{" "}
            {answer.trend && moved ? (
              <span className="mt-2 grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-3">
                <Sparkline t={answer.trend} tone={moved.tone} />{" "}
                <span className={cn("text-sm font-semibold leading-snug", TONE[moved.tone])}>{moved.words}</span>
              </span>
            ) : null}{" "}
            <span className="mt-2 block text-xs leading-snug opacity-75">
              <KeepWhole>{`${card.h.when}, ${whose}`}</KeepWhole>
            </span>
          </span>{" "}
          <span className="flex w-11 shrink-0 items-center justify-center border-l-2 border-background/30 transition-colors group-hover:bg-primary group-hover:text-primary-foreground">
            <ArrowRightIcon aria-hidden="true" weight="bold" className="size-5" />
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
          Each step in the order a case meets it, with the answer to its biggest question. Tap yours for the rest.
        </p>{" "}
        {/* The road's order is the information: one line runs down through every stop's marker. */}
        <ol className="relative mt-8 before:absolute before:bottom-8 before:left-[0.8125rem] before:top-8 before:w-[3px] before:bg-foreground md:before:left-1/2 md:before:-translate-x-1/2">
          {cards.map((c, i) => (
            <RoadStop key={c.key} card={c} flip={i % 2 === 1} />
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
