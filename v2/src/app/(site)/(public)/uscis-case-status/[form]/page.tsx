/**
 * /uscis-case-status/i-485: where one form's case is and what its status means. The receipt box is the one the plain
 * lookup uses; how long the form takes stays on its processing-time page and the day-by-day approvals on its decisions
 * page, which this page links to and repeats neither. Which forms have one is TRACKER_FACES (lib/uscisFormFaces.ts).
 */

import { monthLabel } from "@/lib/uscisQuarterlyShape";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isMonthForm } from "@convex/lib/monthAlerts";
import { ShareFormDates } from "@/components/community/ShareFormDates";
import { DataProvenance } from "@/components/data/DataProvenance";
import { Figure, FigureRow } from "@/components/data/FigureRow";
import { LinkRows, type LinkRow } from "@/components/data/LinkRows";
import { GuidesTagged } from "@/components/content/GuidesFor";
import { CrumbData } from "@/components/seo/CrumbData";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { ExampleReceipt } from "@/components/uscis/ExampleReceipt";
import { easternDay } from "@/lib/time";
import { UscisReceiptForm } from "@/components/tools/UscisReceiptForm";
import { KeepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { I130CategoryNote } from "@/components/uscis/I130Categories";
import { NextStatusMethod, windowLine } from "@/components/uscis/NextStatuses";
import { StatusPath } from "@/components/uscis/StatusPath";
import { TrackerGrid } from "@/components/uscis/TrackerGrid";
import { WeekLine } from "@/components/uscis/WeekAgainstLast";
import { SilentUpdateLink } from "@/components/uscis/SilentUpdateLink";
import { SITE_URL } from "@/lib/constants/site";
import { datasetSchemaFor } from "@/lib/datasetSchema";
import { getTwoWeeks } from "@/lib/db/uscisDecisions";
import { getBlockReceivedSpans, getSampleMonths, getSampleNext } from "@/lib/db/uscisSample";
import { formatAsOf } from "@/lib/dolFormat";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { formEndingsOf } from "@/lib/uscis/formEndings";
import { EMPLOYER_FILED, whatToDoFor } from "@/lib/uscis/formNext";
import { uscisPublic } from "@/lib/uscis/torchClient";
import { formView } from "@/lib/uscisBoard";
import { FORM_FACES, trackerHref, trackerName, trackerTags, trackerTitle, TRACKER_FACES, TRACKER_FORMS } from "@/lib/uscisFormFaces";
import { formPage } from "@/lib/uscisForms";
import { receiptPath } from "@/lib/uscisNext";
import { blocksInMonth } from "@/lib/uscisSample";
import { statusHref } from "@/lib/uscisStatusPages";
import { UscisStatusAlso } from "../UscisStatusShell";

export const revalidate = 86400;
export const dynamicParams = false;

type Params = Promise<{ form: string }>;

export function generateStaticParams(): { form: string }[] {
  return TRACKER_FORMS.map((f) => ({ form: f.toLowerCase() }));
}

function trackedForm(slug: string): string {
  const form = formPage(slug)?.form;
  if (!form || !TRACKER_FACES[form]) notFound();
  return form;
}

const descriptionOf = (form: string) => `${TRACKER_FACES[form]!.about} See your last status and get an email when it changes.`;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const form = trackedForm((await params).form);
  const path = trackerHref(form)!;
  const title = trackerTitle(form);
  const description = descriptionOf(form);
  return withSocialCard(
    { title, description, alternates: { canonical: path }, openGraph: { ...openGraphBase, title: `${title} | PERM Tracker`, description, url: path } },
    "uscis-case-status",
  );
}

