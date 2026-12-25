import { cache, Fragment } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, permanentRedirect, redirect } from "next/navigation";

import { BarRows, type BarRow } from "@/components/data/BarRows";
import { DataProvenance } from "@/components/data/DataProvenance";
import { FoldCaret } from "@/components/data/Fold";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { choiceVariants } from "@/components/ui/choice";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { ListPages } from "@/components/ui/list-pages";
import { NextList, NextStatusMethod, windowLine } from "@/components/uscis/NextStatuses";
import { headingBand } from "@/components/uscis/statusBand";
import { StatusPath } from "@/components/uscis/StatusPath";
import { SITE_URL } from "@/lib/constants/site";
import { getSampleNext } from "@/lib/db/uscisSample";
import { formatDays, formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { CASE_STATUS_MARK } from "@/lib/statusTone";
import { statusAnchor, whatToDo, isStatusAnchor } from "@/lib/uscis/statusGroups";
import { FORM_PAGES } from "@/lib/uscisForms";
import { entriesFor, groupOf, mainPath, nextSentence, nextShare, type NextEntry } from "@/lib/uscisNext";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { OWN_MEANING, OWN_MEANINGS_READ, statusAt, statusMeans, statusPages, statusPageTitle, statusSlugs } from "@/lib/uscisStatusPages";

/**
 * One USCIS status on its own page (/uscis-case-statuses/[status]): what it means, what to do, and what came next for
 * the cases our sample watched leave it, by form. Which statuses have one is src/lib/uscisStatusPages.ts's rule, and
 * every figure is the index page's own (src/lib/uscisNext.ts).
 */

export const revalidate = 86400;

const INDEX = "/uscis-case-statuses";
/** The status every form's usual road starts at. */
const ROAD_START = "Case Was Received and A Receipt Notice Was Sent";
const SIBLINGS = 4;

const getDoc = cache(() => getSampleNext().catch(softFail("uscis-case-statuses/[status].getSampleNext", null)));

export async function generateStaticParams() {
  return statusSlugs(await getDoc()).map((status) => ({ status }));
}

/** The page for an address; a 308 for the other wording of one, a 404 for any other. */
async function statusFor(params: Promise<{ status: string }>) {
  const doc = await getDoc();
  const { status } = await params;
  const found = statusAt(doc, status);
  if (!found || !doc) {
    // A status too rare for a page of its own opens at its place on the list. Never a 308: it may earn a page later.
    if (isStatusAnchor(status)) redirect(`${INDEX}#${status}`);
    notFound();
  }
  if ("to" in found) permanentRedirect(found.to);
  return { doc, page: found.page };
}

export async function generateMetadata({ params }: { params: Promise<{ status: string }> }): Promise<Metadata> {
  const { page } = await statusFor(params);
  const title = statusPageTitle(page.title);
  const path = `${INDEX}/${page.slug}`;
  const description = page.standIn
    ? `What “${page.title}” means on a USCIS case, what to do, and figures for the wording cases show now.`
    : `What “${page.title}” means on a USCIS case, what to do, and what came next, form by form.`;
  return withSocialCard(
    { title, description, alternates: { canonical: path }, openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path } },
    "uscis-case-statuses",
  );
}

/** The all-forms split as one bar, in the next statuses' own colours; the list under it is its key. */
function SplitStrip({ entry }: { entry: NextEntry }) {
  return (
    <div aria-hidden="true" className="mt-4 flex h-8 w-full overflow-hidden border-2 border-foreground bg-card">
      {entry.next.map((s) => (
        <span
          key={s.status || "any-other"}
          className={`h-full border-r-2 border-card last:border-r-0 ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[(s.status && groupOf(s.status)) || "other"] ?? "flat"]}`}
          style={{ width: `${(100 * s.n) / entry.moves}%` }}
        />
      ))}
    </div>
  );
}

/** A form's row in words: the status its cases most often showed next, with share, margin and median. */
function commonest(entry: NextEntry): string {
  const top = entry.next[0];
  if (!top?.status) return "No single next status stands out.";
  const { share, low, high } = nextShare(top.n, entry.moves);
  const margin = low && high && low !== high ? `, likely ${low} to ${high}` : "";
  const median = top.median === null ? "" : `, a median of ${formatDays(top.median)} later`;
  return `Most often next: “${top.status}” (${share}${margin})${median}.`;
}

