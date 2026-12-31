/**
 * One USCIS service center, or the National Benefits Center: what USCIS posts there for every form, how that moved,
 * beside the other centers, what our receipt checks say of its I-140s, its I-485 counts, what the center does and
 * which receipts come from it (src/lib/serviceCenters.ts holds USCIS's facts). The I-485 by quarter has its own page
 * (/i485-by-field-office/<center>), and this one links it.
 */

import type { Metadata } from "next";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { notFound } from "next/navigation";
import { Fragment } from "react";

import { UpdatesHere } from "@/components/updates/UpdatesHere";
import ShareButtons from "@/components/content/ShareButtons";
import { DataProvenance } from "@/components/data/DataProvenance";
import { PageSection } from "@/components/data/PageSection";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { CenterFormsTable, type CenterFormRow } from "@/components/uscis/CenterFormsTable";
import { PostedFollowForm } from "@/components/uscis/PostedFollowForm";
import { PostedFormsTable } from "@/components/uscis/PostedFormsTable";
import { PostedHistory } from "@/components/uscis/PostedHistory";
import { ServiceCenters } from "@/components/uscis/ServiceCenters";
import { followChoices } from "@convex/lib/postedAlerts";
import { longDate } from "@convex/lib/months";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getCenterSummaries } from "@/lib/db/reportedSummary";
import { getI485OfficeQuarters } from "@/lib/db/uscisQuarterly";
import { getLastPosted, getPostedHistory, getUscisPosted } from "@/lib/db/uscisPosted";
import { getSampleCenters } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { postedFigure } from "@/lib/postedOffices";
import {
  ALL_CENTERS_CODE,
  CENTER_FACTS_READ,
  CENTER_REPLY,
  centerAnswer,
  centerBySlug,
  centerFacts,
  centerLetters,
  centerRows,
  CENTERS,
  NOTICE_ADDRESS,
  SERVICE_CENTERS_PATH,
  sharedI140,
  shortCenterName,
} from "@/lib/serviceCenters";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { FORM_PAGES } from "@/lib/uscisForms";
import { officeHref, officeKey, sourceCodes, type UscisOffice } from "@/lib/uscisOffices";
import { changeWords, yearChange, type PostedRow, type UscisPosted } from "@/lib/uscisPosted";
import { countOrSmall, officeYear, quarterMonths } from "@/lib/uscisQuarterlyShape";

const DATASETS = ["uscis-i485-offices", "uscis-posted-times"] as const;
const SLUG_OF_FORM = new Map(FORM_PAGES.map((p) => [p.form, p.slug]));

export const revalidate = 604800;
export const dynamicParams = false;

export function generateStaticParams() {
  return CENTERS.map((o) => ({ center: o.slug }));
}

const titleOf = (o: UscisOffice) => `${o.name} Processing Times`;
const descriptionOf = (o: UscisOffice) =>
  `Processing times USCIS posts at the ${o.name} for every form, beside the other centers, with its receipt letters and what it does.`;

export async function generateMetadata({ params }: { params: Promise<{ center: string }> }): Promise<Metadata> {
  const center = centerBySlug((await params).center);
  if (!center) notFound();
  const path = `${SERVICE_CENTERS_PATH}/${center.slug}`;
  return withSocialCard(
    {
      title: titleOf(center),
      description: descriptionOf(center),
      alternates: { canonical: path },
      openGraph: { ...openGraphBase, title: `${titleOf(center)} | PERM Tracker`, description: descriptionOf(center), url: path },
    },
    "uscis-service-centers",
  );
}

/** A posted row's form, category and figure, as the table lists them. */
function rowWords(r: PostedRow) {
  const slug = SLUG_OF_FORM.get(r.form);
  return {
    key: `${r.form}|${r.subtype}`,
    form: r.form,
    formHref: slug ? `/uscis-processing-times/${slug}` : null,
    label: r.label ?? r.subtype,
    months: r.posted,
    here: postedFigure(r),
  };
}

