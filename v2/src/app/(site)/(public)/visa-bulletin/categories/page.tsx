/**
 * Every employment-based line in the visa bulletin, one cell each, then every family line, linking to
 * the line's own page (`/visa-bulletin/categories/<line>`). The newest
 * bulletin's final action cutoff on top, dates for filing under it.
 */

import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { CountryColumns } from "@/components/bulletin/CountryColumns";
import { CutoffMove } from "@/components/bulletin/CutoffMove";
import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";

import { DataProvenance } from "@/components/data/DataProvenance";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { bulletinMonthLabel } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { CATEGORY_SLUG, FAMILY_WHO, LINE_CATEGORY_SHORT, LINE_COUNTRY_SHORT, LINE_PAGE_COUNTRIES, lineSlug } from "@/lib/bulletinLines";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import type { BulletinMonth } from "@/lib/perm";
import { summariseBulletins } from "@/lib/db/bulletin";
import { getFamilyBulletinSeries, getVisaBulletins } from "@/lib/db/publicData";
import { softFail } from "@/lib/softRead";
import { upperFirst } from "@convex/lib/format";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ScrollBox } from "@/components/ui/scroll-box";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";
import { GuidesFor } from "@/components/content/GuidesFor";

export const revalidate = 86400;

const TITLE = "Visa Bulletin by Category and Country";
const DESCRIPTION =
  "Every visa bulletin line, EB-1 to EB-5 and family F1 to F4, for India, China, Mexico, the Philippines and the rest of the world, each with its own history.";
const PATH = "/visa-bulletin/categories";

export const metadata: Metadata = withSocialCard({
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
}, "visa-bulletin-categories");

/** A final action cell's fill says its state before its words do. */
const STATE_FILL: Record<string, string> = {
  current: "bg-primary text-black [&_*]:text-black hover:bg-primary/85",
  // No numbers this month: the soft red, never a grey (round 3, Oct 15 2026).
  unavailable: "bg-soft-bad hover:bg-chart-red",
};

const MATRIX_KEY = [
  { label: "Current", means: "every priority date qualifies", fill: "bg-primary" },
  { label: "A date", means: "priority dates before it qualify", fill: "bg-card" },
  { label: "Unavailable", means: "no numbers this month", fill: "bg-soft-bad" },
];

