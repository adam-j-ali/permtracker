import type { Metadata } from "next";
import { NextTool } from "@/components/tools/NextTool";
import { PhonePart } from "@/components/ui/phone-part";
import { FinePrint } from "@/components/data/FinePrint";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { MoreText } from "@/components/data/MoreText";
import Link from "next/link";
import { ArrowRightIcon } from "@phosphor-icons/react/ssr";

import { PhoneFold } from "@/components/ui/phone-fold";
import { ReportedI140 } from "@/components/community/ReportedI140";
import { DataProvenance } from "@/components/data/DataProvenance";
import { StackedBar } from "@/components/data/BarRows";
import { JsonLdScript } from "@/components/seo/JsonLdScript";
import { FaqList } from "@/components/tools/FaqList";
import { VisaChooser } from "@/components/tools/VisaChooser";
import { BUTTON_WRAPS, buttonVariants } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { getReportedSummary } from "@/lib/db/reportedSummary";
import { getI140Snapshot } from "@/lib/db/uscisI140";
import { formatInt, formatShare } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import type { ReportedSummary } from "@/lib/reportedSummary";
import { selfPetitionPaths, selfPetitionReports, type SelfPetitionPath } from "@/lib/selfPetition";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";
import { getFAQPageSchema } from "@/lib/structuredData";
import { quarterLabel } from "@/lib/uscisQuarterlyShape";
import { cn } from "@/lib/utils";
import { PAGE_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import { getVisaBulletins } from "@/lib/db/publicData";
import { latestChooserBulletin } from "@/lib/visaChooser";
import { PagePicture } from "@/components/ui/page-picture";

/**
 * "Can I get a green card without an employer?" Two employment categories let a person file their own I-140, with
 * no job offer and no PERM: the national interest waiver (EB-2 NIW, 8 CFR 204.5(k) and Matter of Dhanasar) and
 * extraordinary ability (EB-1A, 8 CFR 204.5(h)). The page sets them beside EB-2 with a PERM, from USCIS's own I-140
 * quarter, opens the site's one category chooser on "no employer", shows people's reported self-petitions, and says
 * what a founder sponsoring themselves through their own company faces (20 CFR 656.17(l)).
 */

const PATH = "/self-petition";
const TITLE = "Green Card Without an Employer: NIW and EB-1A";
const DESCRIPTION =
  "Two green cards need no employer and no PERM: the EB-2 national interest waiver and EB-1A. How often USCIS approves each, the tests, and reported times.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "self-petition",
);

// USCIS publishes the I-140 file each quarter and the reported cases rebuild hourly; a day bounds both, and the
// ingests expire the page when its data moves.
export const revalidate = 86400;

const FAQS = [
  {
    q: "Can I file my own green card petition without an employer?",
    a: "Yes, in two employment categories. The EB-2 national interest waiver lets a person with an advanced degree or exceptional ability file their own I-140 if their work has substantial merit and national importance, they're well positioned to advance it, and it would benefit the United States to waive the job offer and the labor certification. EB-1A, extraordinary ability, needs sustained national or international acclaim, shown by a major award or at least three of ten kinds of evidence. Neither needs a PERM.",
  },
  {
    q: "Which is easier to get approved, the national interest waiver or EB-1A?",
    a: "Neither is easy. Both are judged on evidence, case by case, and USCIS approves a far smaller share of them than of EB-2 petitions that come with a PERM. This page shows the newest quarter's shares from USCIS's own I-140 file.",
  },
  {
    q: "Does a self-petition still wait for the visa bulletin?",
    a: "Yes. A national interest waiver joins the EB-2 line and EB-1A the EB-1 line, for your country of birth. Your priority date is the day USCIS receives the I-140, since there's no PERM to set it earlier.",
  },
  {
    q: "Can my own company sponsor me through PERM instead?",
    a: "It can, but DOL looks hard at it. When the worker owns part of the company, is related to its owners, or it has few employees, the employer must show the job is a real opening available to any US worker, with its ownership, finances and who makes hiring decisions (20 CFR 656.17(l)). Many of these cases are audited.",
  },
  {
    q: "Can I challenge an EB-1A denial in court?",
    a: "Yes, in federal court. On December 11, 2026, the Eleventh Circuit (Florida, Georgia and Alabama) held that courts can review an EB-1A petition denial, and that you don't have to appeal to USCIS's Administrative Appeals Office first. The same decision upheld USCIS's two-step review: meeting three of the ten criteria isn't enough by itself, because the officer then weighs all the evidence together. The case is Pons-Puig v. Director, Texas Service Center, No. 25-11236. Ask a lawyer about deadlines before you skip an appeal.",
  },
  {
    q: "Is O-1 a green card?",
    a: "No. O-1 is a temporary work visa for extraordinary ability, filed by a US employer or an agent. Its evidence overlaps with EB-1A, so people often move from one to the other, but the green card is the separate I-140.",
  },
];

