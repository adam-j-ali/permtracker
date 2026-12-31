import type { Metadata } from "next";
import { IntentLink } from "@/components/ui/intent-link";

import { FormEndingsTable } from "@/components/uscis/FormEndingsTable";
import { headingBand } from "@/components/uscis/statusBand";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PhoneFold } from "@/components/ui/phone-fold";
import { SectionFold } from "@/components/ui/section-fold";
import { ListPages } from "@/components/ui/list-pages";
import { NextStatusMethod, StatusKindNext } from "@/components/uscis/NextStatuses";
import { StatusBranches } from "@/components/uscis/StatusBranches";
import { StatusPath } from "@/components/uscis/StatusPath";
import { trackerHref } from "@/lib/uscisFormFaces";
import { SITE_URL } from "@/lib/constants/site";
import { getSampleMonths, getSampleNext } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_BAR, CASE_STATUS_MARK } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { mainPath, ROAD_START } from "@/lib/uscisNext";
import { statusHref, statusMeans } from "@/lib/uscisStatusPages";
import { openGraphBase } from "@/lib/openGraphBase";
import { withSocialCard } from "@/lib/socialCard";
import { OpenOnHash } from "@/components/legal/OpenOnHash";
import { Fold, FoldList } from "@/components/data/Fold";
import { ASYLUM_TITLES, askingLines, ownNext, statusAnchor, USCIS_STATUS_GROUPS, whatToDo, type UscisStatusGroup } from "@/lib/uscis/statusGroups";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { softFail } from "@/lib/softRead";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { FoldCaret } from "@/components/data/Fold";
import { PagePicture } from "@/components/ui/page-picture";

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


/** The forms besides the I-130 whose usual road from the receipt is drawn: TPS, asylum and DACA. */
const OTHER_ROADS = [
  { form: "I-821", id: "i821-road", title: "The I-821 (TPS) usual road" },
  { form: "I-589", id: "i589-road", title: "The I-589 (asylum) usual road" },
  { form: "I-821D", id: "i821d-road", title: "The I-821D (DACA) usual road" },
] as const;

/** A kind's wordings outside the asylum ones, which stand together in their own section. */
const kindTitles = (g: UscisStatusGroup) => g.titles.filter((t) => !ASYLUM_TITLES.includes(t));

/** Each asylum wording with the kind it falls in, in the order a case goes. */
const ASYLUM_ROWS = ASYLUM_TITLES.flatMap((title) => {
  const group = USCIS_STATUS_GROUPS.find((g) => g.titles.includes(title));
  return group ? [{ title, group }] : [];
});

