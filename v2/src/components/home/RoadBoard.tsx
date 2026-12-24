import { Fragment } from "react";
import Link from "next/link";
import {
  AirplaneTiltIcon,
  BriefcaseIcon,
  CalendarDotsIcon,
  CaretRightIcon,
  CurrencyDollarIcon,
  FileTextIcon,
  IdentificationCardIcon,
  PulseIcon,
  SealCheckIcon,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { Sparkline } from "@/components/data/Sparkline";
import { KeepWhole } from "@/components/ui/keep-whole";
import type { OfficialHeadline } from "@/lib/db/officialHeadlines";
import { readTrend } from "@/lib/figureTrend";
import { STOP } from "@/lib/roadStops";
import { answerOf } from "@/lib/stepAnswer";
import { cn } from "@/lib/utils";
import { MONTH_NAMES } from "@convex/lib/months";

/**
 * The road as one board: a row for each step, its mark, its name and question on the left, the answer, its line and
 * which way it moved on the right. The whole row opens the step's page. One object with rules between its rows, never a
 * card each: eight dark cards down a page read as eight things of the same weight, and took nine phone screens.
 */
const MARK: Record<string, { Icon: Icon; tile: string }> = {
  h1b: { Icon: BriefcaseIcon, tile: "bg-foreground text-background" },
  pwd: { Icon: CurrencyDollarIcon, tile: "bg-stage-pwd text-white" },
  perm: { Icon: SealCheckIcon, tile: "bg-stage-eta9089 text-black" },
  i140: { Icon: FileTextIcon, tile: "bg-stage-i140 text-white" },
  bulletin: { Icon: CalendarDotsIcon, tile: "bg-foreground text-background" },
  i485: { Icon: IdentificationCardIcon, tile: "bg-stage-i485 text-white" },
  consular: { Icon: AirplaneTiltIcon, tile: "bg-stage-consular text-white" },
  "uscis-day": { Icon: PulseIcon, tile: "bg-foreground text-background" },
};

const LONG_MONTH = new RegExp(`\\b(${MONTH_NAMES.join("|")})\\b`, "g");
/** "Checked December 23, 2026" as a row's small print: "Dec 23, 2026". What isn't a plain day keeps its words ("quarter ended Sep 30, 2026"). */
const shortWhen = (when: string) =>
  when
    .replace(/^(Checked|Updated) /, "")
    .replace(/^(Quarter|End) /, (w) => w.toLowerCase())
    .replace(LONG_MONTH, (m) => m.slice(0, 3));

// The trend's words on paper, coloured by what the move means for someone waiting.
const TONE = { good: "text-data-good-ink", bad: "text-data-bad-ink", neutral: "text-soft" } as const;

export interface RoadCard {
  key: string;
  h: OfficialHeadline;
}

export function RoadBoard({ cards, className }: { cards: readonly RoadCard[]; className?: string }) {
  if (cards.length === 0) return null;
  return (
    <ol
      className={cn("object grid grid-cols-1 bg-card lg:grid-flow-col lg:grid-cols-2 lg:grid-rows-[repeat(var(--rows),auto)]", className)}
      style={{ "--rows": Math.ceil(cards.length / 2) } as React.CSSProperties}
    >
      {cards.map((c, i) => (
        <Fragment key={c.key}>
          <RoadRow card={c} at={i} half={Math.ceil(cards.length / 2)} last={i === cards.length - 1} />{" "}
        </Fragment>
      ))}
    </ol>
  );
}

function RoadRow({ card, at, half, last }: { card: RoadCard; at: number; half: number; last: boolean }) {
  const stop = STOP[card.key] ?? { name: card.h.label, question: "" };
  const mark = MARK[card.key] ?? { Icon: FileTextIcon, tile: "bg-foreground text-background" };
  const answer = answerOf(card.key, card.h);
  const moved = answer.trend ? readTrend(answer.trend) : null;
  // "12 of 15 moved forward": the count is the figure, its words sit small under it.
  const [, figure = answer.value, tail] = /^([\d,.]+ of [\d,.]+) (.+)$/.exec(answer.value) ?? [];
  const whose = card.h.kind === "official" ? "the agency's figure" : "our count";
  return (
    <li
      className={cn(
        "min-w-0 border-border",
        !last && "border-b-2",
        // Two columns read down then across: the left one keeps a rule on its right, and neither ends on a rule.
        at === half - 1 && "lg:border-b-0",
        at < half && "lg:border-r-2",
      )}
    >
      <Link
        href={card.h.href}
        className="group grid h-full grid-cols-[2.5rem_minmax(0,1fr)_auto] items-start gap-x-3 px-3 py-4 outline-offset-[-3px] hover:bg-tint sm:px-5 lg:grid-cols-[2.75rem_minmax(0,1fr)_auto_1.25rem] lg:gap-x-4 lg:py-5"
      >
        <span aria-hidden="true" className={cn("row-span-3 grid size-10 place-items-center border-2 border-foreground lg:size-11", mark.tile)}>
          <mark.Icon weight="bold" className="size-5 lg:size-6" />
        </span>{" "}
        <span className="self-center font-heading text-lg font-bold leading-tight group-hover:underline lg:text-xl">
          <KeepWhole>{stop.name}</KeepWhole>
        </span>{" "}
        <span className="max-w-[9rem] text-right font-mono text-xl font-bold leading-tight tabular-nums lg:max-w-none lg:text-2xl">
          {figure}
          {tail ? <span className="block font-sans text-sm font-semibold">{tail}</span> : null}
        </span>{" "}
        {/* The words run the row's whole width under the name and the figure, so a row stays short. */}
        <span className="col-span-2 col-start-2 mt-1 text-sm leading-snug text-soft">
          <KeepWhole>{answer.label}</KeepWhole>{" "}
          <span className="text-muted-foreground">
            <KeepWhole>{`(${shortWhen(card.h.when)}, ${whose})`}</KeepWhole>
          </span>
        </span>{" "}
        {answer.trend && moved ? (
          <span className="col-span-2 col-start-2 mt-2 flex items-center gap-3">
            <Sparkline points={answer.trend.points} tone={moved.tone} className="h-6 w-20 shrink-0 lg:h-8 lg:w-32" />{" "}
            <span className={cn("text-sm font-semibold leading-snug", TONE[moved.tone])}>{moved.text}</span>
          </span>
        ) : null}{" "}
        <CaretRightIcon aria-hidden="true" weight="bold" className="mt-1 hidden size-5 lg:col-start-4 lg:row-start-1 lg:block" />
      </Link>
    </li>
  );
}
