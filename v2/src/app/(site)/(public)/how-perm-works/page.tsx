import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { IntentLink } from "@/components/ui/intent-link";

import { NextTool } from "@/components/tools/NextTool";
import { BulletinRowsNow } from "@/components/content/BulletinRowsNow";
import { JourneyNow } from "@/components/content/JourneyNow";
import { FinePrint } from "@/components/data/FinePrint";
import { PageSection } from "@/components/data/PageSection";
import { BulletinFigure } from "@/components/figures/bulletin-cutoff/BulletinFigure";
import { QueueFigure } from "@/components/figures/dol-queue/QueueFigure";
import { PwdQueueFigure } from "@/components/figures/pwd-queue/PwdQueueFigure";
import { RfiFigure } from "@/components/figures/rfi-path/RfiFigure";
import { ExplainerFilm } from "@/components/home/ExplainerFilm";
import { TwoTracks } from "@/components/how-perm/TwoTracks";
import { WhoDoesWhat } from "@/components/how-perm/WhoDoesWhat";
import { StageClosingBox } from "@/components/tools/StageNextStep";
import { BoldPicture } from "@/components/ui/bold-picture";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { PagePicture } from "@/components/ui/page-picture";
import { bulletinMonthLabel } from "@/lib/bulletinNext";
import { cutoffLabel } from "@convex/lib/perm/calculators/priorityDate";
import type { BoldPictureName } from "@/lib/boldPictures";
import { aboutMonths } from "@/lib/board";
import { FILM_WAITING } from "@/lib/constants/films";
import { getBulletinBoard } from "@/lib/db/bulletin";
import { getPlanReading } from "@/lib/db/planFigures";
import { doc, getFreshness, type Risk } from "@/lib/db/publicData";
import { longDate } from "@/lib/employerStages";
import { formatInt } from "@/lib/format";
import { openGraphBase } from "@/lib/openGraphBase";
import { PAGE_TITLE } from "@/lib/pageTitle";
import { withSocialCard } from "@/lib/socialCard";
import { softFail } from "@/lib/softRead";

const FilingWindowFigure = dynamic(() => import("@/components/figures/filing-window/FilingWindowFigure"));
const PwdValidityFigure = dynamic(() => import("@/components/figures/pwd-validity/PwdValidityFigure"));
const I140ClocksFigure = dynamic(() => import("@/components/figures/i140-clocks/I140ClocksFigure"));

/**
 * One walk through PERM in pictures, for a reader who knows nothing: the wage request to the card, a drawing and a
 * live figure a step. The rules and every date are the guide's (/guides/ultimate-perm-guide-2026), linked, never copied.
 */

export const revalidate = 86400;

const PATH = "/how-perm-works";
const GUIDE = "/guides/ultimate-perm-guide-2026";
const TITLE = "How PERM Works, in Pictures";
const DESCRIPTION =
  "PERM step by step in pictures: the wage request, recruitment, DOL's review, the I-140, the visa wait and the card, with how long each takes now.";

export const metadata: Metadata = withSocialCard(
  {
    title: TITLE,
    description: DESCRIPTION,
    alternates: { canonical: PATH },
    openGraph: { ...openGraphBase, title: `${TITLE} | PERM Tracker`, description: DESCRIPTION, url: PATH },
  },
  "how-perm-works",
);

function Pictures({ names }: { names: BoldPictureName[] }) {
  return (
    <div className="flex flex-wrap gap-4">
      {names.map((n) => (
        <BoldPicture key={n} name={n} framed className="w-40 sm:w-56" />
      ))}
    </div>
  );
}

/**
 * A step's words with its drawing: the drawing first on a phone, beside the words on a computer. Two columns, never a
 * float: a drawing's own class floats it, and a section shorter than its drawing let it run into the next one.
 */
const Beside = ({ drawing, children }: { drawing: React.ReactNode; children: React.ReactNode }) => (
  <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
    <div className="min-w-0 lg:col-start-2 lg:row-start-1">{drawing}</div>{" "}
    <div className="min-w-0 lg:col-start-1 lg:row-start-1">{children}</div>
  </div>
);
const Lines = ({ children }: { children: React.ReactNode }) => <div className="max-w-2xl space-y-2 text-base leading-relaxed">{children}</div>;
/** A step's live figure, with what it rests on under it. */
const Now = ({ children, from }: { children: React.ReactNode; from?: string }) => (
  <div className="mt-4 max-w-2xl border-2 border-border bg-tint p-4">
    <p className="text-base font-bold">{children}</p>{" "}
    {from ? <p className="mt-1 text-sm text-muted-foreground">{keepWhole(from)}</p> : null}
  </div>
);
const More = ({ href, children }: { href: string; children: React.ReactNode }) => (
  <p className="mt-3">
    <IntentLink href={href} className="link inline-flex min-h-11 items-center font-bold">
      {children}
    </IntentLink>
  </p>
);

