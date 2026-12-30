import { IntentLink } from "@/components/ui/intent-link";

import { ABOUT_TWO_HALVES } from "@/lib/constants/about";
import { FILM_ATTORNEYS } from "@/lib/constants/films";

import { ExplainerFilm } from "./ExplainerFilm";
import { WhatItDoes } from "./WhatItDoes";
import { buttonVariants } from "@/components/ui/button";
import { BoldPicture } from "@/components/ui/bold-picture";
import { HOME_WIDTH } from "./homeWidth";
import { keepWhole } from "@/components/ui/keep-whole";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * The professionals' band. The homepage is the front door of the person waiting on a case, so the other side gets one
 * band, its own H2 and one link; the deadline app's pages are on /for-attorneys.
 *
 * The H2 keeps its own weight beside the waiting side's ("Stop checking your case every day"): answer engines aggregate a
 * page's H2s into "what this product is", so neither side reads as the whole of it.
 * Film first, the list folded, every word in the HTML; `about-surfaces.test.ts` holds the shared description here.
 *
 * Plain server-rendered markup: no Motion wrapper, so the text is in the
 * prerendered HTML for every crawler and every reader before hydration.
 */

const ITEMS: readonly string[] = [
  "Every deadline computed per case under 20 CFR 656",
  "A SOC code beside each position title, with a starting job description from O*NET",
  "Change one date and every date after it recalculates",
  "Reminders by email and push, calendar sync and a weekly case summary",
  "Wage expiration, recruitment clocks, the ETA 9089 window, audit and RFI responses, the I-140 cutoff",
  "Import cases from an Excel, CSV or JSON file, export to CSV or JSON any time, an AI assistant over your caseload",
  "Client data encrypted at rest and isolated per account, sessions that end after 30 minutes idle, and a privacy mask for screen sharing",
];

export function AudienceBlocks() {
  return (
    <section
      id="who-it-is-for"
      aria-labelledby="who-it-is-for-heading"
      // A dark field, the page's one change of colour: the .dark scope gives
      // everything inside the dark theme's tokens, in both themes.
      className="dark bg-[#161616] py-12 text-foreground sm:py-16"
    >
      <div className={`mx-auto grid ${HOME_WIDTH} grid-cols-1 items-center gap-8 px-4 sm:px-8 lg:grid-cols-2 lg:gap-10 [&>*]:min-w-0`}>
        <div>
          <BoldPicture name="practice" framed className="w-32 sm:w-40" />{" "}
          <h2 id="who-it-is-for-heading" className={`mt-4 ${SECTION_TITLE}`}>
            {keepWhole("For attorneys, paralegals and HR teams")}
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base text-soft">Put in a case&apos;s dates once and every PERM deadline is worked out, with a reminder before each. It&apos;s free.</p>{" "}
          {/* The page's one lime action is the case box above; this is the next door, so it's an outline button. */}
          <IntentLink href="/for-attorneys" className={buttonVariants({ variant: "outline", size: "lg", className: "mt-5" })}>
            How the software works
          </IntentLink>
        </div>{" "}
        <div>
          <ExplainerFilm film={FILM_ATTORNEYS} />{" "}
          <WhatItDoes items={ITEMS} lede={ABOUT_TWO_HALVES.practice} />
        </div>
      </div>
    </section>
  );
}
