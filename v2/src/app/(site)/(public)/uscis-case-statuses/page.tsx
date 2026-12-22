import type { Metadata } from "next";
import Link from "next/link";

import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { ListPages } from "@/components/ui/list-pages";
import { NextStatusMethod, StatusKindNext } from "@/components/uscis/NextStatuses";
import { StatusPath } from "@/components/uscis/StatusPath";
import { SITE_URL } from "@/lib/constants/site";
import { getSampleNext } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { mainPath } from "@/lib/uscisNext";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { askingLines, ownNext, statusAnchor, USCIS_STATUS_GROUPS } from "@/lib/uscis/statusGroups";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { StageClosingBox } from "@/components/tools/StageNextStep";

/**
 * What each USCIS case status means (Batch 8, Nov 25 2026): the statuses USCIS's case status page shows, in ten
 * kinds, each with what it means and what to do next, and USCIS's own titles under it. The receipt alert emails and
 * the lookup point here. The groups are the ones our USCIS sample reads statuses by (src/lib/uscis/statusGroups.ts).
 * Each kind then says what usually comes next after its commonest statuses, form by form, from the moves the sample
 * saw (src/components/uscis/NextStatuses.tsx), read again each day as the nightly figures change.
 */

export const revalidate = 86400;

const PATH = "/uscis-case-statuses";
const TITLE = "What each USCIS case status means";
const DESCRIPTION =
  "USCIS's case statuses in ten kinds, from received to approved, denied or rejected: what each means and what to do next, with USCIS's own wording.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "uscis-case-statuses",
);


/** A kind's heading band, by the status colour code; a kind with no colour of its own takes ink. */
function headingBand(kind: string): string {
  const tint = SAMPLE_GROUP_TINT[kind] ?? "flat";
  return tint === "flat" ? "bg-foreground text-background" : CASE_STATUS_FILL[tint];
}

