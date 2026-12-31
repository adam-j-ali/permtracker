import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { CalendarBlankIcon, StudentIcon, SuitcaseIcon } from "@phosphor-icons/react/ssr";

import { ConsularReports } from "@/components/consular/ConsularReports";
import { HoldsAtPost } from "@/components/consular/HoldsAtPost";
import { WorkVisasAtPost } from "@/components/consular/WorkVisasAtPost";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import ShareButtons from "@/components/content/ShareButtons";
import { keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { workPostHeading } from "@/lib/consular/describe";
import { queryStatic } from "@/lib/convexStatic";
import type { WorkPost } from "@/lib/db/consularPosts";
import { getEveryPostReports, getPostReports } from "@/lib/db/reportedSummary";
import { getVisaHolds } from "@/lib/db/visaHolds";
import { getVisaWaits } from "@/lib/db/visaWaits";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { nextInterviewsAt, waitWords } from "@/lib/visaWaits";
import { theCountry, waitHrefForCountry } from "@/lib/visaWaitCountries";
import { countriesOf } from "@/lib/consular/postNamed";
import { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { PagePicture } from "@/components/ui/page-picture";

const ICON = { work: SuitcaseIcon, student: StudentIcon, visitor: CalendarBlankIcon } as const;

/**
 * A consulate State's immigrant visa tool never lists, because it issues none: the next interview State shows, how long
 * a 221(g) lasts there as people report it, the visas it issued, and the report form.
 */
export async function WorkPostPage({ post, revalidate }: { post: WorkPost; revalidate: number }) {
  const [waits, holds, reports, everyPost, extrasOpen, petitionOpen] = await Promise.all([
    getVisaWaits().catch(softFail("consular-posts/work.waits", null)),
    getVisaHolds().catch(softFail("consular-posts/work.holds", null)),
    getPostReports(post.slug).catch(softFail("consular-posts/work.reports", null)),
    getEveryPostReports().catch(softFail("consular-posts/work.overview", null)),
    queryStatic(api.consularReports.extrasOpen, {}, revalidate).catch(softFail("consular-posts/work.extrasOpen", false)),
    queryStatic(api.consularReports.petitionOpen, {}, revalidate).catch(softFail("consular-posts/work.petitionOpen", false)),
  ]);
  const path = `/consular-posts/${post.slug}`;
  const heading = workPostHeading(post.name);
  const reading = waits?.readings.at(-1) ?? null;
  const shown = nextInterviewsAt(waits?.newest ?? [], post.slug);
  const countryWaits = waitHrefForCountry(waits?.newest ?? [], countriesOf(post.slug)[0]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={post.name} />
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="globe" />{" "}
        <h1 className={PAGE_TITLE}>{heading}</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground">
          {keepWhole(
            `The consulate in ${post.name} handles visas such as H-1B, H-4, L-1, F-1 and B1/B2. It issues no immigrant visas, so a green card interview is held at another consulate.`,
          )}
        </p>{" "}
        <div className="mt-4">
          <ShareButtons title={heading} url={path} />
        </div>
      </header>

      {shown.length && reading ? (
        <FigureRow className="mt-8">
          {shown.map(({ id, label, cell }) => {
            const Icon = ICON[id];
            return (
              <Fragment key={id}>
                <Figure
                  kind="official"
                  icon={<Icon aria-hidden="true" weight="bold" className="size-4" />}
                  label={`Next ${label} interview`}
                  value={waitWords(cell)}
                  note={`State's table of ${longDate(reading)}`}
                />{" "}
              </Fragment>
            );
          })}
        </FigureRow>
      ) : null}

      {countryWaits ? (
        <p className="mt-3">
          <IntentLink href={countryWaits.href} className="link inline-flex min-h-11 items-center font-semibold">
            {`Visa wait times in ${theCountry(countryWaits.country)}`}
          </IntentLink>
        </p>
      ) : null}

      <HoldsAtPost holds={holds} post={post.slug} />

      <WorkVisasAtPost postKey={post.key} name={post.name} className="mt-12" />

      <ConsularReports
        name={post.name}
        post={post.slug}
        view={reports}
        all={everyPost?.all ?? null}
        extrasOpen={extrasOpen}
        petitionOpen={petitionOpen}
        immigrant={false}
        className="mt-12 border-t-2 border-border pt-10"
      />

      <ToolPageFooter
        currentHref={path}
        reading={[
          { href: "/221g-administrative-processing", label: "221(g) administrative processing", note: "how long it takes, and what to do" },
          { href: "/ceac-visa-status", label: "CEAC visa status", note: "what each word on State's status page means" },
          { href: "/visa-wait-times", label: "Visa interview waits", note: "the next appointment at every consulate" },
          { href: "/consular-posts", label: "Every consulate", note: "the ones that issue immigrant visas" },
        ]}
      />
      <DataProvenance datasets={["visa-wait-times", "niv-issuances"]} />
    </div>
  );
}
