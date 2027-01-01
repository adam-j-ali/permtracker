"use client";

import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import { ArrowDownIcon, ArrowUpIcon, PencilSimpleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import { stepAt } from "@convex/lib/road/caseRoadView";
import { editOwnCaseHref } from "@/components/cases/CaseActions";
import { StepInquiryLines } from "@/components/cases/detail/StepInquiryLines";
import { CaseVisaStatus } from "@/components/consular/CaseVisaStatus";
import { NvcOwnMore } from "@/components/consular/NvcOwnMore";
import { ExpectedSign } from "@/components/data/ExpectedSign";
import { WindowBar } from "@/components/data/WindowBar";
import { buttonVariants } from "@/components/ui/button";
import { Fold } from "@/components/ui/fold";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Skeleton } from "@/components/ui/skeleton";
import { canAskNow } from "@/lib/caseInquiry";
import { stepAnswer } from "@/lib/greenCard/answer";
import { placeWords, type GreenCardHomeData } from "@/lib/greenCard/home";
import type { Moved } from "@/lib/greenCard/sinceLastLook";
import { useReaderDay } from "@/components/app/FirstReads";
import { cn } from "@/lib/utils";

/** The person's place in DOL's line, for the step they're at. */
export const dolPlace = (data: GreenCardHomeData) => (data.places ?? []).find((p) => p.key === "perm" || p.key === "pwd");

/**
 * The room an answer keeps while what it says is still loading, by what it's waiting for: the step's figures, or
 * State's dates for a case at the National Visa Center, whose answer is the taller one.
 */
const PENDING_ROOM = { step: "h-[22rem] sm:h-72", nvc: "h-[26rem] sm:h-80" } as const;
export type AnswerPending = keyof typeof PENDING_ROOM | null;

/**
 * The answer inside the case's own card on the home, under its steps (JourneyMap's lane): when the step they're at
 * should end, as the largest thing on the page, its bar against today, and the two figures that place them in line.
 * How it was counted, and when USCIS can be asked, wait in folds. Nothing when there's nothing to say.
 */
