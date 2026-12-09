import Link from "next/link";
import { BellRingingIcon, CalendarCheckIcon, PathIcon, UsersThreeIcon } from "@phosphor-icons/react/ssr";

import { buttonVariants } from "@/components/ui/button";
import { SiteImage } from "@/components/ui/site-image";
import { HOME_WIDTH } from "@/components/home/homeWidth";
import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

const GIVES = [
  { icon: PathIcon, text: "Your whole road in one place, from the wage request to the card, with what moved since you last looked.", tile: "bg-foreground text-background" },
  { icon: CalendarCheckIcon, text: "When each next step is likely, from the agencies' own times and people's reports.", tile: "bg-data-info text-white" },
  { icon: BellRingingIcon, text: "An email the day DOL or USCIS moves your case, your USCIS account's quiet updates too.", tile: "bg-foreground text-background" },
  { icon: UsersThreeIcon, text: "Your spouse and children too, each on their own road, together in one household.", tile: "bg-foreground text-background" },
] as const;

/**
 * What a free account gives someone waiting on their own green card, right after the homepage's first screen: three
 * plain lines, the button (sign-up opens on the waiting side), and a picture of "Your green card" from its sample
 * case, labelled as an example.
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
        <figure>
          <SiteImage
            src="/images/home/your-green-card.webp"
            width={1140}
            height={1320}
            sizes="(min-width: 1024px) 560px, 100vw"
            alt="An example of Your green card. The case is at step 6 of 7, the I-485, 210 days in. USCIS's posted time puts the decision between November 2026 and March 2027. 30% of its filing month is decided. Below that, the road runs from the wage request to the card, with the I-485 marked as where the case is."
            className="h-auto w-full border-2 border-foreground"
          />
          <figcaption className="mt-2 text-sm text-soft">An example case. Yours shows your own steps and dates.</figcaption>
        </figure>
      </div>
    </section>
  );
}
