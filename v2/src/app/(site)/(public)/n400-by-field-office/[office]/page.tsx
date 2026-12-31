/**
 * How long an N-400 takes at one USCIS field office: the time USCIS posts, whose filing month the office is halfway
 * through, and when a case filed on the reader's own day is likely decided at three speeds the office has really worked
 * at (src/lib/n400Line.ts). Under it: every filing month still open, the office's quarters, the posted time since 2022,
 * other offices, and what the same sum would have said before beside what happened.
 *
 * Never one date: an office's speed changes, so the answer is a span with the speeds that make it.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";

import { ShareFormDates } from "@/components/community/ShareFormDates";
import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FinePrint } from "@/components/data/FinePrint";
import { LineChart } from "@/components/numbers/LineChart";
import { Neighbours } from "@/components/content/Neighbours";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";
import { LineGrowth, LineMonths } from "@/components/uscis/N400Compare";
import { N400LineTool } from "@/components/uscis/N400LineTool";
import { N400Months, openMonths } from "@/components/uscis/N400Months";
import { N400Replays } from "@/components/uscis/N400Replays";
import { OfficeFormSection } from "@/components/uscis/OfficeFormSection";
import { YearsOfCases } from "@/components/uscis/YearsOfCases";
import { hasLongView, yearsAnswer, yearsTitle } from "@/lib/uscisYears";
import { searchRows } from "@/lib/search/rowsHref";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getN400Follow } from "@/lib/db/n400Follow";
import { getN400Counts, getN400Military } from "@/lib/db/n400Offices";
import { getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { getN400OfficeQuarters, getOfficeCaseYears } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { approvalPaceWords, officeFormHere, perWorkday, type OfficeFormRows } from "@/lib/officeFormCounts";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { officeMonthly, replay, type LineReplay } from "@/lib/n400Line";
import { countryMonths, countsFor, N400_CIVILIAN, newFilerLines, officeQuarters, officeWaits } from "@/lib/n400Offices";
import { filedMonthWords, growthWords, postedN400Words, rankWords } from "@/lib/n400Words";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { middleOf, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { FIELD_OFFICES, fieldOfficeName, N400_OFFICES_PATH, n400OfficeHref, officeHref, officePlace, theOffice, type UscisOffice } from "@/lib/uscisOffices";
import { changeWords, yearChange } from "@/lib/uscisPosted";
import { longDate, monthYear } from "@convex/lib/months";

const DATASETS = ["uscis-n400-offices", "uscis-posted-times", "uscis-monthly-forms", "uscis-sample"] as const;
/** The busiest offices drawn beside this one. */
const BUSIEST = 4;

export const revalidate = 604800;
export const dynamicParams = false;

export function generateStaticParams() {
  return FIELD_OFFICES.map((o) => ({ office: o.slug }));
}

const titleOf = (o: UscisOffice) => `${fieldOfficeName(o)} N-400 Processing Time`;
const descriptionOf = (o: UscisOffice) =>
  `How long an N-400 takes at USCIS in ${officePlace(o)}: the posted time, which filing month it's deciding, and when yours is likely decided.`;

export async function generateMetadata({ params }: { params: Promise<{ office: string }> }): Promise<Metadata> {
  const office = await officeOf(params);
  const path = `${N400_OFFICES_PATH}/${office.slug}`;
  const [title, description] = [titleOf(office), descriptionOf(office)];
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { ...openGraphBaseNoImage, title: `${title} | PERM Tracker`, description, url: path },
    // The office's own card, opengraph-image.tsx beside this file.
    twitter: { card: "summary_large_image" },
  };
}

async function officeOf(params: Promise<{ office: string }>): Promise<UscisOffice> {
  const { office: slug } = await params;
  return FIELD_OFFICES.find((o) => o.slug === slug) ?? notFound();
}