export default async function BulletinCategoriesPage() {
  // A failed read throws, so a refresh during a database blip keeps the last good page.
  const [raw, familySeries] = await Promise.all([
    getVisaBulletins(),
    // The family lines are the page's second list: without them it still answers.
    getFamilyBulletinSeries().catch(softFail("visa-bulletin/categories.family", [])),
  ]);
  const family = summariseBulletins(familySeries);
  const board = summariseBulletins(
    raw.map((b) => ({
      bulletinMonth: b.bulletinMonth,
      finalAction: (b.finalAction ?? {}) as BulletinMonth["finalAction"],
      datesForFiling: (b.datesForFiling ?? {}) as BulletinMonth["datesForFiling"],
    })),
  );
  const categories = (board?.categories ?? []).filter((c) => LINE_CATEGORY_SHORT[c]);
  const cell = (list: NonNullable<typeof board>["finalAction"], category: string, country: string) =>
    list.find((c) => c.category === category && c.country === country) ?? null;


  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />

      <header>
        <PagePicture name="queue" />{" "}
        <h1 className={PAGE_TITLE}>The visa bulletin by category</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          {board
            ? `The ${bulletinMonthLabel(board.lastMonth)} bulletin's cutoffs for every employment-based category and country. Pick a line for its history back to ${bulletinMonthLabel(board.firstMonth)}.`
            : "The bulletin archive is unavailable right now."}
        </p>
      </header>

      {board && categories.length ? (
        <section id="cutoffs" className="mt-10 scroll-mt-28">
          <CountryColumns countries={LINE_PAGE_COUNTRIES.map((key) => ({ key, label: LINE_COUNTRY_SHORT[key] }))} initial="india">
          <ScrollBox cue label="Cutoffs by category and country" className="border-t-2 border-[var(--object-border)] bg-card max-sm:mt-4">
            <table className="w-full xl:min-w-[760px] text-left text-base sm:max-xl:text-sm">
              <caption className="sr-only">
                Final action and dates for filing cutoffs, {bulletinMonthLabel(board.lastMonth)}, by category and country
              </caption>
              <thead className="border-b-2 border-border bg-sage">
                <tr>
                  <th scope="col" className="px-4 py-3 font-bold">Category{" "}</th>
                  {LINE_PAGE_COUNTRIES.map((c) => (
                    <th key={c} data-col={c} scope="col" className="px-4 py-3 font-bold">
                      {LINE_COUNTRY_SHORT[c]}{" "}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {categories.map((cat) => (
                  <tr key={cat} className="border-b border-border last:border-b-0">
                    <th scope="row" className="px-4 py-3 font-bold" translate="no">
                      {LINE_CATEGORY_SHORT[cat]}{" "}
                    </th>
                    {LINE_PAGE_COUNTRIES.map((country) => {
                      const fa = cell(board.finalAction, cat, country);
                      const dff = cell(board.datesForFiling, cat, country);
                      return (
                        <td key={country} data-col={country} className="px-2 py-1 align-top">
                          {fa ? (
                            <IntentLink
                              href={`/visa-bulletin/categories/${lineSlug(cat, country)}`}
                              className={`block min-h-[44px] px-2 py-2 sm:max-xl:px-0.5 ${STATE_FILL[fa.latest.kind] ?? "hover:bg-sage"}`}
                            >
                              {/* The name starts with the row and column a screen reader can't see, then says what the
                                  cell shows: the visible words stay in the name (WCAG 2.5.3, label in name). */}
                              <span className="sr-only">{`${LINE_CATEGORY_SHORT[cat]} ${LINE_COUNTRY_SHORT[country]}, final action `}</span>{" "}
                              <span className="block max-sm:whitespace-nowrap xl:whitespace-nowrap font-bold tabular-nums underline underline-offset-2">{cutoffLabel(fa.latest)}</span>{" "}
                              <CutoffMove cell={fa} lastMonth={board.lastMonth} className="my-1" />{" "}
                              {dff ? (
                                <span className="block text-sm text-muted-foreground tabular-nums">filing {cutoffLabel(dff.latest)}</span>
                              ) : null}
                            </IntentLink>
                          ) : (
                            <span className="block px-2 py-2 text-muted-foreground">not listed</span>
                          )}{" "}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollBox>
          </CountryColumns>{" "}
          <ul className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
            {MATRIX_KEY.map((k) => (
              <li key={k.label} className="flex items-center gap-2">
                <span aria-hidden="true" className={`size-4 shrink-0 border border-input ${k.fill}`} />{" "}
                <span>
                  <span className="font-bold">{keepWhole(k.label)}</span>: {k.means}
                </span>{" "}
              </li>
            ))}
          </ul>{" "}
          <p className="mt-3 text-base text-muted-foreground">
            <KeepWhole>
              {"Top of each cell: the final action date, when a green card can be approved, which sets the cell's " +
                "fill. An arrow says how far it moved since the bulletin before. Under it: the dates for filing, when USCIS allows it for filing an I-485."}
            </KeepWhole>
          </p>{" "}
          {/* The next step for the reader's own line, right under the table it watches. */}
          <div id="bulletin-alert" className="mt-8 max-w-3xl scroll-mt-24">
            <BulletinAlertForm source="visa-bulletin/categories" channels />
          </div>{" "}
          <p className="mt-3 text-base leading-relaxed">
            What two of these lines mean for a wait:{" "}
            <Link href="/guides/eb3-other-workers" className="link font-bold">
              <KeepWhole>{"EB-3 Other Workers"}</KeepWhole>
            </Link>{" "}
            and{" "}
            <Link href="/guides/approved-i140-no-visa-number-eb2-india" className="link font-bold">
              <KeepWhole>{"an approved I-140 with no visa number in EB-2 India"}</KeepWhole>
            </Link>
            .
          </p>
        </section>
      ) : null}

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>One category&apos;s history</h2>{" "}
        {/* A category's block names it the way people search it ("eb3 visa bulletin" names no country: Search
            Console, Nov 30 2026), with an anchor and each country's final action date in words beside its link. */}
        <div className="mt-4 grid grid-cols-1 gap-0 sm:gap-6 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
          {categories.map((cat) => (
            <PhonePart key={cat} title={`${LINE_CATEGORY_SHORT[cat]} visa bulletin`} row className="max-sm:!mt-0">
            <div id={CATEGORY_SLUG[cat]} className="scroll-mt-28 max-sm:pb-3">
              <h3 className="font-heading text-lg font-bold max-sm:sr-only" translate="no">
                {keepWhole(`${LINE_CATEGORY_SHORT[cat]} visa bulletin`)}
              </h3>{" "}
              {board ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  {`Final action dates in the ${bulletinMonthLabel(board.lastMonth)} bulletin`}
                </p>
              ) : null}{" "}
              <ul className="mt-2 space-y-1">
                {LINE_PAGE_COUNTRIES.map((country) => {
                  const fa = board ? cell(board.finalAction, cat, country) : null;
                  return (
                    <Fragment key={country}>
                      {" "}
                      <li className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border">
                        <IntentLink
                          href={`/visa-bulletin/categories/${lineSlug(cat, country)}`}
                          className="link inline-flex min-h-[44px] items-center"
                        >
                          {keepWhole(`${LINE_CATEGORY_SHORT[cat]} ${LINE_COUNTRY_SHORT[country]}`)}
                        </IntentLink>{" "}
                        {fa && board ? (
                          <span className="inline-flex flex-wrap items-center gap-x-2 tabular-nums">
                            <CutoffMove cell={fa} lastMonth={board.lastMonth} /> {cutoffLabel(fa.latest)}
                          </span>
                        ) : null}
                      </li>
                    </Fragment>
                  );
                })}
              </ul>
            </div>
            </PhonePart>
          ))}
        </div>
      </section>

      {family ? (
        <section id="family" className="mt-12 scroll-mt-28">
          <h2 className={SECTION_TITLE}>Family cutoffs</h2>{" "}
          <p className="mt-2 text-base text-muted-foreground">
            {`Final action dates in the ${bulletinMonthLabel(family.lastMonth)} bulletin. `}
            <Link href="/visa-bulletin/family" className="link">
              Every family cutoff, side by side
            </Link>
          </p>{" "}
          <div className="mt-4 grid grid-cols-1 gap-0 sm:gap-6 [&>*]:min-w-0 sm:grid-cols-2 lg:grid-cols-3">
            {family.categories.map((cat) => (
              <PhonePart key={cat} title={`${LINE_CATEGORY_SHORT[cat] ?? cat} visa bulletin`} row className="max-sm:!mt-0">
              <div className="max-sm:pb-3">
                <h3 className="font-heading text-lg font-bold max-sm:sr-only" translate="no">{`${LINE_CATEGORY_SHORT[cat] ?? cat} visa bulletin`}</h3>{" "}
                <p className="mt-1 text-sm text-muted-foreground">{upperFirst(FAMILY_WHO[cat] ?? "")}</p>{" "}
                <ul className="mt-2 space-y-1">
                  {LINE_PAGE_COUNTRIES.map((country) => {
                    const fa = cell(family.finalAction, cat, country);
                    return fa ? (
                      <Fragment key={country}>
                        {" "}
                        <li className="flex flex-wrap items-center justify-between gap-x-2 border-b border-border">
                          <IntentLink href={`/visa-bulletin/categories/${lineSlug(cat, country)}`} className="link inline-flex min-h-[44px] items-center">
                            {`${LINE_CATEGORY_SHORT[cat] ?? cat} ${LINE_COUNTRY_SHORT[country]}`}
                          </IntentLink>{" "}
                          <span className="inline-flex flex-wrap items-center gap-x-2 tabular-nums">
                            <CutoffMove cell={fa} lastMonth={family.lastMonth} /> {cutoffLabel(fa.latest)}
                          </span>
                        </li>
                      </Fragment>
                    ) : null;
                  })}
                </ul>
              </div>
              </PhonePart>
            ))}
          </div>
        </section>
      ) : null}

      <GuidesFor page="/visa-bulletin/categories" skip={["approved-i140-no-visa-number-eb2-india", "eb3-other-workers"]} />{" "}
      <DataProvenance datasets={["visa-bulletin"]} />

      <ToolPageFooter
        currentHref={PATH}
        reading={[
          { href: "/visa-bulletin", label: "What the next bulletin usually does", note: "every earlier same-month bulletin, and the inventory ahead of each cutoff" },
          { href: "/tools/i485-queue-position", label: "Your place in the green card line", note: "your own date against any line, month by month, and everyone ahead of it in EB-2, EB-3 and Other Workers" },
        ]}
      />
    </div>
  );
}
