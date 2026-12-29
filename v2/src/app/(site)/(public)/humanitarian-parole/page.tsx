import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";

import { SideBySide } from "@/components/content/SideBySide";
import { LinkRows } from "@/components/data/LinkRows";
import { PageSection } from "@/components/data/PageSection";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PAROLE_PROGRAMS, PAROLE_READ, PAROLE_SOURCES, FRP_NOTICE_DAYS } from "@/lib/paroleStatus";
import { PAROLE_TRAVEL_ANSWER, PAROLE_TRAVEL_QUESTION } from "@/lib/paroleTravel";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { formPage } from "@/lib/uscisForms";

/** "Is humanitarian parole still open?" Each program's standing in the agencies' own words, then USCIS's counts. */

const PATH = "/humanitarian-parole";
const TITLE = "Humanitarian Parole: What's Open, What Ended";
const DESCRIPTION =
  "Which humanitarian parole programs ended, which requests USCIS still takes, and what someone already paroled can do next, with USCIS's own counts.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "humanitarian-parole",
);

// The quarterly loader expires this page when it loads a quarter; a day bounds it otherwise.
export const revalidate = 86400;

/** The I-131 lines in USCIS's quarterly file that count parole requests, by the keys of the form's own page. */
const COUNTED_LINES = ["outside", "parole-in-place"] as const;

const FAQS = [
  {
    q: "Is humanitarian parole still open?",
    a: `Case-by-case requests are: USCIS's parole page describes filing Form I-131 with a supporter's Form I-134 for someone outside the United States. The CHNV and family reunification programs have ended, and new I-134A supporter requests are paused (${PAROLE_READ}).`,
  },
  {
    q: "Can I still apply to sponsor someone under Uniting for Ukraine?",
    a: "Not with a new request. USCIS paused Form I-134A on January 28, 2025 until it reviews all categorical parole processes. Ukrainians already paroled can ask for re-parole on Form I-131, which USCIS lists on its I-131 page.",
  },
  {
    q: "Is the CHNV parole program over?",
    a: "Yes. DHS ended it on March 25, 2025, and the Supreme Court let the termination go ahead on May 30, 2025. USCIS takes no new CHNV requests.",
  },
  {
    q: "What happened to family reunification parole?",
    a: `DHS ended it again on December 11, 2026. Each person still in an initial period of parole gets a new notice, and parole ends ${FRP_NOTICE_DAYS} days after its date. If USCIS had received your I-485 by December 11, 2026, DHS says it won't end your parole under these programs.`,
  },
  {
    q: "How do I extend my parole?",
    a: "By asking for re-parole on Form I-131 while you're in the United States. USCIS's I-131 page says the agency that first paroled you usually decides the request, and for Ukrainians it asks you to file no earlier than 180 days before your parole ends.",
  },
  {
    q: "Can a parolee get a work permit?",
    a: "USCIS may give a parolee temporary work permission: file Form I-765 after you arrive, or as your program's rules say.",
  },
  { q: PAROLE_TRAVEL_QUESTION, a: PAROLE_TRAVEL_ANSWER },
];

export default async function HumanitarianParolePage() {
  // Throws on a failed read, so the page keeps its last good render.
  const quarter = await getUscisFormQuarter();
  const lines = formPage("i-131")?.lines ?? [];
  const counted = quarter
    ? COUNTED_LINES.flatMap((key) => {
        const line = lines.find((l) => l.key === key);
        const row = line && quarter.forms.find((r) => r.form === "I-131" && line.titles.includes(r.title));
        return line && row ? [{ label: line.label, row }] : [];
      })
    : [];
  const answer = "Most humanitarian parole programs are ended or paused. USCIS still takes case-by-case and some re-parole requests on Form I-131.";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />
      <header>
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Humanitarian parole</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{answer}</KeepWhole>
        </p>{" "}
        <NextTool href="/uscis-case-status">Check my receipt number</NextTool>
      </header>{" "}
      <PageSection id="programs" title="Program by program" lede={`What the official pages say, read ${PAROLE_READ}.`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {PAROLE_PROGRAMS.map((p) => (
            <Fragment key={p.name}>
              <div>
                <SideBySide
                  title={p.name}
                  sides={[{ name: "New requests" }, { name: "Already paroled" }]}
                  rows={[{ what: p.who, cells: [p.newRequests, p.already] }]}
                  note={
                    <>
                      {p.sources.length > 1 ? "Sources: " : "Source: "}
                      {p.sources.map((s, i) => (
                        <Fragment key={s.href}>
                          {i ? "; " : null}
                          <a href={s.href} target="_blank" rel="noopener noreferrer" className="link">
                            {keepWhole(s.label)}
                          </a>
                        </Fragment>
                      ))}
                    </>
                  }
                />
              </div>{" "}
            </Fragment>
          ))}
        </div>
      </PageSection>{" "}
      {counted.length && quarter ? (
        <PageSection id="counts" title="Parole requests USCIS counts" lede={`Form I-131 parole requests in the quarter to the date below.`}>
          <div className="grid gap-4 md:grid-cols-2 [&>*]:min-w-0">
            {counted.map(({ label, row }) => (
              <Fragment key={label}>
                <dl className="border-2 border-border bg-card p-4">
                  <dt className="font-heading text-lg font-bold">{keepWhole(label)}</dt>{" "}
                  <dd className="mt-2 grid grid-cols-2 gap-2">
                    {(
                      [
                        ["Received", row.received],
                        ["Approved", row.approved],
                        ["Denied", row.denied],
                        ["Waiting at the end", row.pending],
                      ] as const
                    ).map(([name, value]) => (
                      <Fragment key={name}>
                        <p>
                          <span className="block text-sm text-soft">{name}</span>{" "}
                          <span className="block text-2xl font-bold tabular-nums">{value === null ? "Not printed" : formatInt(value)}</span>
                        </p>{" "}
                      </Fragment>
                    ))}
                  </dd>
                </dl>{" "}
              </Fragment>
            ))}
          </div>{" "}
          <p className="mt-3 text-sm text-muted-foreground">
            <UscisQuarterlySource asOf={quarter.quarterEnd} />.{" "}
            <Link href="/uscis-processing-times/i-131" className="link">
              <KeepWhole>Every quarter of the I-131</KeepWhole>
            </Link>
            .
          </p>
        </PageSection>
      ) : null}{" "}
      <PageSection id="follow" title="If you're waiting">
        <LinkRows
          className="max-w-3xl"
          rows={[
            { href: "/uscis-case-status", title: "Check your receipt number", note: "USCIS's status for any receipt, and an email when it changes." },
            { href: "/uscis-processing-times/i-131", title: "How long the I-131 takes", note: "USCIS's posted time and quarterly figures." },
            { href: "/tps", title: "Temporary Protected Status by country" },
          ]}
        />
      </PageSection>{" "}
      <PageSection id="questions" title="Questions">
        <FaqList items={FAQS} />{" "}
        <p className="mt-3 text-sm text-muted-foreground">
          <a href={PAROLE_SOURCES.parole.href} target="_blank" rel="noopener noreferrer" className="link">
            {PAROLE_SOURCES.parole.label}
          </a>
          .
        </p>
      </PageSection>
    </div>
  );
}
