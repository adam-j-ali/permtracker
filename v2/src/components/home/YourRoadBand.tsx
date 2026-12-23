import Link from "next/link";
import { BellRingingIcon, CalendarCheckIcon, PathIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { GreenCardCollage } from "@/components/greenCard/GreenCardCollage";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { ExplainerFilm } from "@/components/home/ExplainerFilm";
import { WhatItDoes } from "@/components/home/WhatItDoes";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { SpotPicture } from "@/components/ui/spot-picture";
import { ABOUT_TWO_HALVES } from "@/lib/constants/about";
import { FILM_WAITING } from "@/lib/constants/films";
import { cn } from "@/lib/utils";

const GIVES = [
  { icon: PathIcon, text: "Your whole road in one place, from the wage request to the card, with what moved since you last looked.", tile: "bg-foreground text-background" },
  { icon: CalendarCheckIcon, text: "When each next step is likely, from the agencies' own times and people's reports.", tile: "bg-data-info text-white" },
  { icon: BellRingingIcon, text: "An email the day DOL or USCIS moves your case. Paste your USCIS account and its quiet updates are read for you too.", tile: "bg-foreground text-background" },
  { icon: UsersThreeIcon, text: "Your spouse and children too, each on their own road, together in one household.", tile: "bg-foreground text-background" },
] as const;

/** What anyone waiting can do, account or not. */
const WAITING_ITEMS: readonly string[] = [
  "Look up any PERM, wage request, LCA, H-2A or H-2B number, pending ones included, and any USCIS receipt",
  "See where DOL's queue stands and when yours could be decided",
  "Free email alerts when your case or receipt moves, DOL reaches your month or the bulletin moves",
  "Watch the USCIS cases filed beside yours move, and each consulate's wait",
  "Read the green card timelines people share, step by step",
  "A free account that follows your own green card, family-based and asylum cases included",
  "Search every filing by employer, law firm, worksite state and occupation, and look up a job's SOC code",
  "Processing times, wages, denial rates and the visa bulletin, from the government's own files",
];

/**
 * What a free account gives someone waiting on their own green card, right after the homepage's first screen: three
 * plain lines, the button (sign-up opens on the waiting side), and a picture of "Your green card" drawn from its
 * sample case (GreenCardCollage), labelled as an example. Under it, the waiting side's film, what a lookup gives
 * without an account, and its two doors.
 */
export function YourRoadBand() {
  return (
    <section aria-labelledby="home-your-road-h" className="border-b-3 border-border bg-tint">
      <div className={`mx-auto ${HOME_WIDTH} grid grid-cols-1 items-center gap-10 px-4 py-12 [&>*]:min-w-0 sm:px-8 sm:py-16 lg:grid-cols-[1fr_1.1fr]`}>
        <div>
          <h2 id="home-your-road-h" className="font-heading text-2xl font-bold sm:text-3xl">
            Track your whole green card
          </h2>{" "}
          <ul className="mt-6 space-y-4">
            {GIVES.map((g) => {
              const Icon = g.icon;
              return (
                <li key={g.text} className="flex items-start gap-3 text-lg">
                  {/* Lime is the action alone (the button below): the tiles are ink, the timing one the blue of information. */}
                  <span className={cn("flex size-10 shrink-0 items-center justify-center border-2 border-foreground", g.tile)}>
                    <Icon aria-hidden="true" weight="bold" className="size-5" />
                  </span>{" "}
                  <span className="pt-1.5">
                    <KeepWhole>{g.text}</KeepWhole>
                  </span>
                </li>
              );
            })}
          </ul>{" "}
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link href="/signup?side=waiting" className={cn(buttonVariants({ size: "lg" }), "min-h-11")}>
              Make a free account
            </Link>{" "}
            <Link href="/login" className="link inline-flex min-h-11 items-center text-base">
              Sign in
            </Link>
          </div>
        </div>{" "}
        <div>
          <GreenCardCollage />
          <p className="mt-4 text-sm text-soft">An example case. Yours shows your own steps and dates.</p>
        </div>{" "}
        {/* The rest of the waiting side: the film, what a lookup gives without an account, and its two doors. */}
        <div className="border-t-2 border-border pt-10 lg:col-span-2 lg:grid lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-10 [&>*]:min-w-0">
          <ExplainerFilm film={FILM_WAITING} />{" "}
          <div className="mt-8 lg:mt-0">
            <div className="flex items-center gap-4">
              <SpotPicture name="home-waiting" alt="" className="w-24 shrink-0 sm:w-28" />{" "}
              <h3 className="font-heading text-xl font-bold">{keepWhole("For the person waiting on a green card")}</h3>
            </div>{" "}
            <WhatItDoes items={WAITING_ITEMS} lede={ABOUT_TWO_HALVES.waiting} />{" "}
            <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-center">
              <Link href="/perm-case-status" className={buttonVariants({ variant: "outline", size: "lg" })}>
                Check my case
              </Link>{" "}
              <Link href="/perm-queue" className="link inline-flex min-h-11 items-center">
                <KeepWhole>PERM backlog</KeepWhole>
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