export default async function UscisStatusPage({ params }: { params: Promise<{ status: string }> }) {
  const { doc, page } = await statusFor(params);
  const { title, group, entry } = page;
  const path = `${INDEX}/${page.slug}`;
  const own = OWN_MEANING[title];
  // An old wording's figures are the current wording's, and every heading over them says so.
  const stand = page.standIn;
  const counted = stand?.title ?? title;
  const forms = entriesFor(doc, [counted]);
  const sentence = nextSentence(entry, false);
  const bars: BarRow[] = forms.flatMap((f): BarRow[] => {
    const top = f.next[0];
    return top?.status && top.median !== null
      ? [{ key: f.form!, label: f.form, sub: `to “${top.status}”`, value: top.median, text: formatDays(top.median), tone: "yellow" }]
      : [];
  });
  // Bars nearly all one length compare nothing: within a fifth of each other, the wait is one sentence.
  const waits = bars.map((b) => b.value ?? 0);
  const [shortest, longest] = [Math.min(...waits), Math.max(...waits)];
  const alike = bars.length > 1 && longest <= shortest * 1.2;
  const roadForm = forms[0]?.form;
  const road = roadForm ? mainPath(doc, roadForm, ROAD_START) : [];
  const onRoad = road.some((s) => s.status === title);
  const siblings = statusPages(doc)
    .filter((p) => p.group.key === group.key && p.slug !== page.slug)
    .slice(0, SIBLINGS);
  const term = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm" as const,
    "@id": `${SITE_URL}${INDEX}#${statusAnchor(title)}`,
    name: title,
    description: statusMeans(page),
    url: `${SITE_URL}${path}`,
    inDefinedTermSet: `${SITE_URL}${INDEX}`,
  };

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={term} />
      <CrumbData path={path} name={title} />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="signpost" />{" "}
        <h1 className={PAGE_TITLE}>{keepWhole(title)}</h1>{" "}
        <p className={`mt-4 inline-block border-2 border-foreground px-3 py-1.5 font-heading text-lg font-bold ${headingBand(group.key)}`}>
          {keepWhole(group.name)}
        </p>{" "}
        <p className="mt-3 text-lg leading-relaxed" data-answer="">
          {keepWhole(statusMeans(page))}
        </p>{" "}
        <p className="mt-3 text-base leading-relaxed text-soft">
          <b className="text-foreground">What to do:</b> {keepWhole(whatToDo(title) ?? group.next)}
        </p>{" "}
        {own ? (
          <p className="mt-1 text-sm text-muted-foreground">
            <a href={own.source.href} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
              {own.source.label}
            </a>
            {`, read ${OWN_MEANINGS_READ}.`}
          </p>
        ) : null}{" "}
        {page.also.length ? (
          <p className="mt-2 text-sm text-muted-foreground">{keepWhole(`USCIS also words it “${page.also.join("”, “")}”.`)}</p>
        ) : null}
      </header>{" "}
      {stand ? (
        <p className="mt-6 border-l-4 border-foreground pl-4 text-base leading-relaxed" data-stand-in="">
          {keepWhole(
            stand.seen
              ? `Very few of the cases we check left this wording in the last ${formatDays(doc.days)}.`
              : `We saw no case leave this wording in the last ${formatDays(doc.days)}.`,
          )}{" "}
          {keepWhole("The figures below are for the current wording, ")}
          <Link href={`${INDEX}/${statusAnchor(stand.title)}`} className="link font-bold">
            {keepWhole(`“${stand.title}”`)}
          </Link>
          {", not this one."}
        </p>
      ) : null}{" "}
      <section className="mt-10" aria-labelledby="next-title">
        <h2 id="next-title" className={SECTION_TITLE}>
          {stand ? keepWhole(`What came next after “${stand.title}”`) : "What came next"}
        </h2>{" "}
        {sentence ? <p className="mt-2 text-lg leading-relaxed">{keepWhole(sentence)}</p> : null}{" "}
        <SplitStrip entry={entry} />{" "}
        <NextList entry={entry} />{" "}
        <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
          {`${stand ? `For “${stand.title}”, every` : "Every"} form together, from ${formatInt(entry.moves)} cases. ${windowLine(doc)}`}
        </p>
      </section>{" "}
      {forms.length ? (
        <section className="mt-10" aria-labelledby="forms-title">
          <h2 id="forms-title" className={SECTION_TITLE}>
            {stand ? keepWhole(`By form, for “${stand.title}”`) : "By form"}
          </h2>{" "}
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="Jump to a form">
            {forms.map((f) => (
              <Fragment key={f.form}>
                <li>
                  <a href={`#form-${f.form!.toLowerCase()}`} className={choiceVariants({ on: false })}>
                    <KeepWhole>{f.form!}</KeepWhole>
                  </a>
                </li>{" "}
              </Fragment>
            ))}
          </ul>{" "}
          <ul id="status-forms" className="mt-4 grid grid-cols-1 gap-3 [&>*]:min-w-0">
            {forms.map((f) => {
              const slug = FORM_PAGES.find((p) => p.form === f.form)?.slug;
              return (
                <Fragment key={f.form}>
                  <li id={`form-${f.form!.toLowerCase()}`} className="scroll-mt-24 border-2 border-border bg-card">
                    <details className="group/fold">
                      <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 px-3 py-3 [&::-webkit-details-marker]:hidden">
                        <span className="min-w-0 text-base leading-snug">
                          <b className="block font-mono">{keepWhole(f.form!)}</b>{" "}
                          <span>{keepWhole(commonest(f))}</span>
                        </span>{" "}
                        <FoldCaret />
                      </summary>
                      <div className="border-t-2 border-border px-3 pb-3">
                        <NextList entry={f} />{" "}
                        {slug ? (
                          <p className="mt-2 text-base">
                            <Link href={`/uscis-processing-times/${slug}`} className="link inline-flex min-h-11 items-center">
                              <KeepWhole>{`${f.form} processing time`}</KeepWhole>
                            </Link>
                          </p>
                        ) : null}
                      </div>
                    </details>
                  </li>{" "}
                </Fragment>
              );
            })}
          </ul>{" "}
          <ListPages listId="status-forms" total={forms.length} perPage={10} phonePerPage={6} paramKey="forms" noun="forms" />{" "}
          <OpenOnHash />
        </section>
      ) : null}{" "}
      {bars.length ? (
        <section className="mt-10" aria-labelledby="sat-title">
          <h2 id="sat-title" className={SECTION_TITLE}>
            {stand ? keepWhole(`How long “${stand.title}” lasted`) : "How long it lasted"}
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            {`The median days to each form's commonest next status, for the cases we saw enter and leave ${stand ? "it" : "this one"} in the last ${formatDays(doc.days)}. A form whose cases usually stay longer isn't counted here.`}
          </p>{" "}
          {alike ? (
            <p className="mt-4 text-lg font-semibold">
              {keepWhole(
                `${shortest === longest ? formatDays(longest) : `${shortest} to ${formatDays(longest)}`} on each of ${formatInt(bars.length)} forms: ${bars.map((b) => String(b.label)).join(", ")}.`,
              )}
            </p>
          ) : (
            <BarRows rows={bars} label={stand ? `Median days at “${stand.title}”, by form` : "Median days at this status, by form"} className="mt-4" />
          )}
        </section>
      ) : null}{" "}
      {onRoad ? (
        <section className="mt-10" aria-labelledby="road-title">
          <h2 id="road-title" className={SECTION_TITLE}>
            <KeepWhole>{`Where it sits on the usual ${roadForm} road`}</KeepWhole>
          </h2>{" "}
          <StatusPath steps={road} label={`The usual ${roadForm} road, step by step`} />
        </section>
      ) : null}{" "}
      <section className="mt-10" aria-labelledby="more-title">
        <h2 id="more-title" className={SECTION_TITLE}>
          {siblings.length ? "Statuses like this" : "Other statuses"}
        </h2>{" "}
        <ul className="mt-2">
          {siblings.map((p) => (
            <Fragment key={p.slug}>
              <li>
                <Link href={`${INDEX}/${p.slug}`} className="link inline-flex min-h-11 items-center">
                  {keepWhole(p.title)}
                </Link>
              </li>{" "}
            </Fragment>
          ))}
          <li>
            <Link href={INDEX} className="link inline-flex min-h-11 items-center font-bold">
              Every USCIS case status
            </Link>
          </li>
        </ul>
      </section>{" "}
      <NextStatusMethod doc={doc} className="mt-8" />{" "}
      <DataProvenance datasets={["uscis-sample"]} />{" "}
      <StageClosingBox stage="uscis" source="data-page-end" className="mt-16" />
    </div>
  );
}