/** The kind's colour as a bar: the full colour, so the drawing reads on paper and in the dark (the heading's band is a tint). */
export default async function UscisCaseStatusesPage() {
  const [nextDoc, monthsDoc] = await Promise.all([
    getSampleNext().catch(softFail("uscis-case-statuses.getSampleNext", null)),
    getSampleMonths().catch(softFail("uscis-case-statuses.getSampleMonths", null)),
  ]);
  const base = SITE_URL;
  const mostWordings = Math.max(...USCIS_STATUS_GROUPS.map((g) => kindTitles(g).length));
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
        description: statusMeans({ title: t, group: g }),
        inDefinedTermSet: `${base}${PATH}`,
      })),
    ),
  };
  const total = USCIS_STATUS_GROUPS.reduce((n, g) => n + g.titles.length, 0);
  // A title with a page of its own is a link to it; the rest are words.
  const titled = (t: string) => {
    const href = statusHref(nextDoc, t);
    return href ? (
      <IntentLink href={href} className="link inline-flex min-h-11 items-center">
        {keepWhole(t)}
      </IntentLink>
    ) : (
      keepWhole(t)
    );
  };
  // The I-130's usual road from its receipt, from the moves the sample watched: asked as a picture, step by step.
  const i130Road = mainPath(nextDoc, "I-130", ROAD_START);

  // The same road for the other forms people follow here, each drawn only where the sample watched enough of it move.
  const formRoads = OTHER_ROADS.map((r) => ({ ...r, steps: mainPath(nextDoc, r.form, ROAD_START) }))
    .filter((r) => r.steps.length > 1);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <JsonLdScript schema={termSet} />
      <header className="pt-10 sm:pt-12">
        <PagePicture name="signpost" />{" "}
        <h1 className={PAGE_TITLE}>{TITLE}</h1>{" "}
        <p className="mt-4 max-w-2xl text-lg text-soft">
          <KeepWhole>
            {`USCIS's case status page shows one of about ${Math.round(total / 10) * 10} statuses. They come down to ten kinds. Find yours for what it means and what to do.`}
          </KeepWhole>
        </p>{" "}
        <p className="mt-4 text-base">
          <IntentLink href="/uscis-case-status" className="link font-bold">
            Look up a receipt&apos;s status
          </IntentLink>{" "}
          <span className="text-soft">and get an email when it changes.</span>
        </p>{" "}
        <p className="mt-2 text-base">
          <IntentLink href="/guides/what-uscis-case-statuses-mean" className="link">
            How to read a USCIS case status
          </IntentLink>{" "}
          <span className="text-soft">explains why statuses read the way they do and what one can&apos;t tell you.</span>
        </p>
      </header>{" "}
      {/* The ten kinds every status comes down to: the page's answer, each a jump to its statuses. */}
      <nav aria-label="The ten kinds" className="mt-8" data-answer="">
        <ul className="grid grid-cols-2 gap-2 lg:grid-cols-5 [&>*]:min-w-0">
          {USCIS_STATUS_GROUPS.map((g) => (
            <li key={g.key}>
              <a href={`#${g.key}`} className="flex h-full min-h-11 flex-col gap-1 border-2 border-border bg-card px-3 py-2 hover:border-foreground hover:bg-tint">
                <span className="text-base font-bold leading-snug">{keepWhole(g.name)}</span>{" "}
                <span className="text-sm text-soft">{`${kindTitles(g).length} ${kindTitles(g).length === 1 ? "wording" : "wordings"}`}</span>{" "}
                {/* How many of USCIS's wordings fall in this kind, in the kind's own colour. */}
                <span aria-hidden="true" className="mt-auto block h-2.5 w-full bg-sage">
                  <span className={`block h-full ${CASE_STATUS_BAR[SAMPLE_GROUP_TINT[g.key] ?? "flat"]}`} style={{ width: `${(kindTitles(g).length / mostWordings) * 100}%` }} />
                </span>
              </a>{" "}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-base">
          <a href="#asylum" className="link inline-flex min-h-11 items-center font-bold">
            Asylum applications are worded differently
          </a>
        </p>
      </nav>{" "}
      <div className="mt-10 grid grid-cols-1 gap-8 max-sm:gap-0">
        {USCIS_STATUS_GROUPS.map((g) => {
          const asking = askingLines(kindTitles(g));
          const rest = kindTitles(g).filter((t) => !ownNext(t));
          return (
          <section key={g.key} id={g.key} aria-labelledby={`${g.key}-title`} className="scroll-mt-24 border-t-2 border-border pt-6 max-sm:border-t-0 max-sm:pt-0">
            {/* The kind's colour is the one a status wears everywhere (approved green, denied red, waiting yellow,
                withdrawn purple), an ink band for the rest; the words name it, so colour never says it alone. */}
            <PhoneFold
              anchored
              row
              title={
                <hgroup className="min-w-0 flex-1">
                  <h2 id={`${g.key}-title`} className={`border-2 border-foreground px-3 py-2 ${SECTION_TITLE} ${headingBand(g.key)}`}>
                    {keepWhole(g.name)}
                  </h2>{" "}
                  <p className="mt-2 max-w-2xl text-base">{keepWhole(g.means)}</p>
                </hgroup>
              }
            >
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
                          {titled(t)}{" "}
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
              <details className="group/fold mt-3">
                <summary className="flex min-h-11 cursor-pointer items-center text-base font-bold gap-1.5">
                  {`USCIS's ${asking.length > 0 ? "other " : ""}${rest.length === 1 ? "wording" : `${rest.length} wordings`}`}
                  {" "}
                  <FoldCaret />
                </summary>
                <ul id={`${g.key}-wordings`} className="mt-2 grid grid-cols-1 gap-1 sm:grid-cols-2 [&>*]:min-w-0">
                  {rest.map((t) => (
                    <li key={t} id={statusAnchor(t)} className="scroll-mt-24 text-base">
                      {titled(t)}{" "}
                    </li>
                  ))}
                </ul>{" "}
                <ListPages listId={`${g.key}-wordings`} total={rest.length} perPage={20} phonePerPage={10} paramKey={g.key} noun="wordings" />
              </details>
            ) : null}
            </PhoneFold>
          </section>
          );
        })}
      </div>{" "}
      <section id="asylum" className="mt-10 max-sm:mt-0 scroll-mt-24" aria-labelledby="asylum-h">
        <SectionFold headingId="asylum-h" title={<KeepWhole>{"Asylum applications (Form I-589)"}</KeepWhole>} line="What each asylum wording means, and what to do.">
          <ul className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
            {ASYLUM_ROWS.map(({ title, group }) => (
              <li key={title} id={statusAnchor(title)} className="scroll-mt-24 border-2 border-border bg-card p-3 text-base">
                <h3 className="font-heading text-lg font-bold leading-snug">{titled(title)}</h3>{" "}
                <p className="mt-1 flex items-center gap-2 text-sm font-bold">
                  <span aria-hidden="true" className={`block size-4 shrink-0 border-2 border-foreground ${CASE_STATUS_MARK[SAMPLE_GROUP_TINT[group.key] ?? "flat"]}`} />{" "}
                  <span>{group.name}</span>
                </p>{" "}
                <p className="mt-2">{keepWhole(statusMeans({ title, group }))}</p>{" "}
                <p className="mt-2 text-soft">
                  <b className="text-foreground">What to do:</b> {keepWhole(whatToDo(title) ?? group.next)}
                </p>
              </li>
            ))}
          </ul>
        </SectionFold>
      </section>{" "}
      <OpenOnHash />{" "}
      <section id="usual-order" className="mt-10 max-sm:mt-0 scroll-mt-24" aria-labelledby="usual-order-h">
        <SectionFold headingId="usual-order-h" title="The usual order" line="From received to decided, drawn step by step.">
        <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
          Not every case has every step, and some skip straight to a decision. Tap a status for what it means.
        </p>{" "}
        <StatusBranches />
        </SectionFold>
      </section>{" "}
      {i130Road.length > 1 && nextDoc ? (
        <section id="i130-road" className="mt-10 max-sm:mt-0 scroll-mt-24" aria-labelledby="i130-road-h">
          <SectionFold headingId="i130-road-h" title={<KeepWhole>{"The I-130's usual road"}</KeepWhole>} foldOnWide line={nextDoc ? `${i130Road.length} steps after the receipt, from the receipts we check, as of ${formatAsOf(nextDoc.as_of)}.` : "What came next after the receipt, step by step."}>
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            <KeepWhole>
              {`What came next for the I-130s we watched, step by step, over the ${formatInt(nextDoc.window)} days to ${formatAsOf(nextDoc.as_of)}. The last step is the consular road: with an I-485 filed beside it, an approved I-130 stays at USCIS instead.`}
            </KeepWhole>
          </p>{" "}
          <StatusPath steps={i130Road} label="The I-130's usual road, step by step" />{" "}
          <I130CategoryNote className="mt-3" />{" "}
          <p className="mt-3 text-base">
            <IntentLink href={trackerHref("I-130")!} className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"I-130 case status"}</KeepWhole>
            </IntentLink>{" "}
            <IntentLink href="/uscis-processing-times/i-130" className="link ml-6 inline-flex min-h-11 items-center">
              <KeepWhole>{"I-130 processing time"}</KeepWhole>
            </IntentLink>
          </p>
          </SectionFold>
        </section>
      ) : null}{" "}
      {nextDoc
        ? formRoads.map((r) => (
            <section key={r.form} id={r.id} className="mt-10 max-sm:mt-0 scroll-mt-24" aria-labelledby={`${r.id}-h`}>
              <SectionFold headingId={`${r.id}-h`} title={<KeepWhole>{r.title}</KeepWhole>} foldOnWide line={`${r.steps.length} steps after the receipt, from the receipts we check, as of ${formatAsOf(nextDoc.as_of)}.`}>
              <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
                <KeepWhole>
                  {`What came next for the ${r.form}s we watched, step by step, over the ${formatInt(nextDoc.window)} days to ${formatAsOf(nextDoc.as_of)}.`}
                </KeepWhole>
              </p>{" "}
              <StatusPath steps={r.steps} label={`${r.title}, step by step`} />{" "}
              {trackerHref(r.form) ? (
                <p className="mt-3 text-base">
                  <IntentLink href={trackerHref(r.form)!} className="link inline-flex min-h-11 items-center">
                    <KeepWhole>{`${r.form} case status`}</KeepWhole>
                  </IntentLink>
                </p>
              ) : null}
              </SectionFold>
            </section>
          ))
        : null}{" "}
      {monthsDoc ? <FormEndingsTable doc={monthsDoc} /> : null}{" "}
      <section className="mt-10 max-w-2xl" aria-labelledby="tps-asylum-h">
        <h2 id="tps-asylum-h" className={SECTION_TITLE}>
          <KeepWhole>{"TPS (Form I-821) and asylum (Form I-589)"}</KeepWhole>
        </h2>{" "}
        <p className="mt-2 text-base leading-relaxed">
          <KeepWhole>{"Either receipt can be looked up here, like any other form's. USCIS posts no processing time for the I-589."}</KeepWhole>
        </p>{" "}
        <ul className="mt-1 space-y-1">
          <li>
            <IntentLink href="/uscis-case-status" className="link inline-flex min-h-11 items-center">Look up a receipt, and get an email when it changes</IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href="/tps" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"TPS: each country's dates, and the I-821 decisions"}</KeepWhole>
            </IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href="/uscis-processing-times/i-589" className="link inline-flex min-h-11 items-center">
              <KeepWhole>{"The I-589: USCIS's figures and the immigration courts'"}</KeepWhole>
            </IntentLink>{" "}
          </li>{" "}
          <li>
            <IntentLink href="/tools/asylum-clock" className="link inline-flex min-h-11 items-center">
              When you can file for a work permit: the asylum clock
            </IntentLink>{" "}
          </li>
        </ul>
      </section>{" "}
      {/* Questions people ask beside a status, each answered from USCIS's own page. */}
      <FoldList className="mt-10 max-w-3xl sm:mt-10">
        <Fold id="myprogress-tab" title="There's no myProgress tab on my case" hint="USCIS's own notices, read Dec 22, 2026">
          <p className="text-base leading-relaxed">
            myProgress is USCIS&apos;s estimate of the wait, shown in your online account. USCIS said the tab appears for a
            form you filed online or linked with an online access code: the{" "}
            <a href="https://www.uscis.gov/archive/uscis-expands-myprogress-to-form-i-765-and-form-i-131" target="_blank" rel="noopener noreferrer" className="link">
              <KeepWhole>{"N-400, I-90, I-130, I-765 and I-131 (July 2023)"}</KeepWhole>
            </a>
            , then the{" "}
            <a href="https://www.uscis.gov/archive/uscis-expands-myprogress-to-form-i-485-and-form-i-821" target="_blank" rel="noopener noreferrer" className="link">
              <KeepWhole>{"I-821 and some I-485s (November 2023)"}</KeepWhole>
            </a>
            <KeepWhole>
              {". At first the I-485 had it for family-based and Afghan special immigrant applicants only. USCIS " +
                "has since archived both notices, so the list may have changed."}
            </KeepWhole>
          </p>
        </Fold>{" "}
        <Fold id="interview-waiver-cancelled" title="My interview waiver was cancelled" hint="USCIS's Policy Manual, read Dec 22, 2026">
          <p className="text-base leading-relaxed">
            <KeepWhole>
              {"USCIS says every green card applicant filing Form I-485 is interviewed unless it waives the " +
                "interview, and that it decides that case by case."}
            </KeepWhole>{" "}
            <a href="https://www.uscis.gov/policy-manual/volume-7-part-a-chapter-5" target="_blank" rel="noopener noreferrer" className="link">
              <KeepWhole>{"USCIS's interview guidelines"}</KeepWhole>
            </a>
            . So if you&apos;re told a waiver was cancelled, expect to be interviewed. It isn&apos;t a denial, and USCIS
            publishes no case status with that name. The day and time come in an interview notice.
          </p>
        </Fold>{" "}
        <Fold id="card-in-mail" title="My card was mailed and it isn't here" hint="USCIS's delivery page, read Dec 22, 2026">
          <p className="text-base leading-relaxed">
            USCIS says it mails green cards and work permits by Priority Mail with delivery confirmation, and that your
            online account shows the USPS tracking number. Type that number on{" "}
            <a href="https://tools.usps.com/tracking/" target="_blank" rel="noopener noreferrer" className="link">
              USPS tracking
            </a>
            . If it says delivered and you don&apos;t have the card, start a search on{" "}
            <a href="https://www.usps.com/help/missing-mail.htm" target="_blank" rel="noopener noreferrer" className="link">
              <KeepWhole>{"USPS's missing mail page"}</KeepWhole>
            </a>
            , and check the address USCIS has for you.{" "}
            <a href="https://www.uscis.gov/forms/filing-guidance/how-to-track-delivery-of-uscis-issued-notices-and-documents" target="_blank" rel="noopener noreferrer" className="link">
              What USCIS says about lost mail
            </a>
            .
          </p>
        </Fold>{" "}
        <Fold id="returned-mail" title="My card or notice came back undelivered" hint="USCIS's delivery page, read Dec 22, 2026">
          <p className="text-base leading-relaxed">
            USCIS says it tries to send a returned card again, and that you generally need to file a new form before it
            replaces one that never reached you.{" "}
            <a href="https://www.uscis.gov/forms/filing-guidance/how-to-track-delivery-of-uscis-issued-notices-and-documents" target="_blank" rel="noopener noreferrer" className="link">
              How to track and replace a mailed document
            </a>
            . Fix your address with USCIS first: in 2018 it said it{" "}
            <a href="https://www.uscis.gov/archive/undeliverable-permanent-resident-and-employment-authorization-cards-and-travel-documents-to-be" target="_blank" rel="noopener noreferrer" className="link">
              destroys a returned card after 60 business days
            </a>
            {" "}if nobody gives it the right address.
          </p>
        </Fold>
      </FoldList>{" "}
      {nextDoc ? (
        <div id="next-method" className="mt-10 scroll-mt-24 border-t-2 border-border pt-4">
          <NextStatusMethod doc={nextDoc} />
        </div>
      ) : null}
      <p className="mt-8 text-base">
        <IntentLink href="/guides/what-uscis-case-statuses-mean" className="link inline-flex min-h-11 items-center">
          Guide: what USCIS case statuses mean
        </IntentLink>
      </p>{" "}
      {/* The shared end of a data page: an email or a free account. */}
      <StageClosingBox stage="uscis" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