/** "FY2026 Q3" -> "FY2026 Q3 (Apr to Jun 2026)", anything else verbatim. */
function quarterName(asOf: string): string {
  const m = /^FY(\d{4}) Q([1-4])$/.exec(asOf.trim());
  return m ? quarterLabel(Number(m[1]), Number(m[2])) : asOf;
}

const STATUS_TONES = ["bg-chart-green", "bg-chart-red"] as const;

function DecisionBar({ path }: { path: SelfPetitionPath }) {
  return (
    <li className="object p-5">
      {" "}
      <p className="flex items-baseline justify-between gap-x-4">
        <span className="min-w-0 font-heading text-lg font-bold">
          <KeepWhole>{path.name}</KeepWhole>
        </span>{" "}
        <span className="shrink-0 font-mono text-2xl font-bold tabular-nums">
          {path.approvedShare === null ? "None decided" : formatShare(path.approvedShare)}
        </span>
      </p>{" "}
      <p className="mt-1 text-sm text-muted-foreground">
        {path.selfFiled ? "Filed by the person, no PERM" : "Filed by the employer, after a PERM"}
      </p>{" "}
      <StackedBar
        className="mt-3"
        label={`${path.name}: decisions in the quarter`}
        tones={STATUS_TONES}
        segments={[
          { key: "approved", label: "Approved", value: path.approved },
          { key: "denied", label: "Denied", value: path.denied },
        ]}
      />{" "}
      <p className="mt-2 text-sm text-soft">{`${formatInt(path.pending)} waiting at USCIS at the quarter's end`}</p>
    </li>
  );
}

const ROWS: { label: string; niw: string; eb1a: string }[] = [
  { label: "Who files", niw: "You, or anyone on your behalf", eb1a: "You, or anyone on your behalf" },
  {
    label: "The test",
    niw: "An advanced degree or exceptional ability, and work of substantial merit and national importance that you're well positioned to advance (USCIS's three-part test from Matter of Dhanasar)",
    eb1a: "Sustained national or international acclaim: a major internationally recognized award, or at least three of ten kinds of evidence, such as judging others' work or published material about you (8 CFR 204.5(h))",
  },
  { label: "A job offer or PERM", niw: "Neither", eb1a: "Neither, though you must keep working in your field" },
  { label: "Premium processing", niw: "USCIS acts within 45 business days", eb1a: "USCIS acts within 15 business days" },
  { label: "Priority date", niw: "The day USCIS receives the I-140", eb1a: "The day USCIS receives the I-140" },
  { label: "Visa bulletin line", niw: "EB-2, for your country of birth", eb1a: "EB-1, for your country of birth" },
];

