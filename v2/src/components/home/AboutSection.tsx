import { IntentLink } from "@/components/ui/intent-link";

import { ABOUT_ONE_LINER, SABRINA } from "@/lib/constants/about";
import type { RecordFigure } from "@/lib/recordCounts";
import type { SiteReview } from "@/lib/reviews/senjaParse";
import type { RatingFields } from "@/lib/structuredData";

import { RecordStrip } from "./RecordStrip";
import { ReviewsLine } from "./ReviewsLine";
import { PhonePart } from "@/components/ui/phone-part";
import { HOME_WIDTH } from "./homeWidth";
import { SECTION_TITLE } from "@/lib/pageTitle";

/**
 * "About PERM Tracker", on the homepage, in plain server-rendered prose.
 *
 * The brand query "perm tracker" goes to the page that says plainly what the
 * name is; without this heading on the homepage it drifts to /faq. Wired to
 * the same facts as /about and the Organization schema. No animation wrapper
 * on purpose: a Motion `initial`
 * serializes as an inline `opacity:0` in the prerendered HTML, and this is the
 * one passage on the page that most needs to be readable before hydration.
 */
export function AboutSection({
  record = [],
  rating,
  reviews = [],
}: {
  record?: RecordFigure[];
  rating?: RatingFields;
  reviews?: SiteReview[];
}) {
  return (
    <section id="about" className="py-12 sm:py-16 border-b-3 border-border">
      {/* The founder line on its own, then what people say across the full width, then the ledger (owner, Oct 23
          2026: the reviews box beside the prose left an empty space above it and read awkwardly). */}
      <div className={`mx-auto ${HOME_WIDTH} px-4 sm:px-8`}>
        <div className="max-w-3xl">
          <h2 className={SECTION_TITLE}>About PERM Tracker</h2>{" "}
          {/* The definition is the hero's opening line; screen readers and
              crawlers get it here too, readers aren't shown it twice. */}
          <p className="sr-only">{ABOUT_ONE_LINER}</p>{" "}
          <p className="mt-4 text-base leading-relaxed text-soft sm:text-lg">
            PERM Tracker was founded by {SABRINA.name}, an immigration attorney. PERM Tracker isn&apos;t affiliated
            with any law firms, and nothing on the site constitutes legal advice.{" "}
            <IntentLink href="/about" className="link">
              More about us
            </IntentLink>
          </p>
        </div>{" "}
        <div className="mt-12">
          <ReviewsLine rating={rating} reviews={reviews} />
        </div>{" "}
        {/* Ten rows of counts: a phone folds them, and the fold's own title stands in for the ledger's band. */}
        <PhonePart title="Built on the government's own records" className="mt-12">
          <RecordStrip record={record} className="mt-0" foldedOnPhone />
        </PhonePart>{" "}
        <p className="mt-4 max-w-3xl text-base leading-relaxed text-soft">
          You can also ask Claude or ChatGPT with our data, for example &ldquo;Which PERM filing month is DOL reviewing
          now?&rdquo;{" "}
          <IntentLink href="/developers" className="link">
            Connect an assistant to our data
          </IntentLink>
        </p>
      </div>
    </section>
  );
}
