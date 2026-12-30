import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { BellRingingIcon, CalendarCheckIcon, PathIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { ExplainerFilm } from "@/components/home/ExplainerFilm";
import { PhonePart } from "@/components/ui/phone-part";
import { DoesList } from "@/components/home/WhatItDoes";
import { KeepWhole } from "@/components/ui/keep-whole";
import { ABOUT_TWO_HALVES } from "@/lib/constants/about";
import { FILM_WAITING } from "@/lib/constants/films";
import { cn } from "@/lib/utils";
import { SECTION_TITLE } from "@/lib/pageTitle";

const GIVES = [
  { icon: BellRingingIcon, text: "An email the day DOL or USCIS moves your case", tile: "bg-foreground text-background" },
  { icon: CalendarCheckIcon, text: "When your next step is likely", tile: "bg-data-info text-white" },
  { icon: PathIcon, text: "Every step, from the wage request to the card", tile: "bg-foreground text-background" },
  { icon: UsersThreeIcon, text: "Your spouse and children, each on their own road", tile: "bg-foreground text-background" },
] as const;

/** What anyone waiting can do without an account. */
const WAITING_ITEMS: readonly string[] = [
  "Look up any Labor Department case or USCIS receipt, pending ones included",
  "See how many cases are ahead of yours and when you could hear",
  "Get an email when your case moves, DOL reaches your month or the visa bulletin changes",
  "See how the USCIS receipts next to yours are moving, and how long each consulate takes",
  "Paste your USCIS account page and we'll explain its quiet updates",
  "Read how long each step took people who shared their timelines",
  "Search every filing by employer, law firm, state and job",
  "Check processing times, wages, denial rates and the visa bulletin, from the government's own files",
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
        <div className="lg:self-end lg:[grid-area:head]">
          <h2 id="home-your-road-h" className={SECTION_TITLE}>
            Stop checking your case every day
          </h2>{" "}
          <p className="mt-2 max-w-xl text-base leading-relaxed text-soft">
            Add it once to a free account. We watch DOL and USCIS for you, and your whole green card is in one place.
          </p>
        </div>{" "}
        <div className="lg:self-center lg:[grid-area:picture]">
          <GreenCardCollage />
          <p className="mt-3 text-sm text-soft">A made-up case with made-up figures. Yours shows your own steps and dates.</p>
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
              <IntentLink href="/login" className="link inline-flex min-h-11 items-center">
                Sign in
              </IntentLink>
            </p>
          </div>
        </div>{" "}
        <div className="mt-6 border-t-2 border-border pt-8 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-10 lg:[grid-area:film] [&>*]:min-w-0">
          <ExplainerFilm film={FILM_WAITING} />{" "}
          <div className="mt-6 lg:mt-0">
            <PhonePart title="No account? You can still do all this">
              <h3 className="mb-4 font-heading text-xl font-bold max-sm:hidden">No account? You can still do all this</h3>{" "}
              <DoesList items={WAITING_ITEMS} lede={ABOUT_TWO_HALVES.waiting} foldLede />
            </PhonePart>
          </div>
        </div>
      </div>
    </section>
  );
}
