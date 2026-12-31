import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { cache, Fragment } from "react";

import { SocCodeText } from "@/components/data/SocCodeText";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { keepWhole } from "@/components/ui/keep-whole";
import { onetForSoc, firstSentence } from "@/lib/db/reference";
import { codeNeighbours, getSocCodes, titlesForCode } from "@/lib/db/socTitles";
import { formatShare } from "@/lib/format";
import { softFail } from "@/lib/softRead";
import { socGroup } from "@/lib/socCode";
import { predecessorsOf, replacementsOf } from "@/lib/socCrosswalk";
import { codeHref, zoneLabelOf } from "@/lib/socFinder";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { getFAQPageSchema } from "@/lib/structuredData";
import { titleSlug } from "@/lib/socTitleKey";

/** How many of the code's job titles the first section names. */
const TITLES_NAMED = 5;
/** O*NET's description is quoted whole up to this, else its first sentence. */
const DESCRIPTION_MAX = 320;
/** The set a `DefinedTerm` belongs to: BLS's own list of codes. */
const SOC_SET = "https://www.bls.gov/soc/";

const LINK = "link inline-flex min-h-11 items-center";

/** "a, b and c", each item drawn as `draw` draws it. */
function Listed<T>({ items, draw }: { items: readonly T[]; draw: (t: T) => React.ReactNode }) {
  return items.map((item, i) => (
    <Fragment key={i}>
      {draw(item)}
      {i < items.length - 2 ? ", " : i === items.length - 2 ? " and " : ""}
    </Fragment>
  ));
}

/** The section's reads, once a request: a page starts them beside its own (`codeIntroReads`). */
export const codeIntroReads = cache(async (code: string | null) => {
  const soc = socGroup(code);
  if (!soc) return null;
  const [onet, titles, codes] = await Promise.all([
    onetForSoc(soc),
    titlesForCode(soc, 12),
    getSocCodes().catch(softFail("soc/CodeIntro.getSocCodes", null)),
  ]);
  const neighbours = titles.filed.length
    ? await codeNeighbours(soc, titles.filed).catch(softFail("soc/CodeIntro.codeNeighbours", []))
    : [];
  return { soc, onet, titles, codes, neighbours };
});

/**
 * The first section of an occupation page, answering "what is SOC 15-1252": the official description and Job Zone,
 * the job titles filed most under it, DOL's wage levels for it, the codes the same titles are also filed under, and
 * how its number relates to BLS's 2010 codes. The question and answer are also the page's FAQ data and the code a
 * `DefinedTerm`.
 */
export async function CodeIntro({ code, shown, name, url }: { code: string; shown: string; name: string | null; url: string }) {
  const read = await codeIntroReads(code);
  if (!read) return null;
  const { soc, onet, titles, codes, neighbours } = read;
  const job = onet?.occupations.find((o) => o.code === code) ?? onet?.occupations[0];
  const zone = job?.jobZone != null ? onet?.zones[String(job.jobZone)]?.name.replace(/^Job Zone [\w-]+: /, "") : null;
  // Where DOL prints no usable title, O*NET's own name for the job stands in.
  const label = name ?? job?.title ?? null;
  const description = job?.description
    ? job.description.length <= DESCRIPTION_MAX
      ? job.description
      : firstSentence(job.description, DESCRIPTION_MAX)
    : null;
  const replaced = replacementsOf(soc);
  const predecessors = replaced.length ? [] : predecessorsOf(soc).filter((p) => p.code !== soc);
  const pageMin = codes?.pageMin ?? Infinity;
  const named = titles.filed.slice(0, TITLES_NAMED);
  const question = `What is SOC code ${shown}?`;
  const answer = [
    label ? `SOC ${shown} is ${label}${replaced.length ? ", one of BLS's 2010 codes" : ""}.` : `SOC ${shown} has no job title in DOL's files.`,
    description ? `O*NET describes the job this way: ${description}` : null,
    job?.jobZone != null ? `It's in O*NET Job Zone ${zoneLabelOf(job.jobZone)} of 5${zone ? ` (${zone.toLowerCase()})` : ""}.` : null,
  ]
    .filter(Boolean)
    .join(" ");
  const term = {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: label ?? `SOC ${shown}`,
    termCode: shown,
    url,
    inDefinedTermSet: SOC_SET,
    ...(description ? { description } : {}),
  };
  const codeLink = (soc2: string, label: string, slug: string | null) => (
    <IntentLink href={codeHref(soc2, slug)} className="link">
      <span className="whitespace-nowrap font-mono">{soc2}</span> {keepWhole(label)}
    </IntentLink>
  );
  return (
    <section id="code" aria-labelledby="code-title" className="mt-10 scroll-mt-14">
      <JsonLdScript schema={[term, getFAQPageSchema([{ q: question, a: answer }])]} />
      <h2 id="code-title" className={SECTION_TITLE}>
        <SocCodeText text={question} />
      </h2>{" "}
      <p className="mt-3 max-w-3xl text-base leading-relaxed">
        <SocCodeText text={answer} />
      </p>{" "}
      {replaced.length ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          BLS&apos;s 2018 list replaced it with{" "}
          <Listed
            items={replaced}
            draw={(r) => codeLink(r, codes?.codes.get(r)?.title ?? r, codes?.codes.get(r)?.slug ?? null)}
          />
          {replaced.length > 1 ? ". Pick the one whose duties match the job." : "."}
        </p>
      ) : null}{" "}
      {predecessors.length ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          Before 2018, BLS filed this job as{" "}
          <Listed
            items={predecessors}
            draw={(p) => (
              <Link href={`/soc-codes?q=${p.code}`} className="link">
                <span className="whitespace-nowrap font-mono">{p.code}</span> {keepWhole(p.title)}
              </Link>
            )}
          />
          .
        </p>
      ) : null}{" "}
      {named.length ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          Job titles employers filed under {soc} most:{" "}
          <Listed
            items={named}
            draw={(t) =>
              t.keyFilings >= pageMin ? (
                <Link href={`/soc-codes/${titleSlug(t.key)}`} className="link">
                  {keepWhole(t.title)}
                </Link>
              ) : (
                <>{keepWhole(t.title)}</>
              )
            }
          />
          .
        </p>
      ) : null}{" "}
      {neighbours.length ? (
        <p className="mt-3 max-w-3xl text-base leading-relaxed">
          Filings with the same titles also went to{" "}
          <Listed
            items={neighbours}
            draw={(n) => (
              <>
                {codeLink(n.soc, n.title, n.slug)} ({formatShare(n.share)})
              </>
            )}
          />
          .
        </p>
      ) : null}{" "}
      <p className="mt-2 text-base">
        <Link href={`/tools/wage-levels?soc=${soc}`} className={LINK}>
          DOL&apos;s four wage levels for {shown}, by area
        </Link>
      </p>
    </section>
  );
}
