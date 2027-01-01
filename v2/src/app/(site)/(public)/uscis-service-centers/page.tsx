/**
 * Which USCIS service center has a case: by the three letters a receipt starts with or by form, then every center in
 * one table with the forms it times, its I-140 and I-485 posted times and our checks of its I-140s. One page a center
 * sits under it (./[center]). The facts are USCIS's own (src/lib/serviceCenters.ts).
 */

import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";
import { Fragment } from "react";

import ShareButtons from "@/components/content/ShareButtons";
import { DataProvenance } from "@/components/data/DataProvenance";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { NextTool } from "@/components/tools/NextTool";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { PagedTable } from "@/components/ui/paged-table";
import { CenterPicker, type PickerCenter, type PickerForm, type PickerLetters } from "@/components/uscis/CenterPicker";
import { longDate } from "@convex/lib/months";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getLastPosted, getUscisPosted } from "@/lib/db/uscisPosted";
import { getSampleCenters } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt, formatShareOf } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import {
  ALL_CENTERS_CODE,
  askedForms,
  CENTER_FACTS_READ,
  CENTER_REPLY,
  CENTER_SOURCES,
  centerHref,
  centerLetters,
  centerRows,
  CENTERS,
  formSpan,
  NOTICE_ADDRESS,
  SERVICE_CENTERS_PATH,
  shortCenterName,
} from "@/lib/serviceCenters";
import { softFail } from "@/lib/softRead";
import { withSocialCard } from "@/lib/socialCard";
import { getFAQPageSchema } from "@/lib/structuredData";
import { sourceCodes } from "@/lib/uscisOffices";

const TITLE = "USCIS Service Centers and Processing Times";
const DESCRIPTION =
  "Which USCIS service center has your case, by the letters on your receipt or your form, with each center's posted processing times.";
const DATASETS = ["uscis-i485-offices", "uscis-posted-times"] as const;

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: SERVICE_CENTERS_PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: SERVICE_CENTERS_PATH },
  },
  "uscis-service-centers",
);

export const revalidate = 604800;

const ANSWER =
  "Read your receipt's first letters: LIN is Nebraska, SRC Texas, WAC California, EAC Vermont, YSC Potomac, and MSC or NBC the National Benefits Center.";