export default async function HowPermWorksPage() {
  const [reading, stats, board, freshness] = await Promise.all([
    getPlanReading().catch(softFail("how-perm-works.getPlanReading", null)),
    doc<{ risk?: Risk }>("disclosure_stats").catch(softFail("how-perm-works.doc", null)),
    getBulletinBoard().catch(softFail("how-perm-works.getBulletinBoard", null)),
    getFreshness().catch(softFail("how-perm-works.getFreshness", {} as Awaited<ReturnType<typeof getFreshness>>)),
  ]);
  const spans = reading?.figures.spans;
  const length = (days: number | null | undefined) => (days == null ? null : aboutMonths(days));
  const pwd = length(spans?.pwd?.mid);
  const perm = length(spans?.perm?.mid);
  const i140 = length(spans?.i140.EB2?.mid);
  const i485 = length(spans?.i485?.mid);
  // What each length rests on: the planner's own line for where the step stands, with the day DOL decided on.
  const rests = (step: "pwd" | "perm" | "i140" | "i485") => {
    const line = reading?.standing[step]?.replace(/^Now: /, "");
    const day = step === "pwd" || step === "perm" ? reading?.asOf?.[step] : null;
    return line ? (day ? `${line}, on ${longDate(day)}.` : `${line}.`) : undefined;
  };
  const risk = stats?.risk?.baseline ?? null;
  const filesTo = freshness["perm-cases"]?.asOf ?? null;
  const decided = risk && filesTo ? longDate(filesTo) : null;
  // The files' first fiscal year starts in October of the year before.
  const firstYear = Math.min(...(stats?.risk?.byYear ?? []).map((y) => Number(/\d{4}/.exec(y.bucket)?.[0])).filter((y) => y > 2000));
  const since = Number.isFinite(firstYear) ? ` from October ${firstYear - 1}` : "";
  const india = board?.finalAction.find((c) => c.category === "EB2" && c.country === "india")?.latest ?? null;
  const bulletin = board && india ? `${bulletinMonthLabel(board.lastMonth)} bulletin: India's EB-2 final action date is ${cutoffLabel(india)}.` : null;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-12 sm:px-6 sm:pb-16">
      <div className="pt-10 sm:pt-12" />
      <header>
        <PagePicture name="signpost" />{" "}
        <h1 className={PAGE_TITLE}>
          <KeepWhole>{"How PERM works, in pictures"}</KeepWhole>
        </h1>{" "}
        <p className="mt-4 max-w-2xl text-lg leading-relaxed" data-answer="">
          <KeepWhole>{"An employer asks the Labor Department what the job must pay, advertises it, then files the PERM and I-140. When it's your turn, you file."}</KeepWhole>
        </p>{" "}
        <NextTool href="/perm-case-status">Check where my case is</NextTool>{" "}
        <p className="mt-3 text-base">
          <IntentLink href={GUIDE} className="link inline-flex min-h-11 items-center">
            <KeepWhole>{"The rules and every date, in the PERM guide"}</KeepWhole>
          </IntentLink>
        </p>
      </header>

      <PageSection id="what" title={<KeepWhole>{"1. What PERM is, and why"}</KeepWhole>}>
        <Pictures names={["employer", "scales"]} />{" "}
        <Lines>
          <p className="mt-4">
            <KeepWhole>{"Before an employer can sponsor you for a green card, it usually has to show the Department of Labor (DOL) that it looked for a US worker and couldn't find one. That's PERM. The employer does the filing."}</KeepWhole>
          </p>
        </Lines>{" "}
        {risk && decided ? <Now>{`DOL decided ${formatInt(risk.decided)} PERM cases${since} to ${decided}.`}</Now> : null}{" "}
        <FinePrint summary="The law" className="mt-3">
          <p>
            <a href="https://www.law.cornell.edu/uscode/text/8/1182#a_5_A" className="link" target="_blank" rel="noopener">
              INA 212(a)(5)(A)
            </a>{" "}
            and{" "}
            <a href="https://www.ecfr.gov/current/title-20/chapter-V/part-656" className="link" target="_blank" rel="noopener">
              20 CFR Part 656
            </a>
            .
          </p>
        </FinePrint>
      </PageSection>{" "}

      <PageSection id="who" title="2. Who does what">
        <WhoDoesWhat />{" "}
        <Lines>
          <p className="mt-4">
            <KeepWhole>{"The employer runs the first four steps. You file the last one."}</KeepWhole>
          </p>
        </Lines>
      </PageSection>{" "}

      <PageSection id="wage" title="3. The wage request">
        <Beside drawing={<PwdQueueFigure />}>
          <Lines>
            <p>
              <KeepWhole>{"The employer asks DOL what the job has to pay. DOL answers with the prevailing wage, and the job can't be offered for less."}</KeepWhole>
            </p>
          </Lines>{" "}
          {pwd ? <Now from={rests("pwd")}>{`The wage requests DOL is deciding now were filed ${pwd} ago.`}</Now> : null}{" "}
          <More href="/pwd-cases">Wage requests, day by day</More>
        </Beside>
      </PageSection>{" "}

      <PageSection id="recruitment" title="4. Recruitment and the filing window">
        <Beside drawing={<FilingWindowFigure />}>
          <Lines>
            <p>
              <KeepWhole>{"The employer advertises the job and records everyone who answers. The PERM goes in at least 30 days after the last required step ends, and no more than 180 days after the first one began."}</KeepWhole>
            </p>
          </Lines>{" "}
          <FinePrint summary="When the wage determination runs out first" className="mt-3">
            <div className="[&_.figure-side]:my-4 lg:[&_.figure-side]:float-none lg:[&_.figure-side]:ml-0">
              <PwdValidityFigure />
            </div>
          </FinePrint>{" "}
          <More href="/perm-recruitment">What employers do to recruit</More>
        </Beside>
      </PageSection>{" "}

      <PageSection id="review" title={<KeepWhole>{"5. DOL reviews the PERM"}</KeepWhole>}>
        <Beside drawing={<QueueFigure />}>
          <Lines>
            <p>
              <KeepWhole>{"DOL works through cases in the order they were filed. The day the PERM is filed becomes your priority date: your place in line for a green card."}</KeepWhole>
            </p>
          </Lines>{" "}
          {perm ? <Now from={rests("perm")}><KeepWhole>{`The PERM cases DOL is deciding now were filed ${perm} ago.`}</KeepWhole></Now> : null}{" "}
          <More href="/perm-queue">Which month DOL is on</More>
        </Beside>
      </PageSection>{" "}

      <PageSection
        id="questions"
        title="6. If DOL asks for more"
        foldOnPhone
        foldLine={risk ? `DOL denied ${risk.denialRate}% of decided cases.` : "An RFI, an audit, a denial or an appeal."}
      >
        <Beside drawing={<RfiFigure />}>
          <Lines>
            <p>
              <KeepWhole>{"DOL can certify the case, ask for documents in an RFI or an audit, order supervised recruitment, or deny it. A denial can be reconsidered or appealed."}</KeepWhole>
            </p>
          </Lines>{" "}
          {risk && decided ? <Now>{`DOL denied ${risk.denialRate}% of decided cases (${formatInt(risk.denied)} of ${formatInt(risk.decided)})${since} to ${decided}.`}</Now> : null}{" "}
          <More href="/perm-denial-risk">Denial rates, by job and state</More>
        </Beside>
      </PageSection>{" "}

      <PageSection
        id="i140"
        title={<KeepWhole>{"7. The I-140"}</KeepWhole>}
        foldOnPhone
        foldLine={i140 ? `USCIS takes ${i140} on an EB-2 one now.` : "The employer asks USCIS to approve you."}
      >
        <Beside drawing={<I140ClocksFigure example="the example here" />}>
          <Lines>
            <p>
              <KeepWhole>{"With the PERM certified, the employer files an I-140 with USCIS. USCIS checks that the employer can pay the wage and that you met the job's requirements."}</KeepWhole>
            </p>
          </Lines>{" "}
          {i140 ? <Now from={rests("i140")}><KeepWhole>{`An EB-2 I-140 takes ${i140} now.`}</KeepWhole></Now> : null}{" "}
          <More href="/uscis-processing-times/i-140">
            <KeepWhole>{"I-140 processing times"}</KeepWhole>
          </More>
        </Beside>
      </PageSection>{" "}

      <PageSection
        id="visa"
        title="8. Waiting for a visa number"
        foldOnPhone
        foldLine={bulletin ?? "Each category has its own line, by country of birth."}
      >
        <Beside drawing={<BulletinFigure />}>
          <Lines>
            <p>
              <KeepWhole>{"An approved I-140 holds your place. Your turn comes when the visa bulletin's date passes your priority date."}</KeepWhole>
            </p>
          </Lines>{" "}
          <BulletinRowsNow categories={["EB2", "EB3"]} />{" "}
          <More href="/tools/i485-queue-position">Your place in line</More>
        </Beside>
      </PageSection>{" "}

      <PageSection
        id="card"
        title={<KeepWhole>{"9. The I-485 or the consulate, then the card"}</KeepWhole>}
        foldOnPhone
        foldLine={i485 ? `An I-485 takes ${i485} at USCIS now.` : "In the US, or abroad through consular processing."}
      >
        <TwoTracks />{" "}
        <Lines>
          <p className="mt-4">
            <KeepWhole>{"In the US, you file an I-485. Abroad, you go through a consulate. Either way ends with the green card."}</KeepWhole>
          </p>
        </Lines>{" "}
        {i485 ? (
          <Now from={rests("i485")}>
            <KeepWhole>{`An I-485 takes ${i485} now.`}</KeepWhole>
          </Now>
        ) : null}{" "}
        <More href="/after-perm">What happens after PERM</More>
      </PageSection>{" "}

      <PageSection id="road" title="10. The whole road" foldOnPhone foldLine="Every step on one line, with its time and fee today.">
        <JourneyNow />{" "}
        <More href="/methodology">How these figures are made</More>
      </PageSection>{" "}

      <PageSection id="film" title="Follow your own case">
        <Lines>
          <p>This short film shows what a free account does with your dates.</p>
        </Lines>{" "}
        <ExplainerFilm film={FILM_WAITING} className="mt-4 max-w-3xl" />
      </PageSection>{" "}

      <StageClosingBox stage="perm" source="how-perm-works" className="mt-10" />
    </div>
  );
}
