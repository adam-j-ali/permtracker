import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";
import { HourglassMediumIcon } from "@phosphor-icons/react/ssr";

import { UpdatesHere } from "@/components/updates/UpdatesHere";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { BarRows } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { PhoneFold } from "@/components/ui/phone-fold";
import { PageSection } from "@/components/data/PageSection";
import { Sparkline } from "@/components/data/Sparkline";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { BulletinAlertForm } from "@/components/tools/BulletinAlertForm";
import { FaqList } from "@/components/tools/FaqList";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { CrumbData } from "@/components/seo/CrumbData";
import { BOARD_COUNTRIES, getBulletinBoard } from "@/lib/db/bulletin";
import { getI140Trends } from "@/lib/db/publicData";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { getPostedReadings } from "@/lib/db/uscisPosted";
import { bulletinMonthLabel, classifyMove, COUNTRY_LABEL, moveLabel } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import { formatAsOf } from "@/lib/dolFormat";
import { EB1_FACTS, EB1_KINDS, EB1_SECTIONS, eb1Lead, eb1Posted } from "@/lib/eb1";
import { formatInt, formatShareOf } from "@/lib/format";
import { quartersFor, totalsFor } from "@/lib/i140Trends";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { officeTimes, sinceFirst } from "@/lib/postedOffices";
import { getI140ProcessingTime, PROCESSING_TIMES_SOURCE_URL } from "@/lib/processing-times/i140ProcessingTimes";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { approvedShareOfDecisions } from "@convex/lib/approval";
import { shiftMonth } from "@convex/lib/months";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { PagePicture } from "@/components/ui/page-picture";
import { AnswerShare } from "@/components/updates/AnswerShare";

/**
 * "How long does an EB-1 take, and who qualifies?" The first screen is USCIS's posted I-140 time for each of the three
 * EB-1 kinds with its date, then USCIS's approvals by kind, what the three ask for under 8 CFR 204.5, where the EB-1
 * line stands in the newest visa bulletin, and the bulletin alert.
 */

const PATH = "/eb-1-green-card";
const NAME = "EB-1 green card";
const TITLE = "EB-1 Processing Time and Requirements";
const DESCRIPTION =
  "EB-1A, EB-1B and EB-1C: USCIS's posted I-140 times, approval rates, who can file, and where the EB-1 visa bulletin line stands for each country.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-processing-times",
);

// The posted-times, reported-cases, bulletin and quarterly loaders each expire this page; a day bounds it otherwise.
export const revalidate = 86400;

const day = (iso: string) => formatAsOf(iso) ?? iso;
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

const NEXT = [
  { href: "/uscis-processing-times/i-140", label: "Every I-140 category's posted time" },
  { href: "/visa-bulletin", label: "This month's visa bulletin" },
  { href: "/tools/i140-trends", label: "I-140 approvals and denials by category, quarter by quarter" },
  { href: "/guides/eb1c-vs-l1a", label: "EB-1C and the L-1A: the manager's green card" },
  { href: "/tools/which-green-card", label: "Which green card fits your job" },
  { href: "/self-petition", label: "Filing for yourself: the EB-1A and the NIW" },
] as const;

const REPORTED_PREMIUM: Record<string, string> = {
  "with filing": "with premium processing",
  "after filing": "with premium added later",
  yes: "with premium processing",
  none: "without premium processing",
  "not given": "premium not said",
};

