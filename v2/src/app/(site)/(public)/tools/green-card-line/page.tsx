import { ConsularPauseNote } from "@/components/consular/ConsularPauseNote";
import type { Metadata } from "next";

import { GreenCardLine } from "@/components/tools/GreenCardLine";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { FaqList } from "@/components/tools/FaqList";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { getFAQPageSchema } from "@/lib/structuredData";
import { DataProvenance } from "@/components/data/DataProvenance";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { getBulletinBoard } from "@/lib/db/bulletin";
import { getBulletinCheck } from "@/lib/db/bulletinCheck";
import { getLineSnapshot } from "@/lib/db/greenCardLine";
import { paceByLine } from "@/lib/perm";
import { softFail } from "@/lib/softRead";
import { StepBothSources } from "@/components/community/StepBothSources";
import { KeepWhole } from "@/components/ui/keep-whole";

/**
 * The whole employment-based line in front of one priority date: approved
 * petitions waiting for the bulletin, petitions still waiting for approval,
 * and applications already current and not yet finished. See
 * `src/lib/greenCardLine.ts` for the method and everything it leaves out.
 *
 * Placing approvals in the year USCIS RECEIVED them puts a 2023 priority
 * date a year or more ahead of where it sits, so this page moves each
 * approval back by the PERM time DOL's own decisions measure.
 */

const TITLE = "Green Card Line: People Ahead of Your Date";
const DESCRIPTION =
  "How many people stand ahead of your priority date in EB-2, EB-3 and EB-3 Other Workers, and what that means in years at last year's green card pace.";
const PATH = "/tools/green-card-line";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: {
    ...openGraphBase,
    title: `${TITLE} | PERM Tracker`,
    description: DESCRIPTION,
    url: PATH,
  },
}, "green-card-line");

// USCIS's I-485 inventory is monthly and the rest quarterly or yearly, so a
// day bounds staleness far below the data's own cadence.
export const revalidate = 86400;

const FAQS = [
  {
    q: "How is this different from the I-485 queue position?",
    a: "The I-485 queue position counts only people who have already filed to adjust status in the US, which USCIS publishes by priority date. This counts the whole line: those people, plus everyone with an approved I-140 who can't file yet, plus petitions still waiting for approval. For most priority dates the part that can't file yet is by far the largest.",
  },
  {
    q: "Why is the answer a range?",
    a: "USCIS counts approved petitions waiting for a visa number but doesn't say which priority dates they hold, so they're spread by when USCIS approved I-140s, moved back by the time the PERM took. That time is measured for petitions filed since October 2023 and assumed for older ones, and a family's size varies by year. The range carries all of it, and it never goes below USCIS's own count.",
  },
  {
    q: "Does it count my spouse and children?",
    a: "Yes. USCIS's count of approved petitions is primary applicants only, so each one is multiplied by the number of people DHS measured getting green cards per principal in this category in fiscal 2023 and 2024: about 2.0 for EB-2 and EB-3, and 2.3 to 2.5 for EB-3 Other Workers. The yearly green card figure beside it counts families too, so the two are in the same units.",
  },
  {
    q: "Where do the years come from?",
    a: "It's the people ahead divided by the green cards the line got in fiscal 2024, from Table V of the State Department's Report of the Visa Office (the newest year published). That's the pace of one past year. It isn't a forecast. Unused family numbers spill into employment categories after the fact. The bulletin doesn't move at a steady rate. The count also runs high where people give up or hold two petitions. So read it as how long the wait would be at last year's pace, and never as a date.",
  },
  {
    q: "Why doesn't it subtract people who give up?",
    a: "Because nobody publishes how many do. Some leave, some switch categories, and some get a green card through marriage or another employer. USCIS also says one person can hold more than one approved petition. All of that makes the count run high. Other calculators assume a rate. This one says the count is high and shows where USCIS's own figures let you check it.",
  },
  {
    q: "Why does my line say the estimate is rough?",
    a: "Where filing is open past the final action date, USCIS has counted everyone who filed, so the estimate can be checked against an actual count. EB-2 mostly adjusts inside the US. For it, a gap of more than double means the spread doesn't fit this line well. The page then shows what the estimate would be if it's off by the same amount everywhere.",
  },
];

/** The bulletin's country keys and categories, as the calculator keys its pace map. */
const PACE_CATEGORIES = new Set(["EB2", "EB3", "EW3"]);

export default async function GreenCardLinePage() {
  const [snapshot, board, check] = await Promise.all([
    getLineSnapshot(),
    getBulletinBoard().catch(softFail("tools/green-card-line/page.getBulletinBoard", null)),
    getBulletinCheck().catch(softFail("tools/green-card-line/page.getBulletinCheck", null)),
  ]);
  const lineKey = (c: { category: string; country: string }) =>
    PACE_CATEGORIES.has(c.category) ? `${c.category}|${c.country}` : null;
  const pace = paceByLine(board?.finalAction ?? [], lineKey);
  // The dates for filing chart's own pace: the month an I-485 can be filed, beside the final action month.
  const filingPace = paceByLine(board?.datesForFiling ?? [], lineKey);

  const faqSchema = getFAQPageSchema(FAQS);

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={faqSchema} />

      <header>
        <h1 className="font-heading text-4xl font-bold leading-tight sm:text-5xl">
          Your place in line for a green card
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          <KeepWhole>
            {"This counts everyone ahead of your priority date in EB-2, EB-3 or EB-3 Other Workers, from what " +
              "USCIS and the State Department publish."}
          </KeepWhole>
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-muted-foreground">
          It also shows what that means in years at the pace the line got green cards last year.
        </p>
      </header>
      {/* The tool is the answer; it opens with choices, which the first-screen check counts by this mark. */}
      <section className="mt-8" data-answer="">
        <GreenCardLine snapshot={snapshot} pace={pace} filingPace={filingPace} paceMonth={board?.lastMonth ?? null} check={check} />
      </section>{" "}
      {/* The pause qualifies the answer (a date current abroad isn't an interview yet): it follows the tool, so the box
          comes first on a phone. */}
      <ConsularPauseNote className="mt-6" />{" "}

      <StepBothSources here="/tools/green-card-line" groups={["i485"]} />{" "}
      <section className="mt-12">
        <h2 className="font-heading text-2xl font-bold">FAQs</h2>{" "}
        <FaqList items={FAQS} />
      </section>

      <DataProvenance
        datasets={["uscis-eb-awaiting-visa", "uscis-i140-class-country", "i485-inventory", "visa-annual-limits", "visa-bulletin"]}
      />

      <ToolPageFooter
        currentHref={PATH}
        reading={[
          {
            href: "/tools/eb2-vs-eb3",
            label: "EB-2 and EB-3 side by side",
            note: "The same count for both lines at one priority date.",
          },
          {
            href: "/i140-awaiting-visa",
            label: "Approved I-140s waiting for a visa",
            note: "USCIS's count this page spreads, by category and country.",
          },
          {
            href: "/tools/i485-queue-position",
            label: "I-485 queue position",
            note: "Only the people who have already filed, counted exactly by USCIS.",
          },
        ]}
      />
    </div>
  );
}