/** Each row beside the same form and category at the other centers and all together, and against a year before. */
function formRows(posted: UscisPosted, center: UscisOffice, rows: readonly PostedRow[], histories: readonly [string, number][][]): CenterFormRow[] {
  const places = new Map([[ALL_CENTERS_CODE, "All centers together"], ...CENTERS.filter((c) => c.code !== center.code).map((c) => [c.code, shortCenterName(c.name)] as const)]);
  return rows.map((r, i) => {
    const others = posted.newest.flatMap((o) => {
      const place = places.get(officeKey(o.office));
      return place && o.form === r.form && o.subtype === r.subtype && o.posted !== null ? [`${place} ${postedFigure(o)}`] : [];
    });
    const year = yearChange(histories[i]!);
    return {
      ...rowWords(r),
      elsewhere: others.length > 0 ? others.join(", ") : "not posted",
      change: year ? changeWords(year) : null,
      changeMonths: year ? year.now - year.then : null,
    };
  });
}

export default async function ServiceCenterPage({ params }: { params: Promise<{ center: string }> }) {
  const center = centerBySlug((await params).center);
  if (!center) notFound();
  // Our checks and people's reports time the I-140 at two centers, under the code the sources write (TSC for Texas).
  const source = sourceCodes(center.code).find((c) => c === "NSC" || c === "TSC");
  const [posted, quarters, reports, checks] = await Promise.all([
    getUscisPosted(),
    getI485OfficeQuarters(),
    source ? getCenterSummaries().catch(softFail("uscis-service-centers/[center].reports", null)) : null,
    source ? getSampleCenters().catch(softFail("uscis-service-centers/[center].checks", null)) : null,
  ]);
  const rows = centerRows(posted, center.code);
  const histories = await Promise.all(
    rows.map((r) => getPostedHistory(r.form, r.subtype, r.office).catch(softFail<[string, number][]>("uscis-service-centers/[center].history", []))),
  );
  // A center with nothing in USCIS's newest posting: the last figures it did post, dated, under the ones for all centers.
  const lastPosted =
    rows.length === 0 && posted
      ? await getLastPosted(sourceCodes(center.code).join(",")).catch(softFail("uscis-service-centers/[center].lastPosted", null))
      : null;
  const together = posted ? centerRows(posted, ALL_CENTERS_CODE) : [];
  const table = posted ? formRows(posted, center, rows, histories) : [];
  const togetherRows: CenterFormRow[] = together.map((r) => ({ ...rowWords(r), elsewhere: "", change: null, changeMonths: null }));
  const series =
    rows.length > 0
      ? rows.flatMap((r, i) => {
          const points = histories[i]!;
          return points.length < 2 ? [] : [{ ...r, points, name: `${r.form}: ${r.label ?? r.subtype}` }];
        })
      : (posted?.series ?? []).flatMap((x) =>
          officeKey(x.office) === center.code && x.points.length >= 2 ? [{ ...x, name: `${x.form}: ${x.label ?? x.subtype}` }] : [],
        );
  const follows = followChoices((rows.length > 0 ? rows : together).filter((r) => r.posted !== null).map((r) => r.form));
  const facts = centerFacts(center);
  const letters = centerLetters(center);
  const i140 = rows.length > 0 ? sharedI140(posted, center.code) : null;
  const postedOn = posted ? (formatAsOf(posted.published) ?? posted.published) : null;
  const answer = centerAnswer(posted, center);
  const lettersLine = `A receipt number starting ${letters.join(" or ")} came from the ${center.name}. It can't tell you which office has your case now.`;

  const year = officeYear(quarters, center.code);
  const newest = quarters[quarters.length - 1];
  const last = year[year.length - 1];
  const now = last && newest && last.fy === newest.fy && last.quarter === newest.quarter ? last : null;
  const decidesOnly = now !== null && now.row.empPending === 0 && now.row.empReceived === 0;
  const i485 = now
    ? decidesOnly
      ? `In ${quarterMonths(now.fy, now.quarter)}, USCIS's file lists no employment-based I-485 as received by or waiting at the ${center.name}, only the ones it decided: ${countOrSmall(now.row.empApproved)} approved and ${countOrSmall(now.row.empDenied)} denied.`
      : `In ${quarterMonths(now.fy, now.quarter)}, the ${center.name} approved ${countOrSmall(now.row.empApproved)} employment-based I-485s and denied ${countOrSmall(now.row.empDenied)}, with ${countOrSmall(now.row.empPending)} waiting at the end.`
    : null;

  const path = `${SERVICE_CENTERS_PATH}/${center.slug}`;
  const faqs = [
    { q: `What is the ${center.name} processing time?`, a: `${answer} A posted time is how long USCIS took to finish 8 cases in 10.` },
    { q: `How do I know if my case is at the ${center.name}?`, a: `${lettersLine} ${NOTICE_ADDRESS}` },
    { q: `What does the ${center.name} do?`, a: facts.does },
  ];

  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={center.name} />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <JsonLdScript
        schema={datasetSchemaFor(SITE_URL, DATASETS, {
          name: `${center.name} posted processing times`,
          description: descriptionOf(center),
          url: `${SITE_URL}${path}`,
          ...(posted ? { dateModified: posted.published } : {}),
          variableMeasured: ["posted processing time", "form", "category"],
        })}
      />
      <header>
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{`${center.name} processing times`}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(answer)}
        </p>{" "}
        {i140 ? (
          <p className="mt-3 max-w-2xl text-base leading-relaxed">
            {keepWhole(`For an I-140, USCIS posts one time for all service centers together: ${i140} by category, as of ${postedOn}.`)}{" "}
            <Link href="/uscis-processing-times/i-140" className="link">
              <KeepWhole>{"The I-140 by category"}</KeepWhole>
            </Link>
            .
          </p>
        ) : null}{" "}
        {lastPosted ? (
          <p className="mt-3 max-w-2xl text-base leading-relaxed">
            {`It last posted a time for this center on its own on ${formatAsOf(lastPosted.published)}.`}
          </p>
        ) : null}{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">{keepWhole(lettersLine)}</p>{" "}
        <NextTool href="/uscis-case-status">Check your receipt number</NextTool>{" "}
        <div className="mt-4">
          <ShareButtons title={titleOf(center)} url={path} />
        </div>
      </header>{" "}

      {posted && table.length > 0 ? (
        <section id="every-form" className="mt-10 scroll-mt-24" aria-labelledby="every-form-h">
          <h2 id="every-form-h" className={SECTION_TITLE}>
            Every form USCIS times here
          </h2>{" "}
          <p className="mt-2 max-w-3xl text-base text-muted-foreground">
            {`The time within which USCIS finished 8 cases in 10, as of its ${postedOn} posting.`}
          </p>{" "}
          <CenterFormsTable rows={table} label={`Every form USCIS times at the ${center.name}`} beside />
        </section>
      ) : null}{" "}

      {lastPosted && posted ? (
        <section id="every-form" className="mt-10 scroll-mt-24" aria-labelledby="every-form-h">
          <h2 id="every-form-h" className={SECTION_TITLE}>
            Posted times for this center
          </h2>{" "}
          {together.length > 0 ? (
            <>
              <h3 className="mt-4 font-heading text-xl font-bold">Now, for all service centers together</h3>{" "}
              <p className="mt-2 max-w-3xl text-base text-muted-foreground">{`USCIS's ${postedOn} posting, under Service Center Operations.`}</p>{" "}
              <CenterFormsTable rows={togetherRows} label="Posted times for all service centers together" />
            </>
          ) : null}{" "}
          <h3 className="mt-8 font-heading text-xl font-bold">{`Last posted for this center, ${formatAsOf(lastPosted.published)}`}</h3>{" "}
          <p className="mt-2 max-w-3xl text-base text-muted-foreground">
            <KeepWhole>{`These are old figures, from ${formatAsOf(lastPosted.published)}. USCIS hasn't posted a time for this center on its own since.`}</KeepWhole>
          </p>{" "}
          <PostedFormsTable rows={lastPosted.rows} label={`Times last posted for the ${center.name}`} />
        </section>
      ) : null}{" "}

      {series.length > 0 ? (
        <PageSection id="over-time" title={rows.length > 0 ? "How those times moved" : "How its own times moved, while it had them"} foldOnPhone foldLine="Every posting since each form first had a time here.">
          <PostedHistory series={series} label={`USCIS's posted times at the ${center.name} over time`} />
        </PageSection>
      ) : null}{" "}

      {source ? <ServiceCenters reports={reports} checks={checks} only={source} /> : null}{" "}

      {i485 ? (
        <PageSection id="i485" title={<KeepWhole>{"I-485s at this center"}</KeepWhole>}>
          <p className="max-w-3xl text-base leading-relaxed">{keepWhole(i485)}</p>{" "}
          <p className="mt-2">
            <IntentLink href={officeHref(center.code)!} className="link inline-flex min-h-11 items-center font-bold">
              <KeepWhole>{"Its I-485s quarter by quarter"}</KeepWhole>
            </IntentLink>
          </p>
        </PageSection>
      ) : null}{" "}

      {source ? <UpdatesHere group={{ center: source }} /> : null}{" "}
      <PageSection id="what-it-does" title="What this center does">
        <ul className="max-w-3xl list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>{keepWhole(facts.does)}</li>{" "}
          <li>{keepWhole(`Its receipt numbers start with ${letters.join(" or ")}.`)}</li>{" "}
          {facts.formerly ? <li>{keepWhole(`USCIS says it was formerly ${facts.formerly}.`)}</li> : null}{" "}
          {facts.moved ? <li>{keepWhole(facts.moved)}</li> : null}{" "}
          <li>{CENTER_REPLY}{" "}</li>
        </ul>{" "}
        <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
          <span>{`USCIS pages, read ${longDate(CENTER_FACTS_READ)}: `}</span>
          {facts.sources.map((s, i) => (
            <Fragment key={s.href}>
              {i > 0 ? "; " : ""}
              <a href={s.href} target="_blank" rel="noopener noreferrer" className="link">
                {s.title}
              </a>
              {` (${s.dated})`}
            </Fragment>
          ))}
          .
        </p>{" "}
        <p className="mt-2">
          <IntentLink href="/premium-processing" className="link inline-flex min-h-11 items-center">
            Premium processing and when its clock ends
          </IntentLink>
        </p>
      </PageSection>{" "}

      {follows.length > 0 ? (
        <PostedFollowForm form={follows[0]!} choices={follows} source="uscis-center-page" className="mt-10 max-w-3xl border-2 border-border bg-card p-5" />
      ) : null}{" "}

      <section className="mt-12" aria-labelledby="questions-h">
        <h2 id="questions-h" className={SECTION_TITLE}>Questions about this center</h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <p className="mt-8 text-base">
        <span className="text-muted-foreground">Other centers: </span>
        {CENTERS.filter((c) => c.code !== center.code).map((c) => (
          <Fragment key={c.code}>
            <IntentLink href={`${SERVICE_CENTERS_PATH}/${c.slug}`} className="link mr-4 inline-flex min-h-11 items-center">
              {c.name}
            </IntentLink>{" "}
          </Fragment>
        ))}
        <IntentLink href={SERVICE_CENTERS_PATH} className="link inline-flex min-h-11 items-center font-bold">
          Which center has your case
        </IntentLink>
      </p>{" "}
      <DataProvenance datasets={[...DATASETS]} />
    </div>
  );
}