export default async function N400OfficePage({ params }: { params: Promise<{ office: string }> }) {
  const office = await officeOf(params);
  const path = `${N400_OFFICES_PATH}/${office.slug}`;
  const place = officePlace(office);
  const [counts, posted, history, military, quarters, officeYears, follow] = await Promise.all([
    getN400Counts(),
    getUscisPosted(),
    getPostedHistory("N-400", N400_CIVILIAN, office.code).catch(softFail<[string, number][]>("n400-by-field-office/[office].history", [])),
    getN400Military().catch(softFail<Awaited<ReturnType<typeof getN400Military>>>("n400-by-field-office/[office].military", null)),
    getN400OfficeQuarters(office.code).catch(softFail<OfficeFormRows | null>("n400-by-field-office/[office].quarters", null)),
    getOfficeCaseYears("N-400", office.code).catch(softFail("n400-by-field-office/[office].years", null)),
    getN400Follow(),
  ]);
  const longView = officeYears && hasLongView(officeYears) ? officeYears : null;
  const yearsFaq = longView ? yearsAnswer(longView, "N-400s", theOffice(office)) : null;

  const country = counts ? countryMonths(counts.country) : [];
  const mine = counts ? officeQuarters(counts, office.code) : [];
  const months = openMonths(mine, country);
  const now = months.at(-1)?.line ?? null;
  const replays = mine.map((q) => replay(mine, country, q.end)).filter((r): r is LineReplay => r !== null);

  const postedRows = (posted?.newest ?? []).filter((r) => r.form === "N-400" && r.subtype === N400_CIVILIAN && r.posted !== null);
  const own = postedRows.find((r) => r.office === office.code) ?? null;
  const middle = middleOf(postedRows.map((r) => r.posted!));
  const change = yearChange(history);
  const here = quarters ? officeFormHere(quarters) : null;
  const approving = here && quarters ? approvalPaceWords(here.now, quarters.rows) : null;

  const postedDay = posted ? (longDate(posted.published) ?? posted.published) : "";
  const postedWords = own ? postedN400Words(own.posted!, office.name, postedDay) : null;
  const frontWords = now ? `It's halfway through people who filed in ${monthYear(now.front)}.` : null;
  const answer = [postedWords, frontWords].filter(Boolean).join(" ");

  const busiest = counts
    ? postedRows
        .filter((r) => r.office !== office.code)
        .map((r) => ({ row: r, pending: counts.offices[r.office]?.at(-1)?.[2] ?? 0 }))
        .sort((a, b) => b.pending - a.pending)
        .slice(0, BUSIEST)
    : [];
  const bar = (code: string, label: string, value: number, tone: BarRow["tone"]): BarRow => ({
    key: code, label, value, text: monthsPhrase(value), tone, ...(code !== office.code && n400OfficeHref(code) ? { href: n400OfficeHref(code)! } : {}),
  });
  const beside: BarRow[] = own && middle !== null
    ? [
        bar(office.code, office.name, own.posted!, "primary"),
        bar("middle", "The middle field office", middle, "blue"),
        ...busiest.map(({ row }) => bar(row.office, FIELD_OFFICES.find((o) => o.code === row.office)?.name ?? row.office, row.posted!, "blue")),
      ]
    : [];

  const newestMonth = months.at(-1);
  const growth = now ? growthWords(now, "this office") : null;
  const ranked = counts ? rankWords(officeWaits(newFilerLines(counts)), office.code) : null;
  const militaryHere = military?.rows.find((r) => r.code === office.code)?.pending;
  const faqs = [
    {
      q: `How long does an N-400 take in ${place}?`,
      a: own
        ? `USCIS posts ${monthsPhrase(own.posted!)} for ${theOffice(office)}, as of ${postedDay}: the time within which it finished 8 in 10 of the citizenship applications it decided lately.${newestMonth ? ` ${filedMonthWords(newestMonth.line, newestMonth.month)}` : ""}`
        : `USCIS posts no N-400 time for ${theOffice(office)} at the moment. Its quarterly counts are on this page.`,
    },
    ...(now
      ? [
          {
            q: `Which N-400s is ${theOffice(office)} deciding now?`,
            a: `It's about halfway through people who filed in ${monthYear(now.front)}. It works close to the order cases came in, and some are decided early: about ${Math.max(1, Math.round((months.find((m) => m.month > now.front)?.line.done ?? 0) * 100))} in 100 of the next month's filers have a decision too.`,
          },
          {
            q: `How many N-400s are waiting in ${office.name}?`,
            a: `About ${formatInt(now.waiting)} at the end of ${monthYear(now.countedTo)}, not counting members of the military. USCIS's last count for this office was at the end of ${longDate(now.quarterEnd)}, and the months since are this office's share of the whole country's.`,
          },
        ]
      : []),
    ...(approving ? [{ q: `How many N-400s does USCIS approve in ${office.name}?`, a: approving }] : []),
    ...(growth ? [{ q: `Is the N-400 line in ${office.name} getting longer?`, a: `${growth}${ranked ? ` ${ranked}` : ""}` }] : []),
    {
      q: "Why three speeds and not one date?",
      a: "Because an office's speed changes. USCIS decided far fewer N-400s in 2026 than in 2025, and one date would hide that. If your office speeds up again, the soonest date is the better guide. If it stays as it is, the latest one is.",
    },
    {
      q: "Can I be decided before people who filed earlier?",
      a: "Yes. Offices work close to filing order but not exactly in it. An interview slot, a background check or a request for more documents can move one case ahead of or behind another. That's why the answer says when half of the people from your day are decided.",
    },
    {
      q: "Can I pick a faster field office?",
      a: "No. USCIS gives your case to the office for the address where you live. If you move, you have to tell USCIS within 10 days, and your case can move to another office.",
    },
    ...(yearsFaq ? [yearsFaq] : []),
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">
      <CrumbData path={path} name={`N-400 processing time in ${place}`} />{" "}
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <JsonLdScript
        schema={datasetSchemaFor(SITE_URL, DATASETS, {
          name: `N-400 applications at the USCIS ${office.name} field office, by quarter`,
          description: descriptionOf(office),
          url: `${SITE_URL}${path}`,
          ...(now ? { dateModified: now.quarterEnd } : {}),
          place,
          variableMeasured: ["applications received", "decided", "pending", "posted processing time"],
        })}
      />
      <header>
        <PagePicture name="certificate" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"N-400 processing time in "}</KeepWhole>{place}
        </h1>{" "}
        {answer ? (
          <>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">{keepWhole(answer)}</p>{" "}
            <AnswerShare line={answer} path={path} />
          </>
        ) : (
          <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground">
            <KeepWhole>{`What USCIS's ${office.name} field office received, decided and still holds.`}</KeepWhole>
          </p>
        )}
      </header>{" "}

      {counts ? (
        <section id="your-day" className="mt-8 scroll-mt-24">
          <h2 className={SECTION_TITLE}>When will yours be decided?</h2>{" "}
          <div className="mt-4">
            <N400LineTool counts={countsFor(counts, office.code)} office={office.code} follow={follow} />
          </div>
        </section>
      ) : null}{" "}

      {months.length > 0 ? (
        <section id="by-month" className="mt-12 scroll-mt-24">
          <h2 className={SECTION_TITLE}>Every filing month still open here</h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            Who&apos;s decided already, the month half of those still waiting are decided by at the speed of the last 12 months, and
            the span from this office&apos;s fastest recent speed to its slowest.
          </p>{" "}
          <N400Months rows={months} place={place} />
        </section>
      ) : null}{" "}

      {now && growth ? (
        <section id="growing" className="mt-12 scroll-mt-24">
          <h2 className={SECTION_TITLE}>Is the line here getting longer?</h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            <KeepWhole>{growth}</KeepWhole>{" "}
            {ranked ? (
              <>
                {ranked}{" "}
                <Link href={`${N400_OFFICES_PATH}#fastest`} className="link">See the fastest and slowest</Link>.
              </>
            ) : null}
          </p>{" "}
          <LineGrowth line={now} place={place} />{" "}
          <LineMonths months={officeMonthly(mine, country)} line={now} place={place} />
        </section>
      ) : null}{" "}

      <PostedFollowForm
        form="N-400"
        office={{ code: office.code, name: office.name }}
        source="n400-field-office-page"
        className="mt-8 max-w-3xl border-2 border-border bg-card p-5"
      />{" "}

      {history.length > 2 ? (
        <PhonePart row title="The time USCIS posts, since 2022" line={change ? `It's ${changeWords(change)}.` : undefined}>
          <section id="posted-time" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>The time USCIS posts, since 2022</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              <KeepWhole>{`The time within which this office finished 8 in 10 of the N-400s it decided${change ? `. It's ${changeWords(change)}` : ""}.`}</KeepWhole>
            </p>{" "}
            <LineChart
              className="mt-4"
              points={history.map(([date, value]) => ({ date, value }))}
              label={`Months USCIS posts for an N-400 in ${place}`}
              noun="months"
              format={(v) => String(Math.round(v * 2) / 2)}
              dateLabel={(d) => longDate(d) ?? d}
              axisDateLabel={(d) => d.slice(0, 4)}
            />
          </section>
        </PhonePart>
      ) : null}{" "}

      {here || quarters === null ? (
        <PhonePart row title="This office's counts" line={here && here.now.pending !== null ? `${formatInt(here.now.pending)} waiting on ${longDate(here.now.quarterEnd)}${here.now.approved ? `, ${perWorkday(here.now.approved, here.now.quarterEnd)} approved` : ""}.` : undefined}>
          <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
            <OfficeFormSection
              id="counts"
              title="This office's counts"
              what="Applications for naturalization (Form N-400)"
              office={theOffice(office)}
              here={here ?? undefined}
              history={quarters?.rows}
              counted={`Civilian and military applications together${militaryHere ? `: ${formatInt(militaryHere)} of those waiting were filed through military service` : ""}.`}
            />
          </div>
        </PhonePart>
      ) : null}{" "}

      {longView ? (
        <YearsOfCases
          years={longView}
          title={yearsTitle("N-400")}
          line={yearsFaq?.a}
          forms="N-400s"
          subject={theOffice(office)}
          where="at this office"
          rowsHref={searchRows("uscis-n400-offices", { code: office.code })}
          row
        />
      ) : null}{" "}

      {beside.length > 0 ? (
        <PhonePart row title="Beside other field offices" line={middle !== null ? `${monthsPhrase(middle)} at the middle office.` : undefined}>
          <section id="beside" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>Beside other field offices</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              <KeepWhole>{`The time USCIS posts for an N-400 here, at the middle office of ${postedRows.length}, and at the busiest ones, as of ${postedDay}.`}</KeepWhole>
            </p>{" "}
            <BarRows className="mt-4 max-w-4xl" rows={beside} label={`Posted N-400 times: ${office.name} and other field offices`} inline />{" "}
            <p className="mt-4">
              <IntentLink href={`${N400_OFFICES_PATH}#every-office`} className="link inline-flex min-h-11 items-center">
                Compare every field office
              </IntentLink>
            </p>
          </section>
        </PhonePart>
      ) : null}{" "}

      {replays.length > 2 ? (
        <PhonePart row title="How this would have done before">
          <section id="checked" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>How this would have done before</h2>{" "}
            <N400Replays replays={replays} place={place} />
          </section>
        </PhonePart>
      ) : null}{" "}

      <section id="your-dates" aria-labelledby="your-dates-title" className="mt-12 scroll-mt-24">
        <h2 id="your-dates-title" className={SECTION_TITLE}>
          <KeepWhole>{`Add your N-400's dates in ${office.name}`}</KeepWhole>
        </h2>{" "}
        <ShareFormDates form="N-400" office={office.code} className="mt-2" />
      </section>{" "}

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>
          <KeepWhole>{`Questions about the N-400 in ${office.name}`}</KeepWhole>
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <FinePrint summary="How the months are worked out" className="mt-8">
        <p>
          <KeepWhole>
            {"USCIS counts what each field office received, decided and still holds every quarter, and what the whole country did every month. We split each office's quarter into months the way the country's was, and add the months since at the office's usual share. Then we check how many N-400s from each filing month are decided, and slide that curve along the office's line at each speed."}
          </KeepWhole>
        </p>{" "}
        <p>It leaves out members of the military, who USCIS counts apart. It can&apos;t see a hold, a transfer or a request for documents on your own case.</p>
      </FinePrint>{" "}

      <section className="mt-12 border-2 border-border bg-card p-6 shadow-hard sm:p-8">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <Neighbours
          label="The field offices before and after this one"
          list={FIELD_OFFICES.map((o) => ({ href: `${N400_OFFICES_PATH}/${o.slug}`, name: officePlace(o) }))}
          href={path}
          className="mt-2"
        />{" "}
        <ul className="mt-4 space-y-2">
          <li>
            <IntentLink href={N400_OFFICES_PATH} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"N-400 processing time at every field office"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          {officeHref(office.code) ? (
            <li>
              <IntentLink href={officeHref(office.code)!} className="link inline-flex min-h-11 items-center">
                <KeepWhole>{`Green cards (I-485) at ${theOffice(office)}`}</KeepWhole>
              </IntentLink>
            </li>
          ) : null}{" "}
          <li>
            <IntentLink href="/uscis-case-status/n-400" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"What each N-400 status means, and how to track yours"}</KeepWhole>
            </IntentLink>
          </li>{" "}
          <li>
            <IntentLink href="/guides/new-n-400-form" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The new N-400 form"}</KeepWhole>
            </IntentLink>
          </li>
        </ul>
      </section>{" "}
      <DataProvenance datasets={[...DATASETS]} />
    </div>
  );
}
