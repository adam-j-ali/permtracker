/**
 * One state: which USCIS field offices and immigration courts serve it, and how long they take.
 *
 * Offices come from USCIS's own list of ZIP codes (src/lib/stateOffices.ts), so an office outside the state is named
 * as serving it and nothing is guessed from distance. Every figure is one another page already prints: USCIS's posted
 * times and quarterly office counts, EOIR's court file, ICE's detention figures, DOL's disclosure files and the
 * states' layoff notices. Each section links to the page that holds the rest.
 */
import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FactRows } from "@/components/data/FactRows";
import { FoldCaret } from "@/components/data/Fold";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { ASYLUM_BY_OFFICE_ID } from "@/components/uscis/AsylumByOffice";
import { ASYLUM_HISTORY_ID, ASYLUM_YEARS_NOTE } from "@/components/uscis/AsylumHistory";
import { AsylumOfficeYears, FearScreeningYears } from "@/components/uscis/AsylumYearsCharts";
import { asylumOfficeLabel, asylumOfficeServing, SAN_ANTONIO_NOTE } from "@/lib/asylumOffices";
import { ASYLUM_COUNTS } from "@/lib/asylumOfficeCounts";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getAsylumMonths, getFearMonths, getI140Places } from "@/lib/db/uscisRecords";
import { asylumYears, fearYears, i140PlaceOfState, SCREENINGS } from "@/lib/uscisRecords";
import { StateI140 } from "@/components/uscis/I140Places";
import { StateGreenCards } from "@/components/ohss/YearbookSections";
import { getOhssYearbook } from "@/lib/db/ohssYearbook";
import { getFirmRanksSummary } from "@/lib/db/firmRanks";
import { getEoirCourts } from "@/lib/db/eoirCourts";
import { getIceDetention } from "@/lib/db/iceDetention";
import { getDisclosureStats } from "@/lib/db/publicData";
import { occupationSlugs } from "@/lib/db/reference";
import { getStateProfiles, profilesForWindow } from "@/lib/db/states";
import { getI130Offices, getI485Offices, getN400Offices } from "@/lib/db/uscisQuarterly";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { warnMonth } from "@/lib/db/warn";
import { courtHref, COURTS_PATH } from "@/lib/eoirCourts";
import { entityHref } from "@/lib/entityPayload";
import { rankedStates } from "@/lib/firmRanks";
import { formatDays, formatDollars, formatInt } from "@/lib/format";
import { stateFromSlug, stateSlug } from "@/lib/h1bRanks";
import { ICE_DETENTION_PATH } from "@/lib/iceDetention";
import { courtsWaitingIn, IMMIGRATION_STATES, IMMIGRATION_STATES_PATH, immigrationStatePath, placeInWords, STATE_PAGE_DATASETS } from "@/lib/immigrationStates";
import { N400_CIVILIAN } from "@/lib/n400Offices";
import { openGraphBase } from "@/lib/openGraphBase";
import { CARD_TITLE, PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { searchRows } from "@/lib/search/rowsHref";
import { searchOn } from "@/lib/search/switch";
import { socGroup } from "@/lib/socCode";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { countyWords, asylumOfficesFor, SERVICE_AREAS_AS_OF, SERVICE_AREAS_SOURCE, servingOffices, type ServingOffice } from "@/lib/stateOffices";
import { n400OfficeHref, officeHref } from "@/lib/uscisOffices";
import { FAMILY_I485 } from "@/lib/uscisPosted";
import { middleOf, monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { US_STATE_NAMES } from "@/lib/usStateNames";
import { warnStateName, WARN_STATE_NAMES } from "@/lib/warnStates";
import { longDate, monthYear } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { andWords } from "@convex/lib/format";

/** USCIS's category for a family-based I-485; it posts one time for it at each field office. */

// Posted times are read twice a day; a day's window keeps the page close.
/** How many employers, and how many jobs, a state's page names. */
const LEADERS = 5;

export const revalidate = 86400;
export const dynamicParams = false;

export function generateStaticParams() {
  return IMMIGRATION_STATES.map((code) => ({ state: stateSlug(code) }));
}

function codeFor(slug: string): string {
  const code = stateFromSlug(slug);
  if (!code || !IMMIGRATION_STATES.includes(code)) notFound();
  return code;
}

const nameOf = (code: string): string => US_STATE_NAMES[code]!;

function titleOf(code: string): string {
  const long = `${nameOf(code)} USCIS Field Offices and Immigration Courts`;
  return long.length <= 45 ? long : `${nameOf(code)} USCIS Offices and Courts`;
}

const descriptionOf = (code: string): string =>
  `USCIS field offices that serve ${placeInWords(code)} with N-400 and I-485 wait times, its immigration courts and asylum office, from government figures.`;

export async function generateMetadata({ params }: { params: Promise<{ state: string }> }): Promise<Metadata> {
  const code = codeFor((await params).state);
  const title = titleOf(code);
  const description = descriptionOf(code);
  const path = immigrationStatePath(code);
  return withSocialCard(
    {
      title,
      description,
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path },
    },
    "immigration-by-state",
  );
}

interface OfficeFigures {
  office: ServingOffice;
  /** Months USCIS posts; null where it posts none. */
  n400: number | null;
  family485: number | null;
  waiting: { label: string; n: number | null | undefined }[];
}

/** The first sentence, 25 words or fewer: how many offices, and the shortest and longest N-400 time USCIS posts. */
function answerFor(code: string, rows: OfficeFigures[]): string {
  const place = placeInWords(code);
  const timed = rows.filter((r) => r.n400 !== null).sort((a, b) => a.n400! - b.n400!);
  const [first] = rows;
  const lead = rows.length === 1
    ? `One USCIS field office serves ${place}: ${first!.office.name}.`
    : `${rows.length} USCIS field offices serve ${place}.`;
  if (!timed.length) return lead;
  const low = timed[0]!;
  const high = timed.at(-1)!;
  if (rows.length === 1) return `${lead} USCIS posts ${monthsPhrase(low.n400!)} there for an N-400.`;
  // Offices that post the same time are counted, so none is singled out.
  const where = (months: number): string => {
    const at = timed.filter((r) => r.n400 === months);
    if (at.length === rows.length) return "each";
    return at.length === 1 ? at[0]!.office.name : `${at.length} offices`;
  };
  if (low.n400 === high.n400) return `${lead} USCIS posts ${monthsPhrase(low.n400!)} for an N-400 at ${where(low.n400!)}.`;
  return `${lead} For an N-400 USCIS posts ${monthsPhrase(low.n400!)} at ${where(low.n400!)} to ${monthsPhrase(high.n400!)} at ${where(high.n400!)}.`;
}

function coverage(state: string, o: ServingOffice, offices: number): string {
  if (offices === 1) return "Serves the whole state.";
  const whole = o.counties.length ? `${formatInt(o.counties.length)} ${countyWords(state, o.counties.length)}` : "";
  const parts = o.parts.length ? `parts of ${formatInt(o.parts.length)}` : "";
  const list = andWords([whole, parts].filter(Boolean));
  return list ? `Serves ${list}.` : "";
}

export default async function ImmigrationStatePage({ params }: { params: Promise<{ state: string }> }) {
  const code = codeFor((await params).state);
  const name = nameOf(code);
  const place = placeInWords(code);
  const path = immigrationStatePath(code);
  const offices = servingOffices(code);
  const today = easternDay();

  const [posted, n400, i130, i485, courtsDoc, detention, stats, profiles, warn, firms, asylumMonths, fearMonths, i140, yearbook] = await Promise.all([
    getUscisPosted(),
    getN400Offices(),
    getI130Offices(),
    getI485Offices(),
    getEoirCourts().catch(softFail("immigration-by-state/courts", undefined)),
    getIceDetention().catch(softFail("immigration-by-state/detention", undefined)),
    getDisclosureStats().catch(softFail("immigration-by-state/stats", null)),
    getStateProfiles().catch(softFail("immigration-by-state/profiles", null)),
    warnMonth(null, today).catch(softFail("immigration-by-state/warn", null)),
    getFirmRanksSummary().catch(softFail("immigration-by-state/firms", null)),
    getAsylumMonths().catch(softFail("immigration-by-state/asylum", [])),
    getFearMonths().catch(softFail("immigration-by-state/fear", [])),
    getI140Places(i140PlaceOfState(code)).catch(softFail("immigration-by-state/i140", [])),
    getOhssYearbook().catch(softFail("immigration-by-state/yearbook", null)),
  ]);

  const postedAt = (form: string, subtype: string, office: string): number | null =>
    posted?.newest.find((r) => r.form === form && r.subtype === subtype && r.office === office)?.posted ?? null;
  const rows: OfficeFigures[] = offices.map((office) => {
    const eb = i485?.offices.find((o) => o.code === office.code);
    return {
      office,
      n400: postedAt("N-400", N400_CIVILIAN, office.code),
      family485: postedAt("I-485", FAMILY_I485, office.code),
      waiting: [
        { label: "N-400 waiting", n: n400?.offices.find((o) => o.code === office.code)?.pending },
        { label: "I-130 waiting", n: i130?.offices.find((o) => o.code === office.code)?.pending },
        { label: "Job-based I-485 waiting", n: eb?.empPending },
        { label: "Family-based I-485 waiting", n: eb?.famPending },
      ],
    };
  });

  const answer = answerFor(code, rows);
  const n400Rows: BarRow[] = rows
    .filter((r) => r.n400 !== null)
    .sort((a, b) => b.n400! - a.n400!)
    .map((r) => {
      const href = n400OfficeHref(r.office.code) ?? officeHref(r.office.code) ?? undefined;
      return {
        key: r.office.code,
        href,
        label: href ? <IntentLink href={href} className="link">{r.office.name}</IntentLink> : r.office.name,
        sub: r.office.in === code ? undefined : `In ${US_STATE_NAMES[r.office.in] ?? r.office.in}`,
        value: r.n400,
        text: monthsPhrase(r.n400!),
        tone: "blue",
      };
    });
  const usMiddle = middleOf(posted?.newest.flatMap((r) => (r.form === "N-400" && r.subtype === N400_CIVILIAN && r.posted !== null ? [r.posted] : [])) ?? []);
  const postedDay = posted ? longDate(posted.published) : null;
  const quarterEnd = i485 ? longDate(i485.quarterEnd) : null;

  const courts = courtsDoc ? courtsWaitingIn(courtsDoc, code) : null;
  const courtRows: BarRow[] = (courts ?? []).map((c) => ({
    key: c.code,
    href: courtHref(c),
    label: <IntentLink href={courtHref(c)} className="link">{c.title}</IntentLink>,
    sub: c.median_days === null ? undefined : `Half within ${formatDays(c.median_days)} from the court receiving a case to its decision`,
    value: c.pending,
    text: formatInt(c.pending),
    tone: "yellow",
  }));

  const asylum = asylumOfficesFor(code);
  const waitingDay = Object.keys(ASYLUM_COUNTS.all.waiting).sort().at(-1)!;

  const facilities = detention ? detention.facilities.filter((f) => f.state === code) : [];
  const held = facilities.reduce((sum, f) => sum + f.adp, 0);

  const perm = stats?.byState?.find((s) => s.state === code);
  const profile = profilesForWindow(profiles, stats?.sourceFiles).find((p) => p.state === code);
  const slugs = profile ? await occupationSlugs(profile.topOccupations.map((o) => o.key)) : new Map<string, string>();
  const layoffs = WARN_STATE_NAMES[code] ? warn?.states.find((s) => s.state === code) : undefined;
  const ranksFirms = firms ? rankedStates(firms).includes(code) : false;

  const officeNames = andWords(offices.map((o) => (o.in === code ? o.name : `${o.name} (in ${US_STATE_NAMES[o.in] ?? o.in})`)));
  const faqs = [
    { q: `Which USCIS field offices serve ${place}?`, a: `${officeNames}. USCIS assigns an office by ZIP code, and your interview notice names yours.` },
    {
      q: `How long does the N-400 take in ${place}?`,
      a: rows.some((r) => r.n400 !== null)
        ? `${rows.filter((r) => r.n400 !== null).map((r) => `${r.office.name}: ${monthsPhrase(r.n400!)}`).join(", ")}, as USCIS posts it${postedDay ? ` on ${postedDay}` : ""}. That's the time within which it finished 8 in 10 of the cases it decided lately.`
        : "USCIS posts no N-400 time for the offices that serve it.",
    },
    ...(courts?.length
      ? [{ q: `Where are the immigration courts in ${place}?`, a: `${andWords(courts.map((c) => c.place))}. The court is the one your hearing notice names.` }]
      : []),
    { q: `Which asylum office covers ${place}?`, a: `${andWords(asylum.map(asylumOfficeServing))}, by USCIS's list of ZIP codes.` },
  ];

  const dataset = datasetSchemaFor(SITE_URL, ["eoir-courts"], {
    name: `${name} immigration offices and courts`,
    description: descriptionOf(code),
    url: `${SITE_URL}${path}`,
    variableMeasured: ["USCIS posted processing time", "applications waiting", "immigration court cases waiting", "people in detention", "PERM certifications"],
  });

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={dataset} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <CrumbData path={path} name={name} />
      <header className="max-w-3xl">
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{`USCIS field offices and immigration courts in ${place}`}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        {postedDay ? <p className="mt-1 text-sm text-muted-foreground">{`Posted by USCIS on ${postedDay}.`}</p> : null}{" "}
        <AnswerShare line={answer} path={path} />
      </header>{" "}
      <StageClosingBox stage="uscis" source="immigration-by-state" className="mt-6 max-w-5xl" />{" "}
      <section aria-labelledby="offices-title" className="mt-10">
        <h2 id="offices-title" className={SECTION_TITLE}>
          {`USCIS field offices that serve ${place}`}
        </h2>{" "}
        {n400Rows.length > 1 ? (
          <div className="mt-4 max-w-3xl">
            <p className="text-base font-bold">
              <KeepWhole>Posted N-400 time at each office</KeepWhole>
            </p>{" "}
            <BarRows rows={n400Rows} label={`Posted N-400 time at each field office that serves ${place}`} className="mt-3" />{" "}
            {usMiddle !== null ? (
              <p className="mt-3 text-sm text-muted-foreground">
                <KeepWhole>{`The middle US field office posts ${monthsPhrase(usMiddle)} for an N-400.`}</KeepWhole>
              </p>
            ) : null}
          </div>
        ) : null}{" "}
        <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
          <KeepWhole>{`The posted times are USCIS's: it finished 8 in 10 cases within them.${quarterEnd ? ` The counts are waiting applications on ${quarterEnd}.` : ""}`}</KeepWhole>{" "}
          <a href={SERVICE_AREAS_SOURCE} target="_blank" rel="noopener noreferrer" className="link">
            USCIS assigns the office by ZIP code
          </a>
          {`, as its list of ${longDate(SERVICE_AREAS_AS_OF)} had it.`}
        </p>{" "}
        <ul className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => (
            <li key={r.office.code} className="border-2 border-border bg-card p-5">
              <h3 className={CARD_TITLE}>{`${r.office.name} field office`}</h3>{" "}
              <p className="mt-1 text-sm text-muted-foreground">
                {r.office.in === code ? `In ${r.office.city}.` : `In ${r.office.city}, ${US_STATE_NAMES[r.office.in] ?? r.office.in}.`}{" "}
                {coverage(code, r.office, offices.length)}
              </p>{" "}
              {r.n400 === null && r.family485 === null && r.waiting.every((w) => w.n === null || w.n === undefined) ? (
                <p className="mt-3 text-sm text-soft">
                  <KeepWhole>{"USCIS lists no posted time or quarterly count for this office."}</KeepWhole>
                </p>
              ) : null}{" "}
              <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
                {r.n400 !== null ? (
                  <div>
                    <dt className="text-muted-foreground"><KeepWhole>N-400 posted time</KeepWhole></dt>{" "}
                    <dd className="font-heading text-lg font-bold">{monthsPhrase(r.n400)}</dd>
                  </div>
                ) : null}{" "}
                {r.family485 !== null ? (
                  <div>
                    <dt className="text-muted-foreground"><KeepWhole>Family I-485 posted time</KeepWhole></dt>{" "}
                    <dd className="font-heading text-lg font-bold">{monthsPhrase(r.family485)}</dd>
                  </div>
                ) : null}{" "}
                {r.waiting.map((w) =>
                  w.n === null || w.n === undefined ? null : (
                    <div key={w.label}>
                      <dt className="text-muted-foreground"><KeepWhole>{w.label}</KeepWhole></dt>{" "}
                      <dd className="font-bold tabular-nums">{formatInt(w.n)}</dd>
                    </div>
                  ),
                )}
              </dl>{" "}
              {r.office.counties.length + r.office.parts.length > 0 && offices.length > 1 ? (
                <details className="group/fold mt-2">
                  <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                    {`Which ${countyWords(code, 2)}`} <FoldCaret />
                  </summary>{" "}
                  <p className="text-sm leading-relaxed text-soft">
                    {r.office.counties.join(", ")}
                    {r.office.parts.length ? `${r.office.counties.length ? ". " : ""}In part: ${r.office.parts.join(", ")}` : ""}
                    .
                  </p>
                </details>
              ) : null}{" "}
              <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
                {officeHref(r.office.code) ? (
                  <IntentLink href={officeHref(r.office.code)!} className="link inline-flex min-h-11 items-center font-bold">
                    <KeepWhole>I-485 at this office</KeepWhole>
                  </IntentLink>
                ) : null}{" "}
                {n400OfficeHref(r.office.code) ? (
                  <IntentLink href={n400OfficeHref(r.office.code)!} className="link inline-flex min-h-11 items-center font-bold">
                    <KeepWhole>N-400 at this office</KeepWhole>
                  </IntentLink>
                ) : null}
              </p>{" "}
            </li>
          ))}
        </ul>
      </section>{" "}
      {courts ? (
        <section aria-labelledby="courts-title" className="mt-12">
          <h2 id="courts-title" className={SECTION_TITLE}>
            {`Immigration courts in ${place}`}
          </h2>{" "}
          {courts.length ? (
            <>
              <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
                {`Cases waiting at each, in EOIR's file of ${longDate(courtsDoc!.as_of)}. Your hearing notice names your court.`}
              </p>{" "}
              <BarRows rows={courtRows} label={`Cases waiting at each immigration court in ${place}`} className="mt-5 max-w-3xl" />
            </>
          ) : (
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">{`EOIR's case file lists no immigration court in ${place}.`}</p>
          )}{" "}
          <IntentLink href={COURTS_PATH} className="link mt-2 inline-flex min-h-11 items-center font-bold">
            Every immigration court
          </IntentLink>
        </section>
      ) : null}{" "}
      <section aria-labelledby="asylum-title" className="mt-12 max-w-5xl">
        <h2 id="asylum-title" className={SECTION_TITLE}>
          {`Asylum office for ${place}`}
        </h2>{" "}
        <FactRows
          className="mt-3"
          rows={asylum.map((o) => {
            const waiting = ASYLUM_COUNTS.offices.find((c) => c.id === o.id)?.waiting[waitingDay];
            return {
              label: asylumOfficeLabel(o),
              body: waiting === undefined ? "Its counts aren't in USCIS's published file." : `${formatInt(waiting)} asylum applications waiting on ${longDate(waitingDay)}.`,
            };
          })}
        />{" "}
        {asylum.some((o) => o.id === "houston") ? (
          <p className="mt-2 text-base leading-relaxed text-soft">
            <KeepWhole>{`${SAN_ANTONIO_NOTE} USCIS has published no counts for San Antonio.`}</KeepWhole>
          </p>
        ) : null}{" "}
        {asylum.length > 1 ? <p className="mt-2 text-sm text-muted-foreground">{`Which one is yours depends on your ZIP code.`}</p> : null}{" "}
        {asylum.filter((o) => asylumYears(asylumMonths, o.name).length).map((o) => (
          <div key={o.id} className="mt-6">
            <h3 className={CARD_TITLE}>{`${o.name} asylum office, year by year`}</h3>{" "}
            <p className="mt-1 text-base leading-relaxed text-soft">
              <KeepWhole>{ASYLUM_YEARS_NOTE}</KeepWhole>
            </p>{" "}
            <div className="mt-3">
              <AsylumOfficeYears years={asylumYears(asylumMonths, o.name)} place={`the ${o.name} asylum office`} />
            </div>{" "}
            <details className="group/fold mt-4">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-base font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                Credible and reasonable fear screenings <FoldCaret />
              </summary>{" "}
              <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-6 [&>*]:min-w-0 lg:grid-cols-2">
                {SCREENINGS.map((sc) => (
                  <FearScreeningYears key={sc.id} years={fearYears(fearMonths, sc.id, o.name)} screening={sc.id} place={`the ${o.name} asylum office`} />
                ))}
              </div>
            </details>
          </div>
        ))}{" "}
        <p className="mt-2 flex flex-wrap gap-x-4">
          <IntentLink href={`/uscis-processing-times/i-589#${ASYLUM_BY_OFFICE_ID}`} className="link inline-flex min-h-11 items-center font-bold">
            <KeepWhole>Every asylum office and its I-589 counts</KeepWhole>
          </IntentLink>{" "}
          <IntentLink href={`/uscis-processing-times/i-589#${ASYLUM_HISTORY_ID}`} className="link inline-flex min-h-11 items-center font-bold">
            Every office, year by year
          </IntentLink>
        </p>
      </section>{" "}
      {detention ? (
        <section aria-labelledby="detention-title" className="mt-12 max-w-3xl">
          <h2 id="detention-title" className={SECTION_TITLE}>
            {`ICE detention in ${place}`}
          </h2>{" "}
          <p className="mt-3 text-base leading-relaxed text-soft">
            {facilities.length
              ? `${formatInt(Math.round(held))} people on an average day of fiscal year ${detention.fy} at ${formatInt(facilities.length)} ${facilities.length === 1 ? "facility" : "facilities"} holding anyone when ICE pulled its data.`
              : `ICE's fiscal year ${detention.fy} figures list no detention facility in ${place}.`}
          </p>{" "}
          <IntentLink
            href={facilities.length && searchOn() ? searchRows("ice-facilities", { state: code }) : ICE_DETENTION_PATH}
            className="link mt-2 inline-flex min-h-11 items-center font-bold"
          >
            {facilities.length ? "Each facility" : "ICE detention figures"}
          </IntentLink>
        </section>
      ) : null}{" "}
      <StateI140 rows={i140} place={i140PlaceOfState(code)} inPlace={place} />{" "}
      {perm || layoffs ? (
        <section aria-labelledby="work-title" className="mt-12 max-w-3xl">
          <h2 id="work-title" className={SECTION_TITLE}>
            <KeepWhole>{`PERM and work in ${place}`}</KeepWhole>
          </h2>{" "}
          <FactRows
            className="mt-3"
            rows={[
              ...(perm
                ? [
                    {
                      label: "PERM certifications",
                      body: `${formatInt(perm.certified)} certified of ${formatInt(perm.total)} filings in DOL's quarterly disclosure files.${perm.medianAnnualWage ? ` Typical wage ${formatDollars(perm.medianAnnualWage)} a year.` : ""}`,
                    },
                  ]
                : []),
              ...(profile?.topEmployers.length
                ? [
                    {
                      label: "Top employers",
                      body: (
                        <ul>
                          {profile.topEmployers.slice(0, LEADERS).map((e) => (
                            <li key={e.key}>
                              <IntentLink href={entityHref("employer", e.key)} className="link inline-flex min-h-11 items-center">
                                {e.label}
                              </IntentLink>{" "}
                              {`${formatInt(e.count)} filings`}{" "}
                            </li>
                          ))}
                        </ul>
                      ),
                    },
                  ]
                : []),
              ...(profile?.topOccupations.length
                ? [
                    {
                      label: "Top jobs",
                      body: (
                        <ul>
                          {profile.topOccupations.slice(0, LEADERS).map((o) => {
                            const slug = slugs.get(socGroup(o.key) ?? "");
                            return (
                              <li key={o.key}>
                                {slug ? (
                                  <IntentLink href={entityHref("occupation", slug)} className="link inline-flex min-h-11 items-center">
                                    {o.label}
                                  </IntentLink>
                                ) : (
                                  <span>{o.label}</span>
                                )}{" "}
                                {`${formatInt(o.count)} filings`}{" "}
                              </li>
                            );
                          })}
                        </ul>
                      ),
                    },
                  ]
                : []),
              ...(layoffs && warn
                ? [
                    {
                      label: "Layoff notices",
                      body: `${formatInt(layoffs.notices)} ${layoffs.notices === 1 ? "notice" : "notices"} from ${warnStateName(code)} dated in ${monthYear(warn.month)}${layoffs.counted ? `, ${formatInt(layoffs.workers)} workers in the ${formatInt(layoffs.counted)} that give a count` : ""}.`,
                    },
                  ]
                : []),
            ]}
          />{" "}
          <p className="mt-2 flex flex-wrap gap-x-4">
            <IntentLink href="/perm-by-state" className="link inline-flex min-h-11 items-center font-bold">
              <KeepWhole>PERM filings by state</KeepWhole>
            </IntentLink>{" "}
            {layoffs ? (
              <IntentLink href="/layoffs" className="link inline-flex min-h-11 items-center font-bold">
                Layoff notices
              </IntentLink>
            ) : null}{" "}
            {ranksFirms ? (
              <IntentLink href={`/law-firm-rankings/${stateSlug(code)}`} className="link inline-flex min-h-11 items-center font-bold">
                {`Busiest immigration law firms in ${place}`}
              </IntentLink>
            ) : null}
          </p>
        </section>
      ) : null}{" "}
      <StateGreenCards rows={yearbook?.states.filter((r) => r.state === name) ?? []} place={place} />{" "}
      <section aria-labelledby="faq-title" className="mt-12 max-w-3xl">
        <h2 id="faq-title" className={SECTION_TITLE}>
          Common questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}
      <IntentLink href={IMMIGRATION_STATES_PATH} className="link mt-6 inline-flex min-h-11 items-center font-bold">
        Every state
      </IntentLink>
      <DataProvenance
        datasets={STATE_PAGE_DATASETS}
        className="mt-10"
      />
    </div>
  );
}