export default async function SelfPetitionPage() {
  const [snapshot, summary, bulletins] = await Promise.all([
    getI140Snapshot(revalidate),
    // People's reports sit beside USCIS's figures; the page stands without them, so a failed read is recorded.
    getReportedSummary().catch(softFail<ReportedSummary | null>("self-petition/page.summary", null)),
    // The quiz's lines in the newest bulletin: it shows without them.
    getVisaBulletins().catch(softFail<Awaited<ReturnType<typeof getVisaBulletins>>>("self-petition/page.bulletins", [])),
  ]);
  const paths = snapshot ? selfPetitionPaths(snapshot.subtypes) : [];
  const niw = paths.find((p) => p.code === "NIW");
  const withPerm = paths.find((p) => p.code === "E21");
  const quarter = snapshot ? quarterName(snapshot.asOfQuarter) : null;
  const reports = summary ? selfPetitionReports(summary.i140) : [];

  // The opening answers in one short sentence (the page shape allows 25 words); the approval figures follow it.
  const lead = "Yes: with the EB-2 national interest waiver or EB-1A, you file the I-140 yourself, with no employer and no PERM.";
  const higherBar =
    niw?.approvedShare != null && withPerm?.approvedShare != null && quarter
      ? `The bar is higher: USCIS approved ${formatShare(niw.approvedShare)} of national interest waivers it decided in ${quarter}, against ${formatShare(withPerm.approvedShare)} of EB-2 petitions with a PERM. `
      : "";

  return (
    <div className="mx-auto w-full max-w-7xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <JsonLdScript schema={getFAQPageSchema(FAQS)} />

      <header>
        <PagePicture name="certificate" />{" "}
        <h1 className={PAGE_TITLE}>Green card without an employer</h1>{" "}
        <p className="mt-4 max-w-3xl text-lg leading-relaxed text-muted-foreground" data-answer="">
          {keepWhole(lead)}
        </p>{" "}
        <NextTool href="/tools/which-green-card">Which of these fits me?</NextTool>
      </header>

      {paths.length ? (
        <section aria-labelledby="approved-h" className="mt-10" id="approved">
          <h2 id="approved-h" className={SECTION_TITLE}>
            How often USCIS approves each
          </h2>{" "}
          {higherBar ? (
            <MoreText gist="The bar is higher without an employer." className="mt-2">
              <p className="text-base leading-relaxed text-soft">{keepWhole(higherBar.trim())}</p>
            </MoreText>
          ) : null}{" "}
          <ul className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3 [&>*]:min-w-0">
            {paths.map((p) => (
              <DecisionBar key={p.code} path={p} />
            ))}
          </ul>{" "}
          <FinePrint summary="What the bars count" className="mt-4 max-w-3xl">
            <p>
              {keepWhole(
                `Each bar is the I-140s USCIS decided in ${quarter ?? "its newest quarter"}, approved against denied, from its own I-140 file. The national interest waiver also has the most petitions waiting of any category.`,
              )}
            </p>{" "}
          </FinePrint>
        </section>
      ) : null}{" "}

      <StageClosingBox stage="i140" source="self-petition" className="mt-8 max-w-5xl" />{" "}

      <PhonePart title="The two paths side by side" line={"Premium processing: 45 business days for an NIW, 15 for EB-1A."} className="mt-12 sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section aria-labelledby="paths-h" className="mt-12" id="paths">
            <h2 id="paths-h" className={SECTION_TITLE}>
              The two paths side by side
            </h2>{" "}
            <div className="object mt-5">
            <div className="hidden md:grid md:grid-cols-[12rem_1fr_1fr]" aria-hidden="true">
              <div className="border-b-2 border-border p-4" />{" "}
              <p className="border-b-2 border-border p-4 font-heading text-lg font-bold" id="niw">
                <KeepWhole>{"EB-2 national interest waiver"}</KeepWhole>
              </p>{" "}
              <p className="border-b-2 border-border p-4 font-heading text-lg font-bold" id="eb1a">
                <KeepWhole>{"EB-1A extraordinary ability"}</KeepWhole>
              </p>
            </div>{" "}
            <dl className="grid grid-cols-1 md:grid-cols-[12rem_1fr_1fr] [&>*]:min-w-0">
              {ROWS.map((r) => (
                <div key={r.label} className="contents">
                  <dt className="border-t-2 border-border bg-muted/40 px-4 pb-1 pt-4 font-bold md:border-t-0 md:border-b md:bg-transparent md:py-4">
                    {r.label}
                  </dt>{" "}
                  <dd className="px-4 py-2 md:border-b md:border-border md:py-4">
                    <span className="text-sm font-bold text-muted-foreground md:sr-only">{"National interest waiver: "}</span>
                    <KeepWhole>{r.niw}</KeepWhole>
                  </dd>{" "}
                  <dd className="px-4 pb-4 pt-2 md:border-b md:border-border md:py-4">
                    <span className="text-sm font-bold text-muted-foreground md:sr-only"><KeepWhole>{"EB-1A: "}</KeepWhole></span>
                    <KeepWhole>{r.eb1a}</KeepWhole>
                  </dd>
                </div>
              ))}
            </dl>
            </div>{" "}
            <p className="mt-3 text-base">
              <Link href="/niw-processing-time" className="link inline-flex min-h-11 items-center">
                <KeepWhole>{"How long an NIW takes at USCIS, with premium processing and people's reports"}</KeepWhole>
              </Link>
            </p>
          </section>
        </div>
      </PhonePart>{" "}

      <PhonePart title="Could one fit you?" line={"A few questions, starting from no employer."} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section aria-labelledby="fit-h" className="mt-12" id="fit">
            <h2 id="fit-h" className={SECTION_TITLE}>
              Could one fit you?
            </h2>{" "}
            <p className="mt-2 max-w-3xl text-base leading-relaxed text-soft">
              The same questions as the category chooser, started on no employer.
            </p>{" "}
            <VisaChooser className="mt-5" sponsor="self" bulletin={latestChooserBulletin(bulletins)} />
          </section>
        </div>
      </PhonePart>{" "}

      {reports.length ? (
        <div id="reported" className="scroll-mt-24">
          <ReportedI140 figures={reports} steps={[]} foldOnPhone />
        </div>
      ) : null}{" "}

      <section aria-labelledby="founder-h" className="mt-12 max-w-3xl max-sm:mt-3" id="founders">
        <PhoneFold row title={<h2 id="founder-h" className={SECTION_TITLE}>
          Your own company sponsoring you
        </h2>}>
        <p className="mt-3 text-base leading-relaxed">
          {keepWhole(
            "A founder can be sponsored through PERM by a company they own, but DOL treats it as a case where the worker may control the job. When the worker has an ownership interest, is related to the owners or officers, or is one of a few employees, the employer must show a real opening available to any US worker: its formation papers, its owners and their ties to the worker, its finances and the worker's investment, and who makes hiring decisions (20 CFR 656.17(l)). Expect an audit. For many founders, the national interest waiver or EB-1A is the simpler road.",
          )}
        </p>{" "}
        <p className="mt-3 text-base">
          <Link href="/guides/perm-vs-niw" className="link inline-flex min-h-11 items-center">
            PERM or the national interest waiver: how they compare
          </Link>
        </p>
      </PhoneFold>{" "}
      </section>{" "}

      <section aria-labelledby="o1-h" className="mt-12 max-w-3xl max-sm:mt-3" id="o1">
        <PhoneFold row title={<h2 id="o1-h" className={SECTION_TITLE}>
          <KeepWhole>{"O-1: the visa, not the green card"}</KeepWhole>
        </h2>}>
        <p className="mt-3 text-base leading-relaxed">
          {keepWhole(
            "O-1 is a temporary work visa for extraordinary ability, filed by a US employer or an agent, not by you. Its evidence overlaps with EB-1A's, so it's a common bridge, but the green card is the separate I-140 above.",
          )}
        </p>{" "}
        <p className="mt-3 text-base">
          <Link href="/o1-visa-processing-time" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"How long an O-1 petition takes at USCIS, and with premium processing"}</KeepWhole>
          </Link>
        </p>
      </PhoneFold>{" "}
      </section>{" "}

      <PhonePart title="After you file" line={"I-140 times, its queue, the bulletin and your receipt."} row className="sm:mt-0">
        <div className="max-sm:[&>section]:mt-4 max-sm:[&>section>h2]:sr-only">
          <section aria-labelledby="next-h" className="mt-12 border-2 border-border bg-tint p-6 shadow-hard sm:p-8">
            <h2 id="next-h" className={SECTION_TITLE}>
              After you file
            </h2>{" "}
            <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <li>
                <Link href="/uscis-processing-times/i-140" className="link inline-flex min-h-11 items-center">
                  <KeepWhole>{"How long USCIS takes with an I-140"}</KeepWhole>
                </Link>
              </li>{" "}
              <li>
                <Link href="/uscis-processing-times/i-140#queue" className="link inline-flex min-h-11 items-center">
                  <KeepWhole>{"The I-140 queue by category"}</KeepWhole>
                </Link>
              </li>{" "}
              <li>
                <Link href="/visa-bulletin" className="link inline-flex min-h-11 items-center">
                  <KeepWhole>{"Where the EB-1 and EB-2 lines stand"}</KeepWhole>
                </Link>
              </li>{" "}
              <li>
                <Link href="/uscis-case-status" className="link inline-flex min-h-11 items-center">
                  Check your receipt and get an email when it moves
                </Link>
              </li>
            </ul>{" "}
            <Link href="/tools/which-green-card" className={cn(buttonVariants({ variant: "outline", size: "lg", className: "mt-6" }), BUTTON_WRAPS)}>
              Every employment category, compared
              <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
          </section>
        </div>
      </PhonePart>{" "}

      <section className="mt-12" aria-labelledby="faq-h">
        <h2 id="faq-h" className={SECTION_TITLE}>
          Questions
        </h2>{" "}
        <FaqList items={FAQS} />{" "}
        <p className="mt-3 text-sm text-muted-foreground">
          Court decision:{" "}
          <a href="https://www.courtlistener.com/opinion/11433003/rp-v-director-texas-service-center/" target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"Pons-Puig v. Director, Texas Service Center, No. 25-11236"}</KeepWhole>
          </a>
        </p>
      </section>{" "}

      <DataProvenance datasets={["uscis-i140-counts", "community-visastats", "reported-cases"]} />
    </div>
  );
}
