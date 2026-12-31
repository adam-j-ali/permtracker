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
import { ToneBadge } from "@/components/ui/badge";
import { PagePicture } from "@/components/ui/page-picture";
import { UscisQuarterlySource } from "@/components/uscis/UscisQuarterlySource";
import { getUscisFormQuarter } from "@/lib/db/uscisQuarterly";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { PAROLE_ANSWER, PAROLE_FAQS, PAROLE_PROGRAMS, PAROLE_READ, PAROLE_SOURCES } from "@/lib/paroleStatus";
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

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(PAROLE_FAQS)} />
      <header>
        <PagePicture name="plane" />{" "}
        <h1 className={PAGE_TITLE}>Humanitarian parole</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          <KeepWhole>{PAROLE_ANSWER}</KeepWhole>
        </p>{" "}
        <NextTool href="/uscis-case-status">Check my receipt number</NextTool>
      </header>{" "}
      <PageSection id="now" title="Where each program stands">
        <ul className="max-w-3xl divide-y-2 divide-border border-2 border-border bg-card">
          {PAROLE_PROGRAMS.map((p) => (
            <Fragment key={p.id}>
              <li>
                <a href={`#${p.id}`} className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 font-semibold hover:bg-tint">
                  <span className="min-w-0">{keepWhole(p.name)}</span>{" "}
                  <ToneBadge tone={p.state.tone} className="shrink-0">
                    {p.state.word}
                  </ToneBadge>
                </a>{" "}
              </li>
            </Fragment>
          ))}
        </ul>
      </PageSection>{" "}
      <PageSection id="programs" title="Program by program" lede={`What the official pages say, read ${PAROLE_READ}.`}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
          {PAROLE_PROGRAMS.map((p) => (
            <Fragment key={p.name}>
              <div id={p.id} className="scroll-mt-24">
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
        <FaqList items={PAROLE_FAQS} />{" "}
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
