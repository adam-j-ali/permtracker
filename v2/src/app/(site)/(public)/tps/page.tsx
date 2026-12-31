import type { Metadata } from "next";
import { ShareFormDates } from "@/components/community/ShareFormDates";
import { SectionFold } from "@/components/ui/section-fold";
import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION } from "@/lib/paroleTravel";
import Link from "next/link";
import { Fragment, type ReactNode } from "react";
import { ArrowRightIcon, ArrowSquareOutIcon, ScalesIcon } from "@phosphor-icons/react/ssr";

import { DateTimeline, type TimelineDates } from "@/components/data/DateTimeline";
import { Fold, FoldList } from "@/components/data/Fold";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { ToolPageFooter } from "@/components/tools/ToolPageFooter";
import { ToneBadge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { TpsDecisions } from "@/components/uscis/TpsFigures";
import { DocRow } from "@/components/policy/DocRow";
import { KeepWhole } from "@/components/ui/keep-whole";
import { tpsPostedTimes } from "@/lib/caseStepFigures";
import { listPolicyNotices, type PolicyNotice } from "@/lib/db/policyNotices";
import { getTpsApplications } from "@/lib/db/uscisFigures";
import { getUscisPosted } from "@/lib/db/uscisPosted";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { openGraphBaseNoImage } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE, fitTitle, metadataTitle } from "@/lib/pageTitle";
import { getFAQPageSchema } from "@/lib/structuredData";
import { easternDay } from "@/lib/time";
import { NewTabLink } from "@/components/ui/new-tab-link";
import { api } from "@convex/_generated/api";
import { queryStatic } from "@/lib/convexStatic";
import { softFail } from "@/lib/softRead";
import { TpsFollowForm } from "@/components/policy/TpsFollowForm";
import { courtOrderGroups, newerNotices, openWindows, tpsCsv, tpsNews, tpsRows, type TpsRow } from "@/lib/tpsPage";
import { CsvLink } from "@/components/ui/csv-link";
import { monthsPhrase, pickFormRow } from "@/lib/uscisQuarterlyShape";
import { longDate } from "@convex/lib/months";
import { workPermitLine } from "@convex/lib/tps";
import { ListPages } from "@/components/ui/list-pages";
import { PagePicture } from "@/components/ui/page-picture";
import { PhoneFold } from "@/components/ui/phone-fold";
import { AnswerShare } from "@/components/updates/AnswerShare";
import { andWords } from "@convex/lib/format";

/**
 * "Which countries have TPS, and until when?" Every country with a TPS designation in force at any time since January
 * 2025, where it stands today, whether a re-registration window is open, and the court orders that moved or held the
 * dates, all from the one record the TPS road reads (convex/lib/tpsDesignations.ts: the Federal Register's notices,
 * USCIS's country pages and the Supreme Court's docket, each dated there). Then USCIS's time for the I-821.
 */

const PATH = "/tps";
const TITLE = "Temporary Protected Status (TPS) Countries and Dates";
const DESCRIPTION =
  "Every TPS country, the day its TPS ends, re-registration, the court orders, and how many TPS applications USCIS approves each quarter.";