export default async function FormTrackerPage({ params }: { params: Params }) {
  const slug = (await params).form;
  const form = trackedForm(slug);
  const path = trackerHref(form)!;
  const name = trackerName(form);
  const monthly = isMonthForm(form);
  const [nextDoc, monthsDoc, spans, weeks] = await Promise.all([
    // Throws on a failed read, so the page keeps its last good render.
    getSampleNext(),
    getSampleMonths().catch(softFail("uscis-case-status/[form].months", null)),
    getBlockReceivedSpans().catch(softFail("uscis-case-status/[form].blocks", null)),
    monthly ? getTwoWeeks().catch(softFail("uscis-case-status/[form].weeks", null)) : null,
  ]);
  const road = receiptPath(nextDoc, form);
  const endings = monthsDoc ? formEndingsOf(monthsDoc, form) : null;
  const reached = monthsDoc ? formView(monthsDoc, form, form).reached?.reached.month : null;
  const blocks = reached && spans ? blocksInMonth({ by_block: spans }, reached) : null;

  const faqs = [
    {
      q: `How do I check my ${form} case status?`,
      a: `Type the 13-character receipt number from your I-797 notice. You see the last status we saw for it and can ask for an email when it changes. USCIS's Case Status Online has today's answer.`,
    },
    {
      q: `Where is my ${form} receipt number?`,
      a: EMPLOYER_FILED.has(form)
        ? `On the I-797 notice USCIS sends after it accepts the filing. It goes to the employer or its lawyer${form === "I-140" ? ", or to you if you filed for yourself" : ""}, so ask them for the number.`
        : "At the top of the I-797 notice USCIS mailed after it accepted the filing, and in your USCIS online account if you filed online.",
    },
  ];
  const nextSteps: LinkRow[] = [
    { href: `/uscis-processing-times/${slug}`, title: `How long the ${form} takes`, note: "USCIS's figures and posted times." },
    ...(monthly ? [{ href: `/uscis-decisions/${slug}`, title: `${form} approvals, day by day`, note: "This month's approvals and denials." }] : []),
    {
      href: blocks ? `/uscis-receipt-blocks/${blocks[1]}#form=${form}` : "/uscis-receipt-blocks",
      title: blocks ? `${form} cases in receipt block ${blocks[1]}` : "USCIS receipt blocks",
      note: "How cases numbered near yours are moving.",
    },
    ...(form === "I-485" ? [{ href: "/i485-by-field-office", title: "I-485 by field office", note: "Each office's pending cases and pace." }] : []),
    { href: "/uscis-case-statuses", title: "What every case status means" },
  ];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <CrumbData path={path} name={`${name} case status`} />{" "}
      <JsonLdScript schema={getFAQPageSchema(faqs)} />
      {nextDoc && road.length ? (
        <JsonLdScript
          schema={datasetSchemaFor(SITE_URL, ["uscis-sample"], {
            name: `${form} case statuses and what comes next`,
            description: `${TRACKER_FACES[form]!.about} ${windowLine(nextDoc)}`,
            url: `${SITE_URL}${path}`,
            dateModified: nextDoc.as_of,
            variableMeasured: [`${form} case status`, "Next case status", "Days between statuses"],
          })}
        />
      ) : null}
      <header className="max-w-3xl pt-10 sm:pt-12">
        <PagePicture name={FORM_FACES[form]!.picture} />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{`${name} case status tracker`}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 text-lg leading-relaxed text-soft">
          <KeepWhole>{`Type your receipt number for its last status, an email when it changes, and how ${form}s filed near it are moving.`}</KeepWhole>
        </p>
      </header>{" "}
      <div className="mt-8 grid grid-cols-1 items-start gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <div className="border-2 border-border bg-tint p-5 shadow-hard sm:p-6">
          <UscisReceiptForm defaultValue="" live={uscisPublic()} />
        </div>{" "}
        <ExampleReceipt today={easternDay()} form={form} statuses={road.map((s) => s.status)} />
      </div>{" "}
      <UscisStatusAlso live={uscisPublic()} />{" "}
      <p className="mt-4 max-w-2xl text-base leading-relaxed">
        <KeepWhole>{TRACKER_FACES[form]!.about}</KeepWhole>
      </p>{" "}
      {nextDoc && road.length ? (
        <section aria-labelledby="meaning-title" className="mt-12">
          <h2 id="meaning-title" className={SECTION_TITLE}>
            <KeepWhole>{`What your ${form} status means`}</KeepWhole>
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed text-soft">
            <KeepWhole>{`The usual road of an ${form} from its receipt, with what to do at each step. ${windowLine(nextDoc)}`}</KeepWhole>
          </p>{" "}
          <StatusPath
            steps={road}
            label={`The usual road for the ${form}, step by step`}
            hrefOf={(s) => statusHref(nextDoc, s)}
            belowStep={(status) => whatToDoFor(form, status)}
          />{" "}
          {form === "I-130" ? <I130CategoryNote className="mt-3" /> : null}{" "}
          <NextStatusMethod doc={nextDoc} className="mt-3" />
        </section>
      ) : null}{" "}
      {endings && monthsDoc ? (
        <section aria-labelledby="ends-title" className="mt-12">
          <h2 id="ends-title" className={SECTION_TITLE}>
            <KeepWhole>{`How ${form} cases have ended`}</KeepWhole>
          </h2>{" "}
          <p className="mt-2 max-w-2xl text-base leading-relaxed">
            <KeepWhole>
              {`Of ${formatInt(endings.counted)} ${form} cases we have checked, ${formatInt(endings.approved)} are approved and ${formatInt(endings.open)} still open, as of ${formatAsOf(monthsDoc.as_of)}.`}
            </KeepWhole>
          </p>{" "}
          <FigureRow className="mt-4">
            <Figure label="Approved" kind="measured" value={formatInt(endings.approved)} />
            {endings.denied === null ? null : <Figure label="Denied" kind="measured" value={formatInt(endings.denied)} />}
            <Figure label="Withdrawn or closed" kind="measured" value={formatInt(endings.other)} />
            {endings.revoked ? <Figure label="Revoked or ended" kind="measured" value={formatInt(endings.revoked)} /> : null}
            <Figure label="Still open" kind="measured" value={formatInt(endings.open)} />
          </FigureRow>{" "}
          {endings.denied === null ? (
            <p className="mt-3 max-w-2xl text-base leading-relaxed">
              <KeepWhole>{`Denials aren't counted here: USCIS's online status hardly ever names one for the ${form}. USCIS mails its decision, so read the letter.`}</KeepWhole>
            </p>
          ) : null}{" "}
          {TRACKER_FACES[form]!.endingsNote ? (
            <p className="mt-3 max-w-2xl text-base leading-relaxed">
              <KeepWhole>
                {[
                  TRACKER_FACES[form]!.endingsNote,
                  endings.revokedFiled
                    ? `USCIS prints no day on that status. The cases counted there were filed from ${monthLabel(endings.revokedFiled.from)} to ${monthLabel(endings.revokedFiled.to)}.`
                    : "",
                ].join(" ").trim()}
              </KeepWhole>
            </p>
          ) : null}{" "}
          <p className="mt-2 max-w-2xl text-sm text-soft">These are counts, not approval rates: we check some filing months far more fully than others.</p>
        </section>
      ) : null}{" "}
      {monthly ? <WeekLine doc={weeks} form={form} href={`/uscis-decisions/${slug}`} more={`${form} approvals day by day`} /> : null}{" "}
      <SilentUpdateLink className="mt-10 max-w-3xl" />{" "}
      <section aria-labelledby="next-title" className="mt-12 max-w-3xl">
        <h2 id="next-title" className={SECTION_TITLE}>
          Where to go next
        </h2>{" "}
        <LinkRows className="mt-3" rows={nextSteps} />{" "}
        <ShareFormDates form={form} className="mt-4" />
      </section>{" "}
      <section aria-labelledby="faq-title" className="mt-12 max-w-3xl">
        <h2 id="faq-title" className={SECTION_TITLE}>
          FAQs
        </h2>{" "}
        <FaqList items={faqs} openFirst={false} />
      </section>{" "}
      <GuidesTagged tags={trackerTags(form)} fallback="/uscis-case-status" />{" "}
      <TrackerGrid current={form} className="mt-12" />{" "}
      <DataProvenance datasets={["uscis-sample"]} className="mt-10" />{" "}
      <StageClosingBox stage="uscis" source="data-page-end" className="mt-16 max-w-5xl" />
    </div>
  );
}
