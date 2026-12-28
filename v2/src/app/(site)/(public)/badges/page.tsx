import type { Metadata } from "next";
import Link from "next/link";

import { BadgeCatalogue, type BadgeRow } from "@/components/badges/BadgeCatalogue";
import { EmbedGallery } from "@/components/badges/EmbedGallery";
import { BADGE_DEFS, BADGE_THEMES, badgeSpec } from "@/lib/badge";
import { getBadgeData } from "@/lib/badgeData";
import { renderBadge, renderUnavailable } from "@/lib/badgeRender";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { MoreText } from "@/components/data/MoreText";
import { SITE_URL } from "@/lib/constants/site";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * The badge catalogue.
 *
 * A badge is a claim rendered on somebody else's page, where there is no room
 * for a caveat and no way to add one later. So every one carries a figure a
 * federal source published or a count of the records this site holds, with the
 * date it was true for and the name of who published it drawn into the image.
 * None of them carries an estimate; the estimator's record lives on the
 * scorecard, where its margin of error can sit beside it.
 *
 * THE PAGE IS A SPECIMEN SHEET. A search and three shared controls come
 * first, then a live wall of every badge at its real size, then the catalogue
 * grouped by where the number comes from, DOL, USCIS, State, then the record.
 *
 * ONE READ FOR THE WHOLE PAGE. `getBadgeData()` is `cache()`d and every badge,
 * in every shape and both themes, is rendered from it with the same functions
 * the SVG route uses. The previews cannot drift from what the route serves and
 * roughly 200 rendered variants cost no extra queries.
 */

const TITLE = "PERM and Visa Bulletin Badges";
const DESCRIPTION =
  "SVG badges with DOL, USCIS and State figures and our record counts: queue months, decision days, bulletin cutoffs and backlogs. Rebuilt daily.";
const PATH = "/badges";
const ORIGIN = SITE_URL;

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/badges" },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "badges");

// The badges are rebuilt daily; the page that shows them should not be staler
// than they are.
export const revalidate = 86400;

export default async function BadgesPage() {
  const data = await getBadgeData();

  const rows: BadgeRow[] = BADGE_DEFS.filter((def) => !def.optional || badgeSpec(def.id, data)).map((def) => {
    const spec = badgeSpec(def.id, data);
    const variants = def.styles.flatMap((style) =>
      BADGE_THEMES.map((theme) => ({
        style,
        theme,
        path: `${def.id}.${style}.${theme}`,
        svg: spec ? renderBadge(spec, style, theme) : renderUnavailable(def.id, style, theme),
      })),
    );
    return {
      kind: def.id,
      group: def.group,
      label: def.label,
      meaning: spec?.meaning ?? def.meaning,
      href: def.href,
      unavailable: spec === null,
      stopped: Boolean(def.stopped) && spec === null,
      variants,
      styles: [...def.styles],
    };
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header className="max-w-2xl">
        <PagePicture name="certificate" />{" "}
        <h1 className={PAGE_TITLE}>Badges</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          {rows.length} live federal figures you can paste anywhere. Each updates itself and names its source
          and date.
        </p>
      </header>

      <BadgeCatalogue rows={rows} origin={ORIGIN} />

      <EmbedGallery origin={ORIGIN} />

      <section className="mt-12 max-w-3xl">
        <h2 className={SECTION_TITLE}>What a badge won&apos;t do</h2>{" "}
        <MoreText gist={"Each badge prints a figure an agency published or a count we hold, with its publisher and date drawn in."} className="mt-3">
          <p className="text-base leading-relaxed text-soft">
            It won&apos;t predict anything. Every figure is one a federal agency printed or a count PERM Tracker holds, from
            federal files, USCIS&apos;s case status pages or people&apos;s own reports. Each badge draws the publisher and the date into the image, because a number on a page
            that isn&apos;t ours has to say where it came from. On a day nothing was published for a figure, that badge
            says so and never shows yesterday&apos;s. That&apos;s the only safe behaviour on a page nobody is watching.
          </p>
        </MoreText>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          The estimator&apos;s own accuracy is kept on{" "}
          <Link href="/estimate-scorecard" className="link">
            the scorecard
          </Link>{" "}
          and stays off the badges on purpose: a number with a margin of error needs the margin next to it, and a badge
          has nowhere to put one.
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          Hot-linking is fine and expected. Every variant is a static image cached for a day at the edge, so a badge on
          a busy page costs this site one read, however many people view it.
        </p>
      </section>
    </div>
  );
}