// The page's own card (opengraph-image.tsx beside this file) fills og:image and twitter:image; segment-level, so the
// root layout's twitter image doesn't win.
export const metadata: Metadata = {
  title: metadataTitle(fitTitle(TITLE, [(n) => n])),
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: { ...openGraphBaseNoImage, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  twitter: { card: "summary_large_image" },
};

// A termination's day passing changes a row, and USCIS's posted times load twice a day: an hour bounds the page.
export const revalidate = 3600;

const day = (iso: string) => longDate(iso) ?? iso;
const EXTERNAL = { target: "_blank", rel: "noopener noreferrer" } as const;

/** What a country's row says about how long its TPS lasts, in one sentence. */
function untilLine(r: TpsRow): string {
  const { d } = r;
  if (r.state === "ending") return `DHS terminated it. TPS for ${d.name} ends ${day(r.until!)}.`;
  if (d.continues && d.period) {
    return `The last notice's period ran to ${day(d.period.to)}. USCIS says people with TPS keep it, with work authorization, until DHS announces more.`;
  }
  return d.period ? `Designated through ${day(d.period.to)}.` : `Designated for TPS.`;
}

/** What a country's row says about re-registering, in one sentence. */
function windowLine(r: TpsRow): string {
  const w = r.window;
  if (!w) return "No re-registration: the designation is terminated.";
  if (w.state === "open") return `Re-registration is open through ${day(w.closes)}.`;
  if (w.state === "upcoming") return `Re-registration opens ${day(w.opens)} and closes ${day(w.closes)}.`;
  return `No window open. The last one ran from ${day(w.opens)} to ${day(w.closes)}.`;
}

/** Above a country's dates when the Federal Register has printed, or filed to print, a later notice than theirs. */
function NewerNotice({ notice }: { notice: PolicyNotice | undefined }) {
  if (!notice) return null;
  return (
    <p className="font-bold">
      {`A newer notice is dated ${day(notice.publicationDate)}. The dates here come from the one before it. `}
      <a href={notice.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
        Read the newer notice
      </a>
    </p>
  );
}

/**
 * A country's card: on a phone it closes to its name and date, and opens to the dates, the notice and the links; from
 * 640px the name sits beside them as a column. A card with something to act on now (an open or coming re-registration
 * window, a newer notice) stays open. The name is printed once, so the header is the fold's title at both widths.
 */
function CountryCard({ header, act, children }: { header: ReactNode; act: boolean; children: ReactNode }) {
  if (act) {
    return (
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[13rem_1fr] sm:gap-6 [&>*]:min-w-0">
        <div>{header}</div> <div>{children}</div>
      </div>
    );
  }
  return (
    <PhoneFold anchored title={header} className="sm:relative sm:pl-[14.5rem] [&>summary]:sm:absolute [&>summary]:sm:left-0 [&>summary]:sm:top-0 [&>summary]:sm:w-[13rem] [&>summary]:sm:items-start">
      <div className="max-sm:pt-2">{children}</div>
    </PhoneFold>
  );
}

/** The one thing more a closed card says, where the record has a court order for the country. */
function CourtMark({ row }: { row: TpsRow }) {
  if (!row.d.courts?.length) return null;
  return (
    <span className="flex items-center gap-1.5 text-sm font-semibold sm:hidden">
      <ScalesIcon aria-hidden="true" weight="bold" className="size-4" />
      Court order
    </span>
  );
}

export default async function TpsPage() {
  const today = easternDay();
  const { now, ended } = tpsRows(today);
  const open = openWindows(now);
  const orders = courtOrderGroups();
  // Every read of the figures throws on a failure, so the page keeps its last good render: without the notices it can't
  // tell whether a country's dates are still its newest. The follow form is left out while its switch can't be read.
  const [posted, quarter, tps, notices, followOpen] = await Promise.all([
    getUscisPosted(),
    getUscisFormQuarter(),
    getTpsApplications(),
    listPolicyNotices(),
    queryStatic(api.policyAlerts.tpsOpen, {}, revalidate).catch(softFail("tps.followOpen", false)),
  ]);
  const news = tpsNews(notices);
  const newer = newerNotices(notices);
  const times = tpsPostedTimes(posted, today);
  const i821 = quarter ? pickFormRow(quarter.forms, { form: "I-821" }) : null;

  const nowNames = now.map((r) => (r.state === "ending" ? `${r.d.name} (until ${day(r.until!)})` : r.d.name));
  // A country with a newer notice than the one its dates came from is named beside the answer, never left as current.
  const unread = [...now, ...ended].filter((r) => newer.has(r.d.country));
  const unreadLine = unread.length > 0 ? ` A newer Federal Register notice names ${andWords(unread.map((r) => r.d.name))}, and its dates aren't on this page yet: read the notice below first.` : "";
  const answer = `${now.length} countries have TPS today: ${andWords(nowNames)}.${unreadLine}`;
  const windowAnswer =
    open.length === 0
      ? "No re-registration window is open."
      : open.map((r) => (r.window!.state === "open" ? `Re-registration for ${r.d.name} is open through ${day(r.window!.closes)}.` : `Re-registration for ${r.d.name} opens ${day(r.window!.opens)}.`)).join(" ");
  const newestOrder = orders[0];
  const eadTimes = times ? now.filter((r) => times.ead[r.d.country]).map((r) => `${monthsPhrase(times.ead[r.d.country]!.min)} for ${r.d.name}`) : [];

  // The time line's rows, each country whose record holds an end day: the ones still ahead first, soonest first, then
  // the ended ones, newest first. A designation that continues until DHS announces more has no end day, so it's named
  // under the line instead of drawn.
  const byEnd = (a: { until?: string | null; d: { name: string } }, b: { until?: string | null; d: { name: string } }) =>
    a.until!.localeCompare(b.until!) || a.d.name.localeCompare(b.d.name);
  const dated: TimelineDates[] = [...now.filter((r) => r.until).sort(byEnd), ...ended.filter((r) => r.until).sort((a, b) => byEnd(b, a))]
    .map((r) => ({
      key: r.d.country,
      label: r.d.name,
      to: r.until!,
      text: r.state === "ended" ? `Ended ${day(r.until!)}` : r.state === "ending" ? `Ends ${day(r.until!)}` : `Designated through ${day(r.until!)}`,
      court: (r.d.courts?.length ?? 0) > 0,
      ...(newer.has(r.d.country) ? { note: "A newer notice is out, and its dates aren't here yet." } : {}),
    }));
  // Said apart: a country that still has TPS with no end day, and one that ended with none, aren't one list.
  const undated = [
    { rows: now, label: "Still on, with no end day" },
    { rows: ended, label: "Ended, with no end day" },
  ]
    .map((g) => ({ label: g.label, names: g.rows.filter((r) => !r.until).map((r) => r.d.name) }))
    .filter((g) => g.names.length > 0);

  const faqs = [
    {
      q: "What is Temporary Protected Status?",
      a: "TPS lets nationals of a country the Secretary of Homeland Security designates stay and work in the U.S. for a set period, because of conditions there such as armed conflict or a disaster. People apply on Form I-821, and re-register in a window the Federal Register sets for each new period.",
    },
    { q: "Which countries have TPS now?", a: `${answer} TPS has ended for ${ended.length} other countries designated at some time since January 2025.` },
    { q: "Is a TPS re-registration window open?", a: windowAnswer },
    { q: PAROLE_TRAVEL_QUESTION, a: PAROLE_TRAVEL_ANSWER },
    ...(newestOrder
      ? [
          {
            q: "Did a court change any TPS dates?",
            a: `The newest order here is from ${day(newestOrder.day)}: ${newestOrder.court} (${newestOrder.cites}), on ${andWords(newestOrder.countries.map((c) => c.name))}. Every order the sources name is listed on this page with its date.`,
          },
        ]
      : []),
    {
      q: "How long does an I-821 take?",
      a: i821?.medianMonths
        ? `USCIS's median for the I-821s it decided in the quarter to ${day(quarter!.quarterEnd)} was ${monthsPhrase(i821.medianMonths)}.`
        : "USCIS's quarterly figures for the I-821 are on its processing times page.",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <header>
        <PagePicture name="shield" />{" "}
        <h1 className={PAGE_TITLE}>TPS countries and dates</h1>{" "}
        {/* The same sentences as `answer`; a phone lists the countries one to a line. */}
        <div className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <p className="sm:inline">
            <KeepWhole>{`${now.length} countries have TPS today:`}</KeepWhole>
          </p>{" "}
          <ul className="max-sm:my-1 max-sm:list-disc max-sm:pl-5 sm:inline">
            {nowNames.map((name, i) => (
              <Fragment key={name}>
                <li className="sm:inline">
                  <KeepWhole>{name}</KeepWhole>
                  <span className="max-sm:hidden">{i < nowNames.length - 2 ? "," : i === nowNames.length - 2 ? " and" : "."}</span>
                </li>{" "}
              </Fragment>
            ))}
          </ul>
          <p className="sm:inline">
            <KeepWhole>{`${unreadLine.trim()} ${windowAnswer}`.trim()}</KeepWhole>
          </p>
        </div>{" "}
        <AnswerShare line={`${day(today)}: ${answer}`} path="/tps" />
      </header>{" "}
      {/* The drawing leads: every country on one time line, then each in words. */}
      {dated.length > 0 ? (
        <section id="timeline" className="mt-10 max-w-4xl scroll-mt-24" aria-labelledby="timeline-title">
          <h2 id="timeline-title" className={SECTION_TITLE}>
            <KeepWhole>When each TPS ends</KeepWhole>
          </h2>{" "}
          <div className="mt-4">
            <DateTimeline rows={dated} today={today} noun="countries" label="Countries by the day TPS ends" phonePerPage={5} />
          </div>{" "}
          {undated.map((g) => (
            <Fragment key={g.label}>
              {" "}
              <p className="mt-2 text-base text-soft">{`${g.label}, so not drawn: ${andWords(g.names)}.`}</p>
            </Fragment>
          ))}
        </section>
      ) : null}{" "}
      <section id="now" className="mt-10 scroll-mt-24" aria-labelledby="now-title">
        <h2 id="now-title" className={SECTION_TITLE}>
          Countries with TPS now
        </h2>{" "}
        <ul className="object mt-4 divide-y-2 divide-border">
          {now.map((r) => {
            const time = times?.i821[r.d.country];
            const permits = workPermitLine(r.d, today, day);
            return (
              <Fragment key={r.d.country}>
                {" "}
                <li id={`tps-${r.d.country.toLowerCase()}`} className="scroll-mt-24 p-4 sm:p-5">
                  <CountryCard
                    act={newer.has(r.d.country) || (r.window !== null && r.window.state !== "closed")}
                    header={
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2 sm:flex-col sm:items-start">
                        <h3 className="font-heading text-xl font-bold">{r.d.name}</h3>{" "}
                        {r.state === "ending" ? (
                          <ToneBadge tone="warn">{`Ends ${day(r.until!)}`}</ToneBadge>
                        ) : (
                          <ToneBadge tone="good">In force</ToneBadge>
                        )}{" "}
                        <CourtMark row={r} />
                      </div>
                    }
                  >
                    <div className="space-y-1 text-base leading-relaxed">
                      <NewerNotice notice={newer.get(r.d.country)} />{" "}
                      <p>
                        <KeepWhole>{untilLine(r)}</KeepWhole>
                      </p>{" "}
                      <p>
                        <KeepWhole>{windowLine(r)}</KeepWhole>
                      </p>{" "}
                      {permits ? (
                        <p>
                          <KeepWhole>{permits}</KeepWhole>
                        </p>
                      ) : null}{" "}
                      {time ? (
                        <p>
                          <KeepWhole>{`USCIS's posted time for an I-821 from ${r.d.name}: ${monthsPhrase(time.min)}, at ${time.where} (posted ${day(time.postedOn)}).`}</KeepWhole>
                        </p>
                      ) : null}{" "}
                      <p className="flex flex-wrap gap-x-5 text-sm">
                        <a href={r.d.notice.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
                          {`${r.d.notice.citation}, ${day(r.d.notice.published)}`}
                        </a>{" "}
                        {r.d.uscis ? (
                          <a href={r.d.uscis.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
                            {`USCIS's ${r.d.name} page, updated ${day(r.d.uscis.updated)}`}
                          </a>
                        ) : null}
                      </p>
                    </div>
                  </CountryCard>
                </li>
              </Fragment>
            );
          })}
        </ul>{" "}
        <div className="mt-6">
          <Link href="/uscis-case-status/i-821" className={buttonVariants({ variant: "default", size: "lg" })}>
            <KeepWhole>Check an I-821 receipt</KeepWhole>
            <ArrowRightIcon weight="bold" aria-hidden="true" />
          </Link>{" "}
          <p className="mt-2 text-sm text-muted-foreground">
            <KeepWhole>{"Read its status on USCIS's own Case Status page, and get an email when it changes."}</KeepWhole>
          </p>
        </div>
      </section>{" "}
      {/* The countries with TPS now first: theirs are the notices still to come. */}
      {followOpen ? (
        <TpsFollowForm countries={[...now, ...ended].map((r) => ({ value: r.d.country, label: r.d.name }))} className="mt-10 max-w-4xl" />
      ) : null}{" "}
      <section id="ended" className="mt-12 scroll-mt-24" aria-labelledby="ended-title">
        <SectionFold headingId="ended-title" headingClass="" foldOnWide title="Countries whose TPS ended" line={`${ended.length} countries, the latest end first.`}>
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
          <KeepWhole>{`Each was designated at some time since January 2025. The latest end first.`}</KeepWhole>
        </p>{" "}
        <ul id="ended-list" className="mt-4 divide-y divide-border border-y-2 border-border">
          {ended.map((r) => {
            const moved = r.d.noticeEndsOn && r.d.noticeEndsOn !== r.until;
            const cited = r.d.courts?.[r.d.courts.length - 1]?.cites;
            const ended = r.until ? `Ended ${day(r.until)}` : "Terminated";
            return (
              <Fragment key={r.d.country}>
                {" "}
                <li id={`tps-${r.d.country.toLowerCase()}`} className="scroll-mt-24 py-3">
                  <CountryCard
                    act={newer.has(r.d.country)}
                    header={
                      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
                        <h3 className="font-heading text-lg font-bold">{r.d.name}</h3>{" "}
                        <ToneBadge tone="flat" className="sm:hidden">
                          {ended}
                        </ToneBadge>{" "}
                        <CourtMark row={r} />
                      </div>
                    }
                  >
                    <div className="text-base leading-relaxed">
                      <NewerNotice notice={newer.get(r.d.country)} />{" "}
                      <p className="font-bold max-sm:hidden">{ended}</p>{" "}
                      {moved ? (
                        <p>
                          <KeepWhole>{`The Federal Register notice set ${day(r.d.noticeEndsOn!)}.`}</KeepWhole>{" "}
                          {r.until ? (
                            <KeepWhole>{`USCIS's page gives ${day(r.until)}${cited ? `, citing ${cited}` : ""}.`}</KeepWhole>
                          ) : r.d.uscis ? (
                            <KeepWhole>{`USCIS's page says: “${r.d.uscis.words}”`}</KeepWhole>
                          ) : null}
                        </p>
                      ) : null}{" "}
                      <p className="flex flex-wrap gap-x-5 text-sm">
                        <a href={r.d.notice.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
                          {`${r.d.notice.citation}, ${day(r.d.notice.published)}`}
                        </a>{" "}
                        {r.d.uscis ? (
                          <a href={r.d.uscis.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
                            {`USCIS's ${r.d.name} page`}
                          </a>
                        ) : null}
                      </p>
                    </div>
                  </CountryCard>
                </li>
              </Fragment>
            );
          })}
        </ul>{" "}
        {/* Paged at every width; every country stays in the page. */}
        <ListPages listId="ended-list" total={ended.length} perPage={12} phonePerPage={6} paramKey="ended" noun="countries" />{" "}
        <CsvLink className="mt-4" csv={tpsCsv()} filename="tps-countries.csv" />
      </SectionFold>
      </section>{" "}
      {orders.length > 0 ? (
        <section id="courts" className="mt-12 scroll-mt-24" aria-labelledby="courts-title">
          <SectionFold headingId="courts-title" headingClass="" foldOnWide title="Court orders on TPS dates" line={`${orders.length} ${orders.length === 1 ? "order" : "orders"}, the newest ${day(orders[0]!.day)}.`}>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-muted-foreground">
            The newest first, each as the court&apos;s docket or USCIS&apos;s country page words it.
          </p>{" "}
          <ol id="court-list" className="mt-4 space-y-4">
            {orders.map((o) => (
              <Fragment key={`${o.day}|${o.cites}`}>
                {" "}
                <li className="max-w-3xl bg-tint p-4">
                  <p className="text-sm text-muted-foreground">
                    <span className="font-mono">{day(o.day)}</span>
                    {" · "}
                    {o.court}
                    {" · "}
                    {andWords(o.countries.map((c) => c.name))}
                  </p>{" "}
                  <p className="mt-1 text-base leading-relaxed">
                    {o.words ? <KeepWhole>{`“${o.words}”`}</KeepWhole> : <KeepWhole>{"USCIS's page for each country cites it beside the day TPS ended there."}</KeepWhole>}
                  </p>{" "}
                  <p className="mt-1 flex flex-wrap gap-x-5 text-sm">
                    {o.words && new Set(o.countries.map((c) => c.url)).size === 1 ? (
                      <a href={o.countries[0]!.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center gap-1">
                        {o.cites}
                        <ArrowSquareOutIcon aria-hidden="true" />
                      </a>
                    ) : (
                      <>
                        <span className="inline-flex min-h-11 items-center">{o.cites}:</span>{" "}
                        {o.countries.map((c) => (
                          <Fragment key={c.name}>
                            <a href={c.url} {...EXTERNAL} className="link inline-flex min-h-11 items-center">
                              {c.name}
                            </a>{" "}
                          </Fragment>
                        ))}
                      </>
                    )}
                  </p>
                </li>
              </Fragment>
            ))}
          </ol>{" "}
          <ListPages listId="court-list" total={orders.length} perPage={10} phonePerPage={3} paramKey="orders" noun="orders" />
        </SectionFold>
        </section>
      ) : null}{" "}
      {news.length > 0 ? (
        <section id="news" className="mt-12 scroll-mt-24" aria-labelledby="news-title">
          <SectionFold headingId="news-title" headingClass="" foldOnWide title="The newest TPS notices" line={`${news.length} notices, the newest ${day(news[0]!.publicationDate)}.`}>
          <div className="mt-4 max-w-3xl border-2 border-border bg-card shadow-hard-sm">
            {news.map((n) => (
              <DocRow key={n.documentNumber} doc={n} today={today} />
            ))}
          </div>{" "}
          <p className="mt-2 text-base">
            <Link href="/policy-changes" className="link inline-flex min-h-11 items-center">
              Every immigration policy change, day by day
            </Link>
          </p>
        </SectionFold>
        </section>
      ) : null}{" "}
      <section id="i-821" className="mt-12 scroll-mt-24" aria-labelledby="i821-title">
        <SectionFold headingId="i821-title" headingClass="" foldOnWide title={<KeepWhole>How long an I-821 takes</KeepWhole>} line={i821?.medianMonths ? `USCIS's median: ${monthsPhrase(i821.medianMonths)}, in the quarter to ${day(quarter!.quarterEnd)}.` : "USCIS's median and posted times."}>
        <div className="mt-2 max-w-3xl space-y-2 text-base leading-relaxed">
          {i821?.medianMonths ? (
            <p>
              <KeepWhole>
                {`USCIS's median for the I-821s it decided in the quarter to ${day(quarter!.quarterEnd)}: ${monthsPhrase(i821.medianMonths)}` +
                  (i821.pending !== null ? `, with ${formatInt(i821.pending)} waiting at the quarter's end.` : ".")}
              </KeepWhole>
            </p>
          ) : (
            <p>
              <KeepWhole>{"USCIS's quarterly figures for the I-821 haven't loaded here yet."}</KeepWhole>
            </p>
          )}{" "}
          {eadTimes.length > 0 ? (
            <p>
              <KeepWhole>{`USCIS's posted time for a TPS work permit (I-765): ${andWords(eadTimes)}, posted ${day(posted!.published)}.`}</KeepWhole>
            </p>
          ) : null}{" "}
          {/* A bill, and said to be one. Read on congress.gov December 22, 2026. */}
          <p>
            <KeepWhole>{"A bill would change how a TPS work permit is extended. "}</KeepWhole>
            <NewTabLink inline href="https://www.congress.gov/bill/119th-congress/house-bill/11343">H.R. 11343</NewTabLink>
            <KeepWhole>
              {", the Work Permit Reform Act, was introduced on December 10, 2026 and sent to the House Judiciary Committee. It would keep a TPS work permit valid for as long as the person has TPS, and extend it automatically when the country's designation is extended and the renewal is filed in time. It isn't law. ("}
            </KeepWhole>
            <NewTabLink inline href="https://www.congress.gov/119/bills/hr11343/BILLS-119hr11343ih.pdf">Bill text</NewTabLink>
            {", read December 22, 2026.)"}
          </p>{" "}
          <p>
            <Link href="/uscis-processing-times/i-821" className="link inline-flex min-h-11 items-center">
              <KeepWhole>Every quarter of I-821 processing time and backlog</KeepWhole>
            </Link>{" "}
            <span className="block">
              <Link href="/uscis-processing-times/i-821#sample" className="link inline-flex min-h-11 items-center">
                <KeepWhole>How far USCIS has got with I-821s, month by month</KeepWhole>
              </Link>
            </span>
          </p>
        </div>
      </SectionFold>
      </section>{" "}
      <TpsDecisions tps={tps} />{" "}
      <section id="your-dates" aria-labelledby="your-dates-title" className="mt-12 scroll-mt-24">
        <h2 id="your-dates-title" className={SECTION_TITLE}>
          Add your TPS dates
        </h2>{" "}
        <ShareFormDates form="I-821" className="mt-2" />
      </section>{" "}
      <section className="mt-12">
        <h2 className={SECTION_TITLE}>Questions</h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}
      <FoldList className="mt-12 max-w-3xl sm:mt-12">
        <Fold title="Where this comes from" hint="The Federal Register, USCIS and the Supreme Court, read December 22, 2026">
          <p className="text-base leading-relaxed">
            Each date is the newest Federal Register notice&apos;s for its country, or USCIS&apos;s own country page where a
            court moved the day after the notice. Where the two disagree with nothing to explain it, no day is shown. Read
            on December 22, 2026:{" "}
            <a href="https://www.uscis.gov/humanitarian/temporary-protected-status" {...EXTERNAL} className="link">
              USCIS&apos;s TPS page
            </a>{" "}
            (updated December 17, 2026), each country&apos;s page and notice linked above, and{" "}
            <a href="https://www.supremecourt.gov/docket/docketfiles/html/public/26A841.html" {...EXTERNAL} className="link">
              the Supreme Court&apos;s docket
            </a>
            . The processing times are USCIS&apos;s, from its quarterly report and its processing times page. For advice on
            your own case, ask an immigration attorney.
          </p>
        </Fold>
      </FoldList>{" "}
      <p className="mt-8 max-w-3xl">
        Your country isn&apos;t listed? See which{" "}
        <Link href="/humanitarian-parole" className="link">
          humanitarian parole programs
        </Link>{" "}
        still take requests, and{" "}
        <Link href="/refugee-admissions" className="link">
          how many refugees have been admitted
        </Link>{" "}
        this year. If you came as a refugee or have asylum, see{" "}
        <Link href="/refugee-asylee-green-cards" className="link">
          how many green cards USCIS approves
        </Link>{" "}
        each month.
      </p>{" "}
      <ToolPageFooter
        guide={{ href: "/guides/re-registering-for-tps", label: "Re-registering for TPS" }}
        currentHref={PATH}
        reading={[
          { href: "/uscis-processing-times/i-821", label: "I-821 processing time", note: "USCIS's median and backlog, quarter by quarter" },
          { href: "/uscis-case-status/i-821", label: "I-821 case status", note: "how TPS cases have ended, and your receipt" },
          { href: "/daca", label: "DACA renewal", note: "when to file a DACA renewal, and how long it takes" },
          { href: "/tools/asylum-clock", label: "Asylum work permit clock", note: "when an asylum applicant can file for a work permit" },
        ]}
      />
    </div>
  );
}
