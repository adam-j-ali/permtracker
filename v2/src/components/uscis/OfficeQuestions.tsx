import { Fragment, type ReactNode } from "react";
import { BellRingingIcon, ChatCircleDotsIcon, ClockCountdownIcon, IdentificationCardIcon, MapPinIcon, SealCheckIcon, UsersIcon } from "@phosphor-icons/react/ssr";

import { Gauge } from "@/components/data/Gauge";
import { RingFigure } from "@/components/data/RingChart";
import { WaitBars } from "@/components/data/WaitBars";
import { StillWaiting } from "@/components/community/StillWaiting";
import { StepTrack } from "@/components/uscis/OfficeRoad";
import { IntentLink } from "@/components/ui/intent-link";
import { KeepWhole } from "@/components/ui/keep-whole";
import { DAYS_PER_MONTH } from "@convex/lib/time";
import { formatInt } from "@/lib/format";
import { rangeWords, waitWords } from "@/lib/officeWait";
import { CARD_TITLE, SECTION_TITLE } from "@/lib/pageTitle";
import type { InterviewShare, StepFigure } from "@/lib/reportedSummary";
import { waitSentences } from "@/lib/stepTimes";
import type { UpdateFigures } from "@/lib/updateFigures";
import type { WaitPapers } from "@/lib/uscisPosted";
import { monthsPhrase } from "@/lib/uscisQuarterlyShape";
import { cn } from "@/lib/utils";

/** One question: its short answer large, a picture of it, and where it's told in full. */
export function Card({ icon, q, figure, children, tint, href, more }: { icon: ReactNode; q: string; figure?: string; children: ReactNode; tint: string; href?: string; more?: string }) {
  return (
    <li className={cn("@container flex flex-col p-5 sm:p-6", tint)}>
      <h3 className={cn(CARD_TITLE, "flex items-start gap-2.5")}>
        <span aria-hidden="true" className="mt-0.5 shrink-0 [&>svg]:size-6">
          {icon}
        </span>{" "}
        <span>
          <KeepWhole>{q}</KeepWhole>
        </span>
      </h3>{" "}
      {figure ? <p className="mt-3 font-heading text-4xl font-bold leading-none">{figure}</p> : null}{" "}
      <div className="mt-3 flex-1 text-base leading-relaxed [&>*+*]:mt-3">{children}</div>{" "}
      {href && more ? (
        <IntentLink href={href} className="link mt-3 inline-flex min-h-11 items-center self-start font-bold text-foreground">
          <KeepWhole>{more}</KeepWhole>
        </IntentLink>
      ) : null}
    </li>
  );
}

/** How many had an interview, as people say it: everybody, nobody, or so many in 10. */
function interviewWords({ waived, answered }: InterviewShare): { figure: string; said: string } {
  const had = answered - waived;
  if (waived === 0) return { figure: `All ${formatInt(answered)}`, said: `All ${formatInt(answered)} people approved here in the last year who say how it went had an interview.` };
  const said = `${formatInt(had)} of the ${formatInt(answered)} people approved here in the last year who say how it went had an interview.`;
  if (had === 0) return { figure: "None", said };
  return { figure: `${Math.min(9, Math.max(1, Math.round((had / answered) * 10)))} in 10`, said };
}

/**
 * What people waiting at an office ask most, each answered from what people here reported or what USCIS posts. A
 * question with no figure here isn't asked, but the last one, what to do about a long wait, always is.
 */