export default async function ServiceCentersPage() {
  const [posted, checks] = await Promise.all([
    getUscisPosted(),
    getSampleCenters().catch(softFail("uscis-service-centers.checks", null)),
  ]);
  const postedOn = posted ? (formatAsOf(posted.published) ?? posted.published) : null;
  const pick = (code: string, name: string): PickerCenter => ({ name, href: centerHref(code)! });

  const letters: PickerLetters[] = [
    ...CENTERS.flatMap((c) => centerLetters(c).map((l) => ({ letters: l, center: pick(c.code, c.name) }))),
    { letters: "IOE", center: null },
  ];
  const timed = new Map(CENTERS.map((c) => [c.code, askedForms(centerRows(posted, c.code))]));
  const shared = new Set(askedForms(centerRows(posted, ALL_CENTERS_CODE)));
  const forms: PickerForm[] = [...new Set([...[...timed.values()].flat(), ...shared])]
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }))
    .map((form) => ({ form, shared: shared.has(form), centers: CENTERS.filter((c) => timed.get(c.code)!.includes(form)).map((c) => pick(c.code, c.name)) }));

  // A center with nothing in the newest posting: the day it last had a time of its own.
  const lastOwn = new Map(
    await Promise.all(
      CENTERS.filter((c) => timed.get(c.code)!.length === 0).map(async (c) => {
        const last = await getLastPosted(sourceCodes(c.code).join(",")).catch(softFail("uscis-service-centers.lastPosted", null));
        return [c.code, last ? (formatAsOf(last.published) ?? last.published) : null] as const;
      }),
    ),
  );

  const rows = CENTERS.map((c) => {
    const source = sourceCodes(c.code).find((s) => checks?.centers[s]?.["I-140"]);
    const seen = source ? checks!.centers[source]!["I-140"] : null;
    const own = timed.get(c.code)!.length;
    const last = lastOwn.get(c.code);
    return {
      center: c,
      letters: centerLetters(c).join(", "),
      forms: own,
      times: own > 0 ? `${own} forms` : last ? `None now; last on ${last}` : "None now",
      waiting: seen && seen.total > 0 ? `${formatShareOf(seen.waiting.estimated, seen.total)} (${formatShareOf(seen.waiting.low, seen.total)} to ${formatShareOf(seen.waiting.high, seen.total)}), ${formatInt(seen.counted)} checked` : null,
    };
  });
  const together = ["I-140", "I-485"].flatMap((f) => {
    const span = formSpan(posted, ALL_CENTERS_CODE, f);
    return span ? [`${span} for the ${f}`] : [];
  });

  const faqs = [
    { q: "Which USCIS service center has my case?", a: `${ANSWER} ${NOTICE_ADDRESS} The letters say where the number came from, not where the case is now.` },
    { q: "Which service center is an IOE receipt?", a: `None. An IOE number comes from ${IOE_SYSTEM} and names no center. ${NOTICE_ADDRESS}` },
    { q: "Is the National Benefits Center a service center?", a: "No. USCIS says the National Benefits Center processes cases with receipt numbers starting MSC and NBC, but isn't a USCIS service center." },
    { q: "How long does a service center take to answer a question?", a: CENTER_REPLY.replace("this center", "a center") },
  ];
  const cell = "p-2.5 align-top";

  return (
    <div className="mx-auto max-w-[1200px] px-4 pt-6 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={SERVICE_CENTERS_PATH} name="USCIS service centers" />
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      <JsonLdScript
        schema={datasetSchemaFor(SITE_URL, DATASETS, {
          name: "USCIS service center posted processing times",
          description: DESCRIPTION,
          url: `${SITE_URL}${SERVICE_CENTERS_PATH}`,
          ...(posted ? { dateModified: posted.published } : {}),
          variableMeasured: ["service center", "posted processing time", "receipt letters"],
        })}
      />
      <header>
        <PagePicture name="map" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"USCIS service centers: which one has your case?"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {ANSWER}
        </p>{" "}
        <p className="mt-3 max-w-2xl text-base leading-relaxed text-soft">
          {keepWhole(`An IOE number comes from ${IOE_SYSTEM} and names no center. ${NOTICE_ADDRESS}`)}
        </p>
      </header>{" "}

      <div id="find" className="mt-6 scroll-mt-24">
        <CenterPicker letters={letters} forms={forms} noticeLine={NOTICE_ADDRESS} />
        <NextTool href="/uscis-case-status">Check your receipt number</NextTool>
      </div>{" "}

      <section id="every-center" className="mt-12 scroll-mt-24" aria-labelledby="every-center-h">
        <h2 id="every-center-h" className={SECTION_TITLE}>
          Every center, side by side
        </h2>{" "}
        {postedOn ? (
          <p className="mt-2 max-w-3xl text-base leading-relaxed text-muted-foreground">
            {keepWhole(
              `Times are USCIS's ${postedOn} posting: how long it took to finish 8 cases in 10.${together.length > 0 ? ` For all service centers together it posts ${together.join(" and ")}.` : ""}`,
            )}
          </p>
        ) : null}{" "}
        <PagedTable
          className="mt-4"
          label="USCIS service centers side by side"
          boxClassName="border-2 border-border"
          tableClassName="w-full border-collapse text-left text-base"
          headClassName="border-b-2 border-border"
          noun="centers"
          unpaged
          columns={[
            { label: "Center", className: "p-2.5 font-semibold", keys: rows.map((r) => r.center.name) },
            { label: "The center's own posted times", className: "p-2.5 font-semibold", keys: rows.map((r) => r.forms), descending: true },
            { label: "I-140s still waiting, our checks", className: "hidden p-2.5 font-semibold sm:table-cell" },
          ]}
          rows={rows.map((r) => (
            <tr key={r.center.code} className="border-t-2 border-border">
              <th scope="row" className={`${cell} font-normal`}>
                <IntentLink href={centerHref(r.center.code)!} className="link inline-flex min-h-11 items-center font-bold">
                  <KeepWhole>{shortCenterName(r.center.name)}</KeepWhole>
                </IntentLink>{" "}
                <span className="block font-mono text-sm">{r.letters}</span>{" "}
                {r.waiting ? (
                  <span className="mt-1 block text-sm text-muted-foreground sm:hidden">{keepWhole(`I-140s still waiting in our checks: ${r.waiting}.`)}</span>
                ) : null}
              </th>
              <td className={cell}>{r.times}{" "}</td>
              <td className={`${cell} hidden sm:table-cell`}>{r.waiting ?? "Not measured"}{" "}</td>
            </tr>
          ))}
        />{" "}
        {checks && rows.some((r) => r.waiting) ? (
          <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
            <KeepWhole>{`Our receipt checks, as of ${formatAsOf(checks.as_of)}: an estimated share of the I-140s in the numbers we check, with its range.`}</KeepWhole>
          </p>
        ) : null}
      </section>{" "}

      <section id="about" className="mt-12 scroll-mt-24" aria-labelledby="about-h">
        <h2 id="about-h" className={SECTION_TITLE}>
          What USCIS says about them
        </h2>{" "}
        <ul className="mt-4 max-w-3xl list-disc space-y-2 pl-5 text-base leading-relaxed">
          <li>
            USCIS&apos;s five service centers (California, Nebraska, Potomac, Texas and Vermont) decide applications and petitions that
            need no interview.
          </li>{" "}
          <li>The National Benefits Center isn&apos;t a service center: it prepares applications that need a field office interview, and decides some forms itself.</li>{" "}
          <li>
            <KeepWhole>
              {"USCIS's glossary also names a sixth, HART, a virtual center first given the I-601A, the I-730, VAWA I-360s and U visa bona fide determinations. USCIS lists no receipt letters for it."}
            </KeepWhole>
          </li>
        </ul>{" "}
        <p className="mt-3 max-w-3xl text-sm text-muted-foreground">
          <span>{`USCIS pages, read ${longDate(CENTER_FACTS_READ)}: `}</span>
          {[CENTER_SOURCES.scops, CENTER_SOURCES.contact, CENTER_SOURCES.fod, CENTER_SOURCES.glossary, CENTER_SOURCES.hart, CENTER_SOURCES.letters].map((s, i) => (
            <Fragment key={s.href}>
              {i > 0 ? "; " : ""}
              <a href={s.href} target="_blank" rel="noopener noreferrer" className="link">
                {s.title}
              </a>
              {` (${s.dated})`}
            </Fragment>
          ))}
          .
        </p>
      </section>{" "}

      <section className="mt-12" aria-labelledby="questions-h">
        <h2 id="questions-h" className={SECTION_TITLE}>
          Questions about service centers
        </h2>{" "}
        <FaqList items={faqs} />
      </section>{" "}

      <p className="mt-8 flex flex-wrap gap-x-6 text-base">
        <IntentLink href="/uscis-processing-times" className="link inline-flex min-h-11 items-center font-bold">
          Processing times by form
        </IntentLink>{" "}
        <IntentLink href="/i485-by-field-office" className="link inline-flex min-h-11 items-center">
          <KeepWhole>{"The I-485 by field office"}</KeepWhole>
        </IntentLink>{" "}
        <IntentLink href="/uscis-receipt-blocks" className="link inline-flex min-h-11 items-center">
          Receipt blocks
        </IntentLink>
      </p>{" "}
      <div className="mt-4">
        <ShareButtons title={TITLE} url={SERVICE_CENTERS_PATH} />
      </div>{" "}
      <DataProvenance datasets={[...DATASETS]} />
    </div>
  );
}
