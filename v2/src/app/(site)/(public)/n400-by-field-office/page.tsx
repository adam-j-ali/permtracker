/**
 * The N-400 at every USCIS field office: when a case filed on the reader's day at their office is likely decided, the
 * time USCIS posts for each office and the filing month each is halfway through, and how fast the country is deciding.
 * One page an office sits under it (./[office]).
 */

import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";

import { ShareFormDates } from "@/components/community/ShareFormDates";
import { DataProvenance } from "@/components/data/DataProvenance";
import { LineChart } from "@/components/numbers/LineChart";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { PhonePart } from "@/components/ui/phone-part";
import { LineMonths, MilitaryLine, monthsOfWork, OfficeWaits } from "@/components/uscis/N400Compare";
import { N400LineTool } from "@/components/uscis/N400LineTool";
import { NewCitizens } from "@/components/ohss/YearbookSections";
import { getOhssYearbook } from "@/lib/db/ohssYearbook";
import { OHSS_DATASET } from "@/lib/ohssYearbook";
import { getN400Follow } from "@/lib/db/n400Follow";
import { N400Months, openMonths } from "@/components/uscis/N400Months";
import { N400OfficeTable, type N400OfficeRow } from "@/components/uscis/N400OfficeTable";
import { N400Replays } from "@/components/uscis/N400Replays";
import { PostedDecided } from "@/components/uscis/PostedDecided";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { ZipSection } from "@/components/uscis/ZipSection";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getN400Counts, getN400Military } from "@/lib/db/n400Offices";
import { getPostedDecided } from "@/lib/db/postedDecided";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { formatInt } from "@/lib/format";
import { officeMonthly, replay, yearAhead, yearSpeed, type LineReplay, type N400Line } from "@/lib/n400Line";
import { countryMonths, N400_CIVILIAN, n400Place, newFilerLines, officeQuarters, officeWaits, WHOLE_COUNTRY } from "@/lib/n400Offices";
import { growthWords, rangeWords, waitsWords } from "@/lib/n400Words";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { middleOf, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { longDate, monthYear } from "@convex/lib/months";
import { FIELD_OFFICES, N400_OFFICES_PATH } from "@/lib/uscisOffices";

const TITLE = "N-400 Processing Time by Field Office";
const DESCRIPTION =
  "When your N-400 is likely decided, by the day you filed and your USCIS field office, with the time USCIS posts for every office.";
const DATASETS = ["uscis-n400-offices", "uscis-posted-times", "uscis-monthly-forms", "uscis-sample"] as const;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: N400_OFFICES_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: N400_OFFICES_PATH },
  },
  "n400-by-field-office",
);

export const revalidate = 604800;

const lower = (s: string) => s.replace(/^\w/, (c) => c.toLowerCase());

