/**
 * /border-wait-times: CBP's wait at every land crossing on the Canadian and Mexican borders, searchable, each linking
 * its own page. The figures and the sentence that states them are src/lib/borderWaits.ts.
 */
import type { Metadata } from "next";

import { CrossingList, type CrossingRow } from "@/components/border/CrossingList";
import { PendingCaseCrossing } from "@/components/border/PendingCaseCrossing";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { NextTool } from "@/components/tools/NextTool";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { PagePicture } from "@/components/ui/page-picture";
import { IntentLink } from "@/components/ui/intent-link";
import { AnswerShare } from "@/components/updates/AnswerShare";
import {
  BORDER_WAITS_PATH,
  BORDER_WORDS,
  CROSSINGS,
  crossingHref,
  indexAnswer,
  laneSays,
} from "@/lib/borderWaits";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getBorderNow } from "@/lib/db/borderWaits";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";

/** How many of the longest car waits are drawn above the table. */
const LONGEST_SHOWN = 10;

// CBP posts by the hour; the reader runs every 15 minutes.
export const revalidate = 900;

const TITLE = "Border Wait Times at US Land Crossings";
const DESCRIPTION =
  "CBP's latest wait at every US land crossing with Canada and Mexico, by lane, with the usual wait by hour and the hour CBP read it.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: BORDER_WAITS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: BORDER_WAITS_PATH },
  },
  "border-wait-times",
);

export default async function BorderWaitTimesPage() {
  const { lanes } = await getBorderNow();
  const now = new Date();
  const answer = indexAnswer(lanes, now);
  const rows: CrossingRow[] = CROSSINGS.map((c) => {
    const cell = (key: string) => laneSays(lanes.get(c.slug)?.find((l) => l.lane === key), c.tz, now);
    return {
      name: c.name,
      href: crossingHref(c.slug),
      place: `${c.city}, ${c.state} to ${c.across}, ${BORDER_WORDS[c.border]}`,
      border: BORDER_WORDS[c.border],
      car: cell("car"),
      walk: cell("walk"),
      truck: cell("truck"),
    };
  }).sort((a, b) => (b.car.minutes ?? -1) - (a.car.minutes ?? -1) || a.name.localeCompare(b.name));
  // The rows are already longest first.
  const longest = rows.filter((r) => (r.car.minutes ?? 0) > 0).slice(0, LONGEST_SHOWN);
  const newest = [...lanes.values()].flat().map((l) => l.readAt ?? "").sort().pop();
  const dataset = datasetSchemaFor(SITE_URL, ["border-waits"], {
    name: "US land border wait times",
    description: DESCRIPTION,
    url: `${SITE_URL}${BORDER_WAITS_PATH}`,
    ...(newest ? { dateModified: newest.slice(0, 10) } : {}),
    variableMeasured: ["Wait in minutes by lane", "Lanes open", "Usual wait by weekday and hour"],
  });
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 pb-20 pt-10 sm:px-6 sm:pt-14">
      <CrumbData path={BORDER_WAITS_PATH} name="Border wait times" />
      <JsonLdScript schema={dataset} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>Border wait times</h1>{" "}
        <p className="mt-4 text-lg leading-relaxed" data-answer="">
          {answer}
        </p>{" "}
        <AnswerShare line={answer} path={BORDER_WAITS_PATH} />{" "}
        <NextTool href="#pending-case">Crossing with a case pending</NextTool>
      </header>{" "}
      {longest.length > 0 ? (
        <section className="mt-8 max-w-3xl" aria-labelledby="longest-h">
          <h2 id="longest-h" className={SECTION_TITLE}>
            Longest car waits now
          </h2>{" "}
          <BarRows
            className="mt-4"
            inline
            label="The longest car waits at land crossings"
            rows={longest.map((r) => ({
              key: r.href,
              label: (
                <IntentLink href={r.href} className="link">
                  {r.name}
                </IntentLink>
              ),
              sub: r.car.at,
              value: r.car.minutes,
              text: r.car.words,
              tone: "info",
              href: r.href,
            }))}
          />
        </section>
      ) : null}{" "}
      <div className="mt-8">
        <CrossingList rows={rows} />
        <p className="mt-3 text-sm text-soft">
          These are CBP&apos;s own figures, posted by the hour. Each shows the hour CBP read it. A lane CBP hasn&apos;t updated shows no figure, never a zero.
        </p>
      </div>{" "}
      <PendingCaseCrossing />{" "}
      <ToolPageFooter
        currentHref={BORDER_WAITS_PATH}
        reading={[
          { href: "/airport-wait-times", label: "Flying in", note: "passport control waits at US airports" },
          { href: "/border-encounters", label: "Border encounters", note: "CBP's counts of encounters by month" },
          { href: "/guides/automatic-visa-revalidation", label: "Automatic visa revalidation", note: "a short trip on an expired visa" },
          { href: "/guides/travel-while-i-485-is-pending", label: "Travel with an I-485 pending", note: "advance parole and its exceptions" },
        ]}
      />{" "}
      <DataProvenance datasets={["border-waits"]} />
    </div>
  );
}