export function LaneAnswer({
  data,
  caseId,
  moved,
  pending = null,
}: {
  data: GreenCardHomeData;
  caseId: string | null;
  moved?: Moved;
  /** What the answer says is still loading: it keeps its place, or a rougher day shows first and then changes. */
  pending?: AnswerPending;
}): ReactNode {
  const readerDay = useReaderDay();
  const step = stepAt(data.road) ?? null;
  const a = stepAnswer(data, step);
  const place = dolPlace(data);
  const inquiries = data.inquiries ?? [];
  const askNow = inquiries.filter(canAskNow);
  const later = inquiries.filter((i) => !canAskNow(i));
  // The estimate's own sentence is the figure above, so the fold keeps what's under it: what was counted, and when.
  const how = place ? placeWords(place).filter((l) => l !== data.nowLine) : [];
  const placeless = place && !place.ahead && !a ? place.lines[0] : null;
  if (pending) {
    return (
      <div className="border-t-2 border-foreground px-4 py-5 sm:px-6 sm:py-6" aria-hidden="true">
        <Skeleton variant="block" className={PENDING_ROOM[pending]} />
      </div>
    );
  }
  if (!a && !place?.ahead && !placeless && inquiries.length === 0) return null;
  const figures = [
    place?.ahead ? { ...place.ahead, moved } : null,
    place?.behind ? { ...place.behind, moved: undefined } : null,
  ].filter((f): f is { figure: string; words: string; moved: Moved | undefined } => f !== null);
  return (
    <div className="@container border-t-2 border-foreground px-4 py-5 sm:px-6 sm:py-6" data-answer="">
      <div className={cn("grid grid-cols-1 gap-x-10 gap-y-5 [&>*]:min-w-0", figures.length > 0 && "@3xl:grid-cols-[minmax(0,1fr)_16rem]")}>
        {a ? (
          <div>
            {a.label ? (
              <p className="text-base font-semibold text-muted-foreground">
                <KeepWhole>{a.label}</KeepWhole>
              </p>
            ) : null}{" "}
            <p className={cn("font-heading font-bold", a.label ? "text-3xl leading-none sm:text-5xl" : "text-xl leading-snug sm:text-2xl")}>
              <KeepWhole>{a.figure}</KeepWhole>
            </p>{" "}
            <ExpectedSign w={data.nowWindow ?? null} stage={a.stage} today={data.nowWindow?.today ?? readerDay} className="mt-3" />{" "}
            {a.note ? (
              <p className="mt-2 max-w-3xl text-base">
                <KeepWhole>{a.note}</KeepWhole>
              </p>
            ) : null}{" "}
            {step?.id === "consular" && caseId ? <CaseVisaStatus caseId={caseId} className="mt-3" /> : null}{" "}
            {a.asks && caseId ? (
              <Link href={editOwnCaseHref(caseId)} className={buttonVariants({ variant: "outline", size: "sm", className: "mt-4 text-base" })}>
                <PencilSimpleIcon weight="bold" aria-hidden="true" /> Add the date
              </Link>
            ) : null}{" "}
            {data.nowWindow ? <WindowBar w={data.nowWindow} today={data.nowWindow.today} className="mt-4" /> : null}{" "}
            {data.nvc ? (
              <div className="mt-3">
                <NvcOwnMore own={data.nvc} />
              </div>
            ) : null}
          </div>
        ) : null}{" "}
        {figures.length > 0 ? (
          <dl className="grid grid-cols-2 content-start gap-2 @3xl:grid-cols-1">
            {figures.map((f) => (
              <div key={f.words} className="flex flex-col-reverse justify-end bg-tint p-3 sm:p-4">
                {f.moved ? (
                  <dd className={cn("mt-1 flex items-center gap-1 text-sm font-semibold", movedTone(f.moved))}>
                    <MovedWords moved={f.moved} />
                  </dd>
                ) : null}{" "}
                <dt className="mt-1.5 text-sm leading-snug text-muted-foreground">{f.words}</dt>{" "}
                <dd className="whitespace-nowrap font-heading text-2xl font-bold leading-none tabular-nums @md:text-3xl">{f.figure}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>{" "}
      {placeless ? (
        <p className="text-base text-muted-foreground">
          <KeepWhole>{placeless}</KeepWhole>
        </p>
      ) : null}{" "}
      <StepInquiryLines inquiries={askNow} className="mt-5" />{" "}
      {how.length > 0 || later.length > 0 ? (
        <div className="mt-3">
          {how.length > 0 ? (
            <Fold name="how" summary="How we worked this out">
              <div className="mt-1 max-w-3xl space-y-2 pb-2 text-base leading-relaxed text-muted-foreground">
                {how.map((l) => (
                  <p key={l}>
                    <KeepWhole>{l}</KeepWhole>
                  </p>
                ))}{" "}
                <p>
                  <IntentLink href={place!.href} className="link inline-flex min-h-11 items-center font-semibold">
                    {place!.href.startsWith("/cases/") ? "Your case's estimate, in full" : "How the estimate works"}
                  </IntentLink>
                </p>
              </div>
            </Fold>
          ) : null}{" "}
          {later.length > 0 ? (
            <Fold name="inquiry" summary="When you can ask USCIS about the case">
              <StepInquiryLines inquiries={later} className="mt-2 pb-2" />
            </Fold>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** A figure's move coloured by whether it's good for the person; grey when it's neither. */
export const movedTone = (m: Moved) => (m.good === true ? "text-data-good-ink" : m.good === false ? "text-data-bad-ink" : "text-muted-foreground");

export function MovedWords({ moved }: { moved: Moved }) {
  return (
    <>
      {moved.up === true ? <ArrowUpIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
      {moved.up === false ? <ArrowDownIcon aria-hidden="true" weight="bold" className="size-3.5 shrink-0" /> : null}
      {moved.words}
    </>
  );
}