export default async function N400ByFieldOfficePage() {
  const [counts, posted, military, follow, postedThen, yearbook] = await Promise.all([
    getN400Counts(),
    getUscisPosted(),
    getN400Military().catch(softFail<Awaited<ReturnType<typeof getN400Military>>>("n400-by-field-office.military", null)),
    getN400Follow(),
    getPostedDecided("N-400").catch(softFail("n400-by-field-office.posted", null)),
    getOhssYearbook().catch(softFail("n400-by-field-office.yearbook", null)),
  ]);
  const country = counts ? countryMonths(counts.country) : [];
  const all = counts ? officeQuarters(counts, WHOLE_COUNTRY) : [];
  const months = openMonths(all, country);
  const now = months.at(-1) ?? null;
  const replays = all.map((q) => replay(all, country, q.end)).filter((r): r is LineReplay => r !== null);

  const postedFor = new Map((posted?.newest ?? []).flatMap((r) => (r.form === "N-400" && r.subtype === N400_CIVILIAN && r.posted !== null ? [[r.office, r.posted] as const] : [])));
  const times = FIELD_OFFICES.flatMap((o) => postedFor.get(o.code) ?? []).sort((a, b) => a - b);
  const middle = middleOf(times);
  const postedDay = posted ? longDate(posted.published) : "";
  const answer = middle !== null
    ? `USCIS posts ${times[0]} to ${monthsPhrase(times.at(-1)!)} for an N-400, ${middle} at the middle field office, as of ${postedDay}.`
    : null;

  const newest = country.at(-1)?.month;
  const lines = counts ? newFilerLines(counts) : new Map<string, N400Line>();
  const rows: N400OfficeRow[] = FIELD_OFFICES.map((o) => {
    const line = lines.get(o.code);
    const year = line ? yearSpeed(line) : null;
    return [
      o.code, o.name, o.state, postedFor.get(o.code) ?? null, line?.front ?? null, line?.waiting ?? null,
      line ? Math.round(line.arriving) : null, year ? Math.round(year.perMonth) : null, year?.half ?? null,
    ];
  });
  const waits = officeWaits(lines);
  const fastestWords = newest ? waitsWords(waits, newest) : null;
  const growing = [...lines.values()].filter((l) => (yearAhead(l)?.change ?? 0) > 0).length;

  const militaryAll = military?.rows.find((r) => r.code === WHOLE_COUNTRY);
  const [militaryWork, otherWork] = [monthsOfWork(militaryAll), monthsOfWork(all.at(-1))];

  const fall = country.slice(-24);
  const faqs = [
    {
      q: "How long does the N-400 take right now?",
      a: middle !== null
        ? `It depends on the field office. USCIS posts ${times[0]} to ${monthsPhrase(times.at(-1)!)}, with ${monthsPhrase(middle)} at the middle office, as of ${postedDay}. That's the time within which it finished 8 in 10 of the cases it decided lately.${now ? ` New filers may wait longer, because more people are filing than USCIS is deciding: half of those who filed in ${monthYear(now.month)} are decided ${lower(rangeWords(now.line))}, by the country's own counts.` : ""}`
        : "It depends on the field office. Pick yours on this page to see what USCIS posts for it.",
    },
    {
      q: "How do I find my field office?",
      a: "It's the office for the address where you live. Type your ZIP code in the box on this page to see it, from USCIS's own list. Your interview notice names it, and so does the online account USCIS gives you.",
    },
    ...(fastestWords
      ? [{
          q: "Which field office is the fastest for an N-400?",
          a: `${fastestWords} You can't pick your office: it's the one for your home address.`,
        }]
      : []),
    ...(now
      ? [{
          q: "How many N-400s are waiting?",
          a: `About ${formatInt(now.line.waiting)} at the end of ${monthYear(now.line.countedTo)}, not counting members of the military. In ${monthYear(newest!)} USCIS received ${formatInt(country.at(-1)!.received)} and decided ${formatInt(country.at(-1)!.decided)}.`,
        }]
      : []),
    {
      q: "Does USCIS decide N-400s in the order they were filed?",
      a: "Close to it. In our checks of N-400 receipts, nearly everyone who filed long ago is decided, almost nobody who filed lately is, and the change from one to the other takes about half a year of filings. So where you are in line says a lot, and an exact day can't be promised.",
    },
    {
      q: "Why is my estimate a range?",
      a: "Because offices speed up and slow down. The range runs from the fastest speed your office has worked at in the last two years to the slowest. The bar for the last 12 months sits between them.",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 pt-10 sm:px-6 sm:pb-16 sm:pt-12">
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <JsonLdScript
        schema={datasetSchemaFor(SITE_URL, DATASETS, {
          name: "N-400 processing time and counts by USCIS field office",
          description: DESCRIPTION,
          url: `${SITE_URL}${N400_OFFICES_PATH}`,
          ...(now ? { dateModified: now.line.quarterEnd } : {}),
          variableMeasured: ["posted processing time", "pending", "decided a month", "filing month being decided", "field office"],
        })}
      />
      <header>
        <PagePicture name="certificate" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"N-400 processing time by "}</KeepWhole>
          <span className="whitespace-nowrap">field office</span>
        </h1>{" "}
        {answer ? (
          <>
            <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">{keepWhole(answer)}</p>{" "}
            <AnswerShare line={answer} path={N400_OFFICES_PATH} />
          </>
        ) : null}
      </header>{" "}

      {counts ? (
        <section id="your-day" className="mt-8 scroll-mt-24">
          <h2 className={SECTION_TITLE}>When will yours be decided?</h2>{" "}
          <div className="mt-4" id="by-zip">
            <N400LineTool counts={counts} follow={follow} />
          </div>
        </section>
      ) : (
        <ZipSection />
      )}{" "}

      <section id="every-office" className="mt-12 scroll-mt-24">
        <h2 className={SECTION_TITLE}>Every field office</h2>{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
          The time USCIS posts, when half of the people filing now are decided at the office&apos;s speed of the last 12 months, and
          who&apos;s waiting. Sort by any column, or open an office for its own estimate and history.
        </p>{" "}
        <div className="mt-4">
          <N400OfficeTable rows={rows} />
        </div>
      </section>{" "}

      {fastestWords ? (
        <section id="fastest" className="mt-12 scroll-mt-24">
          <h2 className={SECTION_TITLE}>
            <KeepWhole>{"The fastest and slowest field offices for an N-400"}</KeepWhole>
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            <KeepWhole>{`${fastestWords} Speeds change, so read a very long wait as a warning, and look again when USCIS posts new counts.`}</KeepWhole>
          </p>{" "}
          <OfficeWaits waits={waits} />{" "}
          <p className="mt-4">
            <a href="#two-offices" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"Compare two field offices for your own N-400 filing day"}</KeepWhole>
            </a>
          </p>
        </section>
      ) : null}{" "}

      <PostedFollowForm form="N-400" source="n400-field-office-page" className="mt-8 max-w-3xl border-2 border-border bg-card p-5" />{" "}

      {postedThen ? <PostedDecided form="N-400" data={postedThen} className="mt-12" /> : null}{" "}

      {months.length > 0 ? (
        <PhonePart row title="Every filing month still open" line={now ? `Halfway through ${monthYear(now.line.front)}.` : undefined}>
          <section id="by-month" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>Every filing month still open</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              Across the whole country, worked out from USCIS&apos;s own monthly counts: who&apos;s decided already, the month half
              of those still waiting are decided by at the speed of the last 12 months, and the span from the fastest recent speed to the slowest.
            </p>{" "}
            <N400Months rows={months} place={n400Place(WHOLE_COUNTRY)} />
          </section>
        </PhonePart>
      ) : null}{" "}

      {fall.length > 2 ? (
        <PhonePart row title="How fast USCIS is deciding them" line={`${formatInt(fall.at(-1)!.decided)} decided in ${monthYear(fall.at(-1)!.month)}.`}>
          <section id="speed" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>How fast USCIS is deciding them</h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              <KeepWhole>{`N-400s approved or denied each month, for the whole country: ${formatInt(fall[0]!.decided)} in ${monthYear(fall[0]!.month)} and ${formatInt(fall.at(-1)!.decided)} in ${monthYear(fall.at(-1)!.month)}.`}</KeepWhole>
            </p>{" "}
            <LineChart
              className="mt-4"
              points={fall.map((m) => ({ date: `${m.month}-15`, value: m.decided }))}
              label="N-400s USCIS decided each month"
              noun="decided"
              dateLabel={(d) => monthYear(d.slice(0, 7)) ?? d}
              axisDateLabel={(d) => (monthYear(d.slice(0, 7)) ?? d).replace(" ", "\n")}
            />{" "}
            {now ? (
              <p className="mt-4 max-w-3xl text-base leading-relaxed">
                <KeepWhole>{`${growthWords(now.line, "USCIS") ?? ""} ${formatInt(growing)} of ${lines.size} field offices took in more than they decided.`}</KeepWhole>
              </p>
            ) : null}{" "}
            {now ? <LineMonths months={officeMonthly(all, country)} line={now.line} place={n400Place(WHOLE_COUNTRY)} national /> : null}
          </section>
        </PhonePart>
      ) : null}{" "}

      {military && militaryAll?.pending && militaryWork && otherWork ? (
        <PhonePart row title="Military N-400s" line={`${formatInt(militaryAll.pending)} waiting on ${longDate(military.end)}.`}>
          <section id="military" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>
              <KeepWhole>{"Military N-400s"}</KeepWhole>
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
              <KeepWhole>{`USCIS counts N-400s filed through military service apart, and the estimate above leaves them out. ${formatInt(militaryAll.pending)} were waiting on ${longDate(military.end)}, about ${monthsPhrase(militaryWork)} of work at that quarter's speed, against ${monthsPhrase(otherWork)} for everyone else.`}</KeepWhole>
            </p>{" "}
            <MilitaryLine military={militaryWork} others={otherWork} offices={military.rows} />
          </section>
        </PhonePart>
      ) : null}{" "}

      {replays.length > 2 ? (
        <PhonePart row title="How this would have done before">
          <section id="checked" className="mt-12 scroll-mt-24 max-sm:mt-4 max-sm:[&>h2]:sr-only">
            <h2 className={SECTION_TITLE}>How this would have done before</h2>{" "}
            <N400Replays replays={replays} place={n400Place(WHOLE_COUNTRY)} />
          </section>
        </PhonePart>
      ) : null}{" "}

      {yearbook ? <NewCitizens yearbook={yearbook} /> : null}{" "}

      <section id="your-dates" aria-labelledby="your-dates-title" className="mt-12 scroll-mt-24">
        <h2 id="your-dates-title" className={SECTION_TITLE}>
          <KeepWhole>{"Add your N-400's dates"}</KeepWhole>
        </h2>{" "}
        <ShareFormDates form="N-400" className="mt-2" />
      </section>{" "}

      <section className="mt-12">
        <h2 className={SECTION_TITLE}>
          <KeepWhole>{"Questions about N-400 times"}</KeepWhole>
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <section className="mt-12 border-2 border-border bg-card p-6 shadow-hard sm:p-8">
        <h2 className={SECTION_TITLE}>Read next</h2>{" "}
        <ul className="mt-4 space-y-2">
          {[
            ["/uscis-processing-times/n-400", "Every N-400 time USCIS posts, and its history"],
            ["/uscis-decisions/n-400", "N-400 approvals this month, day by day"],
            ["/uscis-case-status/n-400", "What each N-400 status means, and how to track yours"],
            ["/tools/n400-early-filing", "The first day you can file the N-400"],
            ["/tools/n400-physical-presence", "Your days outside the US for the N-400"],
            ["/guides/new-n-400-form", "The new N-400 form"],
            ["/guides/n-400-good-moral-character", "What can hurt an N-400: benefits, child support, taxes, arrests"],
            ["/i485-by-field-office", "Green cards (I-485) at every field office"],
            ["/immigration-by-state", "Offices and courts that serve your state"],
          ].map(([href, words]) => (
            <li key={href}>
              <IntentLink href={href!} className="link inline-flex min-h-11 items-center">
                <KeepWhole>{words!}</KeepWhole>
              </IntentLink>{" "}
            </li>
          ))}
        </ul>
      </section>{" "}
      <DataProvenance datasets={[...DATASETS, ...(yearbook ? [OHSS_DATASET] : [])]} />
    </div>
  );
}