export default async function Eb1Page() {
  const [posted, trends, board, summary] = await Promise.all([
    // Throws on a failed read, so the page keeps its last good render rather than showing no posted time.
    Promise.all(EB1_KINDS.map((k) => getPostedReadings("I-140", k.posted))),
    getI140Trends().catch(softFail<Awaited<ReturnType<typeof getI140Trends>>>("eb-1-green-card/page.trends", [])),
    getBulletinBoard().catch(softFail("eb-1-green-card/page.board", null)),
    getReportedSummary().catch(softFail<ReportedSummary | null>("eb-1-green-card/page.summary", null)),
  ]);
  const times = posted.map((p) => officeTimes(p.readings, p.newest));
  const now = times.map(eb1Posted);
  const lead = eb1Lead(now, day);
  const premium = getI140ProcessingTime("EB-1")?.subtypes ?? [];

  const approvals = EB1_KINDS.map((k) => {
    const points = quartersFor(trends, k.code);
    const t = totalsFor(points);
    return { k, t, first: points[0]?.label, last: points[points.length - 1]?.label };
  }).filter((a) => a.t.approved + a.t.denied > 0);

  const lines = board
    ? BOARD_COUNTRIES.flatMap((country) => {
        const cell = board.finalAction.find((c) => c.category === "EB1" && c.country === country);
        if (!cell || cell.latestMonth !== board.lastMonth) return [];
        const before = cell.states.find((s) => s.month === shiftMonth(board.lastMonth, -1))?.cutoff ?? null;
        const move = classifyMove(before, cell.latest);
        return [{ country, cutoff: cutoffLabel(cell.latest), move: before ? moveLabel(move.kind, move.movedDays) : "no earlier bulletin" }];
      })
    : [];

  const reported = (summary?.i140 ?? []).filter((r) => r.category.startsWith("EB-1") && r.medianDays !== null);

  const faqs = [
    ...EB1_KINDS.flatMap((k, i) => {
      const p = now[i];
      return p
        ? [{ q: `How long does an ${k.short} I-140 take?`, a: `USCIS's posted time is ${p.words}, in its ${day(p.published)} posting: it decided 8 in 10 of the ${k.short} petitions it finished over the past six months within that.` }]
        : [];
    }),
    {
      q: "Do I need a PERM for an EB-1?",
      a: "No. 8 CFR 204.5(h), (i) and (j) say no labor certification is required for any of the three.",
    },
  ];

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <CrumbData path={PATH} name={NAME} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />

      <header>
        <PagePicture name="podium" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{NAME}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(lead)}
        </p>{" "}
        {/* Only the sentence with all three posted times travels. */}
        {EB1_KINDS.every((_, i) => now[i]) ? <AnswerShare line={lead} path="/eb-1-green-card" /> : null}
      </header>

      <FigureRow className="mt-6">
        {EB1_KINDS.map((k, i) => {
          const line = times[i]?.now[0];
          const trend = line ? sinceFirst(line) : null;
          const days = premium.find((s) => s.code === k.code)?.premiumBusinessDays;
          return line ? (
            <Fragment key={k.code}>
              <Figure
                kind="official"
                label={`${k.short} I-140 posted time`}
                icon={<HourglassMediumIcon weight="bold" className="text-primary-text" />}
                value={line.last.text}
                visual={line.points.length > 1 ? <Sparkline points={line.points.map((p) => p[1])} label={`${k.short} posted time at each posting`} tips={line.points.map((p) => `Posted ${day(p[0])}\n${monthsPhrase(p[1])}`)} tone={trend?.tone ?? "neutral"} className="h-10" /> : undefined}
                trend={trend ?? undefined}
                note={`${k.name}. USCIS's ${day(line.last.published)} posting.${days ? ` With premium processing, ${days} business days.` : ""}`}
              />{" "}
            </Fragment>
          ) : null;
        })}
      </FigureRow>{" "}
      <p className="mt-3 max-w-3xl text-sm leading-relaxed text-soft">
        {keepWhole("USCIS's posted time is how long it took to decide 8 in 10 of the petitions it finished over the past six months, from its ")}
        <a href={PROCESSING_TIMES_SOURCE_URL} {...outside} className="link">
          processing-times page
        </a>
        .
      </p>{" "}
      <PostedFollowForm form="I-140" source="eb-1-green-card" className="mt-5 max-w-3xl border-2 border-border bg-card p-5" />{" "}

      {approvals.length > 0 ? (
        <PageSection
          id="approvals"
          title="How often USCIS approves each"
          lede={`Approvals out of the petitions USCIS decided, ${approvals[0]!.first} to ${approvals[0]!.last}, from USCIS's own quarterly counts.`}
        >
          <BarRows
            label="Share of decided EB-1 I-140 petitions USCIS approved, by kind"
            max={1}
            rows={approvals.map(({ k, t }) => ({
              key: k.code,
              label: keepWhole(`${k.short}: ${k.name}`),
              value: approvedShareOfDecisions(t.approved, t.denied),
              text: formatShareOf(t.approved, t.approved + t.denied),
              sub: `${formatInt(t.approved)} approved, ${formatInt(t.denied)} denied`,
            }))}
          />
        </PageSection>
      ) : null}{" "}

      <PageSection id="kinds" title="Which EB-1 is yours" lede="What each one asks for, from the federal regulation.">
        {/* A card a kind: three columns of text don't fit a phone, and a sideways table hid two of the three. */}
        <ul className="grid grid-cols-1 gap-3 lg:grid-cols-3">
          {EB1_KINDS.map((k, i) => (
            <Fragment key={k.code}>
              <li className="object p-5">
                {/* A phone shows the three kinds as three closed rows, so the reader opens the one that's theirs. */}
                <PhoneFold
                  title={
                    <h3 className="font-heading text-lg font-bold leading-tight">
                      <KeepWhole>{k.short}</KeepWhole>{" "}
                      <span className="block text-sm font-normal text-soft">{k.name}</span>
                    </h3>
                  }
                >
                <dl className="mt-3 space-y-3 text-base leading-relaxed">
                  {EB1_FACTS.map((f) => (
                    <Fragment key={f.label}>
                      <div>
                        <dt className="font-semibold">{keepWhole(f.label)}</dt>{" "}
                        <dd>{keepWhole(f.cells[i]!)}</dd>
                      </div>{" "}
                    </Fragment>
                  ))}
                </dl>{" "}
                <a href={EB1_SECTIONS[i]!.href} {...outside} className="link mt-2 inline-flex min-h-[44px] items-center">
                  {EB1_SECTIONS[i]!.text}
                </a>
                </PhoneFold>
              </li>{" "}
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      {lines.length > 0 && board ? (
        <PageSection
          id="line"
          title="Where the EB-1 line stands"
          lede={`Final action dates in the ${bulletinMonthLabel(board.lastMonth)} visa bulletin, and what each did from the month before. A priority date before the cutoff can get its visa number.`}
        >
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-5">
            {lines.map((l) => (
              <Fragment key={l.country}>
                <li className="object p-4">
                  <p className="text-sm text-soft">{COUNTRY_LABEL[l.country]}</p>{" "}
                  <p className="mt-1 font-heading text-xl font-bold">{l.cutoff}</p>{" "}
                  {/* "Current" under "Current" says nothing twice. */}
                  {l.move.toLowerCase() === l.cutoff.toLowerCase() ? null : <p className="mt-1 text-sm">{l.move}</p>}
                </li>{" "}
              </Fragment>
            ))}
          </ul>{" "}
          <div className="mt-6 max-w-3xl">
            <BulletinAlertForm source="eb-1-green-card" initialCategory="EB1" />
          </div>
        </PageSection>
      ) : null}{" "}

      {reported.length > 0 ? (
        <PageSection id="reported" title="What people reported" lede="Self-reported EB-1 petitions, filed to decided, beside USCIS's figures and never in place of them.">
          <ul className="max-w-3xl space-y-2 text-base leading-relaxed">
            {reported.map((r) => (
              <li key={`${r.category}-${r.premium}`}>
                {keepWhole(
                  `${r.category}, ${REPORTED_PREMIUM[r.premium]}: half took ${formatInt(r.medianDays!)} days or less, from ${formatInt(r.decided)} decided in the last ${r.windowDays === 183 ? "6" : "12"} months.`,
                )}
              </li>
            ))}
          </ul>
        </PageSection>
      ) : null}{" "}

      <UpdatesHere group={{ category: "eb1" }} />{" "}

      <PageSection id="next" title="Where to go next">
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {NEXT.map((l) => (
            <Fragment key={l.href}>
              <li>
                <IntentLink href={l.href} className="object flex min-h-[44px] items-center p-4 font-semibold hover:bg-tint">
                  {keepWhole(l.label)}
                </IntentLink>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}

      <section className="mt-12" aria-labelledby="faq-h" id="questions">
        <h2 id="faq-h" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <DataProvenance datasets={["uscis-posted-times", "i140-trends", "visa-bulletin", "reported-cases"]} />
    </div>
  );
}