export default async function UscisCaseStatusesPage() {
  const nextDoc = await getSampleNext().catch(softFail("uscis-case-statuses.getSampleNext", null));
  const base = SITE_URL;
  const termSet = {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet" as const,
    "@id": `${base}${PATH}`,
    name: "USCIS case status vocabulary",
    description: DESCRIPTION,
    hasDefinedTerm: USCIS_STATUS_GROUPS.flatMap((g) =>
      g.titles.map((t) => ({
        "@type": "DefinedTerm" as const,
        "@id": `${base}${PATH}#${statusAnchor(t)}`,
        name: t,
        description: g.means,
        inDefinedTermSet: `${base}${PATH}`,
      })),
    ),
  };
  const total = USCIS_STATUS_GROUPS.reduce((n, g) => n + g.titles.length, 0);
  // The I-130's usual road from its receipt, from the moves the sample watched: asked as a picture, step by step.
  const i130Road = mainPath(nextDoc, "I-130", "Case Was Received and A Receipt Notice Was Sent");

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={termSet} />
      <header className="pt-10 sm:pt-12">
        <h1 className={PAGE_TITLE}>{TITLE}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-soft">
          <KeepWhole>
            {`USCIS's case status page shows one of about ${Math.round(total / 10) * 10} statuses. They come down to ten kinds. Find yours for what it means and what to do.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-4 text-base">
          <Link href="/uscis-case-status" className="link font-bold">
            Look up a receipt&apos;s status
          </Link>{" "}
          <span className="text-soft">and get an email when it changes.</span>
        </p>{" "}
        <p className="mt-2 text-base">
          <Link href="/guides/what-uscis-case-statuses-mean" className="link">
            How to read a USCIS case status
          </Link>{" "}
          <span className="text-soft">explains why statuses read the way they do and what one can&apos;t tell you.</span>
        </p>
      </header>{" "}
      {/* The ten kinds every status comes down to: the page's answer, each a jump to its statuses. */}
      <nav aria-label="The ten kinds" className="mt-8" data-answer="">
        <ul className="flex flex-wrap gap-2">
          {USCIS_STATUS_GROUPS.map((g) => (
            <li key={g.key}>
              <a href={`#${g.key}`} className="inline-flex min-h-11 items-center border-2 border-border bg-card px-3 text-base font-bold">
                {keepWhole(g.name)}
              </a>{" "}
            </li>
          ))}
        </ul>
      </nav>{" "}
      {i130Road.length > 1 && nextDoc ? (
        <section id="i130-road" className="mt-10 scroll-mt-24" aria-labelledby="i130-road-h">
          <h2 id="i130-road-h" className="font-heading text-2xl font-bold">
            <KeepWhole>{"The I-130's usual road"}</KeepWhole>
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            <KeepWhole>
              {`What came next for the I-130s our sample watched, step by step, over the ${formatInt(nextDoc.window)} days to ${formatAsOf(nextDoc.as_of)}. The last step is the consular road: with an I-485 filed beside it, an approved I-130 stays at USCIS instead.`}
            </KeepWhole>
          </p>{" "}
          <StatusPath steps={i130Road} label="The I-130's usual road, step by step" />{" "}
          <p className="mt-3 text-base">
            <Link href="/uscis-processing-times/i-130" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"I-130 processing time"}</KeepWhole>
            </Link>
          </p>
        </section>
      ) : null}{" "}
      <div className="mt-10 grid grid-cols-1 gap-8">
        {USCIS_STATUS_GROUPS.map((g) => {
          const asking = askingLines(g.titles);
          const rest = g.titles.filter((t) => !ownNext(t));
          return (
          <section key={g.key} id={g.key} aria-labelledby={`${g.key}-title`} className="scroll-mt-24 border-t-2 border-border pt-6">
            {/* The kind's colour is the one a status wears everywhere (approved green, denied red, waiting yellow,
                withdrawn purple), an ink band for the rest; the words name it, so colour never says it alone. */}
            <h2 id={`${g.key}-title`} className={`border-2 border-foreground px-3 py-2 font-heading text-2xl font-bold ${headingBand(g.key)}`}>
              {keepWhole(g.name)}
            </h2>{" "}
            <p className="mt-2 max-w-2xl text-base">{keepWhole(g.means)}</p>{" "}
            <p className="mt-2 max-w-2xl text-base text-soft">
              <b className="text-foreground">What to do:</b> {keepWhole(g.next)}
            </p>{" "}
            {asking.length > 0 ? (
              <div className="mt-4 max-w-2xl">
                <h3 className="font-heading text-lg font-bold">{keepWhole(`With their own next step: ${g.name}`)}</h3>{" "}
                <ul className="mt-2 grid grid-cols-1 gap-3 [&>*]:min-w-0">
                  {asking.map((a) => (
                    <li key={a.next} className="border-l-4 border-border pl-3 text-base">
                      {a.titles.map((t) => (
                        <b key={t} id={statusAnchor(t)} className="block scroll-mt-24">
                          {keepWhole(t)}{" "}
                        </b>
                      ))}{" "}
                      <span className="mt-0.5 block text-soft">{keepWhole(a.next)}</span>{" "}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}{" "}
            <StatusKindNext doc={nextDoc} kind={g.key} name={g.name} titles={g.titles} />{" "}
            {rest.length > 0 ? (
              <details className="mt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold">
                  {`USCIS's ${asking.length > 0 ? "other " : ""}${rest.length === 1 ? "wording" : `${rest.length} wordings`}`}
                </summary>
                <ul id={`${g.key}-wordings`} className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 [&>*]:min-w-0">
                  {rest.map((t) => (
                    <li key={t} id={statusAnchor(t)} className="scroll-mt-24 text-base">
                      {keepWhole(t)}{" "}
                    </li>
                  ))}
                </ul>{" "}
                <ListPages listId={`${g.key}-wordings`} total={rest.length} perPage={20} phonePerPage={10} paramKey={g.key} noun="wordings" />
              </details>
            ) : null}
          </section>
          );
        })}
      </div>{" "}
      <OpenOnHash />{" "}
      {nextDoc ? (
        <div id="next-method" className="mt-10 scroll-mt-24 border-t-2 border-border pt-4">
          <NextStatusMethod doc={nextDoc} />
        </div>
      ) : null}
      {/* The shared end of a data page: an email or a free account. */}
      <StageClosingBox stage="uscis" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