export function OfficeQuestions({ steps, interviews, updates, papers, at, interviewsId }: { steps: readonly StepFigure[]; interviews: InterviewShare | null | undefined; updates: UpdateFigures | null; papers: WaitPapers | null; /** "the Dallas field office". */ at: string; /** The part of the page with the interview count over other months. */ interviewsId: string }) {
  const step = (id: string) => {
    const s = steps.find((x) => x.id === id);
    return s && s.median !== null ? { ...s, median: s.median } : null;
  };
  const moved = step("office-gc");
  const after = step("interview-gc");
  const permit = step("i485-ead");
  const had = interviews && interviews.answered > 0 ? 1 - interviews.waived / interviews.answered : null;
  const cards: ReactNode[] = [];

  if (moved) {
    cards.push(
      <Card key="moved" tint="bg-soft-wait" icon={<MapPinIcon weight="duotone" />} q="My case was moved here. What's next?" figure={waitWords(moved.median)} href="/guides/i485-transferred-to-field-office" more="What a move to a field office means">
        {moved.p25 !== null && moved.p75 !== null ? (
          <div>
            <StepTrack from={moved.p25} half={moved.median} to={moved.p75} top={moved.p75 * 1.15} fill="bg-chart-yellow" className="bg-card" />{" "}
            <span aria-hidden="true" className="mt-1 flex justify-between font-mono text-sm text-soft">
              <span>Moved</span> <span>{waitWords(moved.p75 * 1.15)}</span>
            </span>
          </div>
        ) : null}{" "}
        <p>
          <KeepWhole>{`Half of the ${formatInt(moved.n)} people approved here had their green card within about ${waitWords(moved.median)} of the move.${moved.p25 !== null && moved.p75 !== null ? ` Typically it took ${rangeWords(moved.p25, moved.p75)}.` : ""}`}</KeepWhole>
        </p>{" "}
        <StillWaiting s={moved} span={waitWords} />
      </Card>,
    );
  }
  if (had !== null && interviews) {
    cards.push(
      <Card key="interview" tint="bg-soft-info" icon={<ChatCircleDotsIcon weight="duotone" />} q="Will I get an interview?" href={`#${interviewsId}`} more="Interviews over other months">
        <Gauge className="max-w-52" share={had} color="var(--chart-blue)" label={`${formatInt(interviews.answered - interviews.waived)} of ${formatInt(interviews.answered)} people had an interview`}>
          <RingFigure figure={interviewWords(interviews).figure} words="had one" />
        </Gauge>{" "}
        <p>
          <KeepWhole>
            {`${interviewWords(interviews).said} If USCIS wants one, it mails you a notice with the day and the place.`}
          </KeepWhole>
        </p>
      </Card>,
    );
  }
  if (after) {
    cards.push(
      <Card key="after" tint="bg-soft-good" icon={<SealCheckIcon weight="duotone" />} q="I had my interview. How long now?" figure={waitWords(after.median)} href="/guides/i485-interview-to-green-card" more="The wait after the interview">
        <WaitBars
          label={`From the interview to the green card at ${at}`}
          rows={[
            ...(after.p25 !== null ? [{ key: "quick", label: "1 in 4 people", days: after.p25, tone: "everyone" as const }] : []),
            { key: "half", label: "Half of people", days: after.median, tone: "subject" as const },
            ...(after.p75 !== null ? [{ key: "most", label: "3 in 4 people", days: after.p75, tone: "everyone" as const }] : []),
          ]}
        />{" "}
        <p>
          <KeepWhole>{`From ${formatInt(after.n)} people who had their interview here and were approved.${after.open ? ` ${waitSentences(after).waiting ?? ""}` : ""}`}</KeepWhole>
        </p>
      </Card>,
    );
  }
  if (updates && (updates.first || updates.untilApproval)) {
    cards.push(
      <Card key="silent" tint="bg-soft-purple" icon={<BellRingingIcon weight="duotone" />} q="I got a silent update. Is that good?" href="#account-updates" more="Silent updates here, day by day">
        <p>
          <KeepWhole>
            {"It's a new date on your case with no new message. It tells you something happened, but not what, and it doesn't mean a decision is near."}
          </KeepWhole>
        </p>{" "}
        {updates.untilApproval ? (
          <p className="flex items-center gap-3 border-t-2 border-foreground/20 pt-3">
            <span aria-hidden="true" className="flex shrink-0 gap-1">
              {Array.from({ length: Math.min(6, Math.max(1, Math.round(updates.untilApproval.median))) }, (_, i) => (
                <span key={i} className="size-5 rounded-full border-2 border-foreground bg-chart-purple" />
              ))}
              <span className="size-5 rounded-full border-2 border-foreground bg-chart-green" />
            </span>{" "}
            <span>
              <KeepWhole>{`People approved here typically saw ${formatInt(Math.round(updates.untilApproval.median))} before the approval.`}</KeepWhole>
            </span>
          </p>
        ) : null}
      </Card>,
    );
  }
  if (permit || papers?.ead || papers?.ap) {
    const rows = [
      ...(permit ? [{ key: "people", label: "Half of the people here had their work permit", days: permit.median, figure: waitWords(permit.median), tone: "subject" as const }] : []),
      ...(papers?.ead ? [{ key: "ead", label: "USCIS: 8 in 10 work permits", days: papers.ead.months * DAYS_PER_MONTH, figure: monthsPhrase(papers.ead.months), tone: "source" as const, tip: `Work permit (I-765)\nUSCIS finishes 8 in 10 within ${monthsPhrase(papers.ead.months)}` }] : []),
      ...(papers?.ap ? [{ key: "ap", label: "USCIS: 8 in 10 travel documents", days: papers.ap.months * DAYS_PER_MONTH, figure: monthsPhrase(papers.ap.months), tone: "source" as const, tip: `Travel document (I-131)\nUSCIS finishes 8 in 10 within ${monthsPhrase(papers.ap.months)}` }] : []),
    ];
    cards.push(
      <Card key="papers" tint="bg-soft-warn" icon={<IdentificationCardIcon weight="duotone" />} q="Can I work and travel while I wait?" href="/uscis-processing-times/i-765" more="Work permit times">
        <p>
          <KeepWhole>{"Yes, once your work permit (Form I-765) and travel document (Form I-131) come. You can ask for both when you file the I-485."}</KeepWhole>
        </p>{" "}
        <WaitBars label="How long the papers take" rows={rows} />
      </Card>,
    );
  }
  cards.push(
    <Card key="longer" tint="bg-tint" icon={<ClockCountdownIcon weight="duotone" />} q="I've waited longer than this. What can I do?" href="/tools/uscis-case-inquiry" more="Check if you can ask USCIS yet">
      <ol className="grid gap-x-6 gap-y-2.5 [counter-reset:step] @2xl:grid-cols-3">
        {[
          "Check your receipt: a letter or a request may be waiting on you.",
          "Past USCIS's posted time, you can ask it about your case.",
          "No answer that helps? Your member of Congress can ask for you.",
        ].map((words) => (
          <Fragment key={words}>
            {" "}
            <li className="flex gap-3 [counter-increment:step] before:flex before:size-7 before:shrink-0 before:items-center before:justify-center before:rounded-full before:border-2 before:border-foreground before:bg-card before:text-sm before:font-bold before:content-[counter(step)]">
              <span>{words}</span>
            </li>
          </Fragment>
        ))}
      </ol>
    </Card>,
  );
  return (
    <section id={`asked-${interviewsId}`} aria-labelledby={`questions-${interviewsId}`} className="mt-14 scroll-mt-24">
      <h2 id={`questions-${interviewsId}`} className={SECTION_TITLE}>
        What people here ask most
      </h2>{" "}
      <ul className="mt-5 grid grid-cols-1 gap-4 [&>*]:min-w-0 md:grid-cols-2 md:[&>li:last-child:nth-child(odd)]:col-span-2">
        {cards.map((card, i) => (
          <Fragment key={i}> {card}</Fragment>
        ))}
      </ul>{" "}
      <p className="mt-3 flex items-start gap-2 text-sm text-soft">
        <UsersIcon aria-hidden="true" weight="bold" className="mt-0.5 size-4 shrink-0" />{" "}
        <span>{`Unless a card names USCIS, its figures are what people reported about ${at}: a guide to what's usual, never a promise.`}</span>
      </p>
    </section>
  );
}
