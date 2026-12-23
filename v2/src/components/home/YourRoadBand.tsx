import Link from "next/link";
import { BellRingingIcon, CalendarCheckIcon, PathIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { ExplainerFilm } from "@/components/home/ExplainerFilm";
import { PhonePart } from "@/components/ui/phone-part";
import { DoesList } from "@/components/home/WhatItDoes";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ABOUT_TWO_HALVES } from "@/lib/constants/about";
import { FILM_WAITING } from "@/lib/constants/films";
import { cn } from "@/lib/utils";

const GIVES = [
  { icon: PathIcon, text: "Your whole road, from the wage request to the card", tile: "bg-foreground text-background" },
  { icon: CalendarCheckIcon, text: "When each next step is likely", tile: "bg-data-info text-white" },
  { icon: BellRingingIcon, text: "An email the day DOL or USCIS moves your case", tile: "bg-foreground text-background" },
  { icon: UsersThreeIcon, text: "Your spouse and children, each on their own road", tile: "bg-foreground text-background" },
] as const;

/** What anyone waiting can do, account or not. */
const WAITING_ITEMS: readonly string[] = [
  "Look up any PERM, wage request, LCA, H-2A or H-2B number, pending ones included, and any USCIS receipt",
  "See where DOL's queue stands and when yours could be decided",
  "Free email alerts when your case or receipt moves, DOL reaches your month or the bulletin moves",
  "Watch the USCIS cases filed beside yours move, and each consulate's wait",
  "Read the green card timelines people share, step by step",
  "A free account that follows your own green card, family-based and asylum cases included, with what moved since you last looked",
  "Paste your USCIS account and its quiet updates are read for you too",
  "Search every filing by employer, law firm, worksite state and occupation, and look up a job's SOC code",
  "Processing times, wages, denial rates and the visa bulletin, from the government's own files",
];

/**
 * What a free account gives someone waiting on their own green card: the picture first ("Your green card" drawn from its
 * sample case, labelled as an example), four short lines, the one button (sign-up opens on the waiting side). Under it
 * the waiting side's film, with everything a visitor can do without an account folded beside it.
 */
export function YourRoadBand() {
  return (
    <section aria-labelledby="home-your-road-h" className="border-b-3 border-border bg-tint">
      <div
        className={`mx-auto ${HOME_WIDTH} grid grid-cols-1 gap-x-12 gap-y-6 px-4 py-12 [&>*]:min-w-0 sm:px-8 sm:py-16 lg:grid-cols-[1fr_1.1fr] lg:[grid-template-areas:'head_picture'_'gives_picture'_'film_film']`}
      >
        <h2 id="home-your-road-h" className="font-heading text-2xl font-bold sm:text-3xl lg:self-end lg:[grid-area:head]">
          Track your whole green card
        </h2>{" "}
        <div className="lg:self-center lg:[grid-area:picture]">
          <GreenCardCollage />
          <p className="mt-3 text-sm text-soft">An example case. Yours shows your own steps and dates.</p>
        </div>{" "}
        <div className="lg:[grid-area:gives]">
          <ul className="space-y-3">
            {GIVES.map((g) => {
              const Icon = g.icon;
              return (
                <li key={g.text} className="flex items-center gap-3 text-base font-semibold leading-snug sm:text-lg">
                  {/* Lime is the action alone (the button below): the tiles are ink, the timing one the blue of information. */}
                  <span className={cn("flex size-10 shrink-0 items-center justify-center border-2 border-foreground", g.tile)}>
                    <Icon aria-hidden="true" weight="bold" className="size-5" />
                  </span>{" "}
                  <span>
                    <KeepWhole>{g.text}</KeepWhole>
                  </span>
                </li>
              );
            })}
          </ul>{" "}
          <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link href="/signup?side=waiting" className={cn(buttonVariants({ size: "lg" }), "min-h-11 max-sm:w-full")}>
              Make a free account
            </Link>{" "}
            <p className="text-base">
              Have one?{" "}
              <Link href="/login" className="link inline-flex min-h-11 items-center">
                Sign in
              </Link>
            </p>
          </div>
        </div>{" "}
        <div className="mt-6 border-t-2 border-border pt-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-10 lg:[grid-area:film] [&>*]:min-w-0">
          <ExplainerFilm film={FILM_WAITING} />{" "}
          <div className="mt-6 lg:mt-0">
            <PhonePart title="No account? You can still do all of this">
              <h3 className="mb-4 font-heading text-xl font-bold max-sm:hidden">No account? You can still do all of this</h3>{" "}
              <DoesList items={WAITING_ITEMS} lede={ABOUT_TWO_HALVES.waiting} />
            </PhonePart>
          </div>
        </div>
      </div>
    </section>
  );
}
