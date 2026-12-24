"use client";

import { useRef } from "react";
import Link from "next/link";
import {
  ArrowRightIcon,
  ArrowSquareOutIcon,
  ArrowsLeftRightIcon,
  ArrowUUpLeftIcon,
  CalendarCheckIcon,
  FileArrowUpIcon,
  FolderOpenIcon,
  HandPalmIcon,
  HourglassMediumIcon,
  IdentificationCardIcon,
  ListChecksIcon,
  TrayIcon,
  TruckIcon,
  WarningIcon,
  XCircleIcon,
  type Icon,
} from "@phosphor-icons/react";

import { VISA_TONE_GROUND, VISA_TONE_WORD } from "@/components/consular/visaStatusLook";
import { buttonVariants } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { ChoiceRow } from "@/components/ui/choice-row";
import { keepWhole } from "@/components/ui/keep-whole";
import { patchAddress, SearchParamsBoundary, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { STATE_STATUS_URL } from "@/lib/uscis/receipt";
import { cn } from "@/lib/utils";
import { visaStatus, visaStatusesFor, visaStatusWords, type VisaKind, type VisaStatusKey } from "@convex/lib/visaStatus";

const ICON: Record<VisaStatusKey, Icon> = {
  "receipt-pending": FileArrowUpIcon,
  "at-nvc": TrayIcon,
  "in-transit": TruckIcon,
  ready: CalendarCheckIcon,
  received: FolderOpenIcon,
  "administrative-processing": HourglassMediumIcon,
  refused: HandPalmIcon,
  issued: IdentificationCardIcon,
  "returned-to-nvc": ArrowUUpLeftIcon,
  transfer: ArrowsLeftRightIcon,
  expiring: WarningIcon,
  expired: XCircleIcon,
};

const KINDS = [
  { value: "iv", label: "Green card or K visa" },
  { value: "niv", label: "Work, student or visitor visa" },
] as const satisfies readonly { value: VisaKind; label: string }[];

/** Where a status has a page of its own to go on to. */
const MORE: Partial<Record<VisaStatusKey, { href: string; label: string }>> = {
  "at-nvc": { href: "/guides/nvc-and-ds-260-after-an-approved-i140", label: "What NVC asks for, in order" },
  ready: { href: "/consular-posts#interview", label: "When your interview should be scheduled" },
  received: { href: "/visa-wait-times", label: "Interview waits at each consulate" },
  "administrative-processing": { href: "/221g-administrative-processing", label: "How long administrative processing takes" },
  refused: { href: "/221g-administrative-processing", label: "How long a 221(g) takes" },
};

function StatusIcon({ k, className }: { k: VisaStatusKey; className?: string }) {
  const Glyph = ICON[k];
  return <Glyph weight="fill" aria-hidden="true" className={className} />;
}

function Picker() {
  const params = useUrlSearchParams();
  const kind: VisaKind = params.get("visa") === "niv" ? "niv" : "iv";
  const asked = params.get("status");
  const words = visaStatusWords(asked, kind);
  const picked = words ? visaStatus(asked) : null;
  const key = picked?.key as VisaStatusKey | undefined;
  const more = key ? MORE[key] : undefined;
  const answer = useRef<HTMLDivElement>(null);
  const pick = (k: VisaStatusKey) => {
    patchAddress({ status: k });
    if ((answer.current?.getBoundingClientRect().top ?? 0) < 0) answer.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div data-answer="">
      <ChoiceRow
        label="Which visa?"
        options={KINDS}
        value={kind}
        onChange={(v) => patchAddress({ visa: v === "niv" ? "niv" : null, status: visaStatusWords(asked, v) ? asked : null })}
      />{" "}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1.3fr_1fr] xl:grid-cols-[1.15fr_1fr] lg:items-start [&>*]:min-w-0">
        {/* On a phone the answer sits above the tiles, so a tap never leaves it below the screen. */}
        <div ref={answer} role="status" className={cn("scroll-mt-20 lg:order-last", !picked && "max-lg:hidden")}>
          {picked && key && words ? (
            <div className="object bg-card">
              <div className={cn("flex items-center gap-4 border-b-2 border-foreground px-4 py-3 sm:px-5", VISA_TONE_GROUND[picked.tone])}>
                <StatusIcon k={key} className="size-10 shrink-0" />{" "}
                <div className="min-w-0">
                  <p className="font-heading text-xl font-bold leading-tight sm:text-2xl">{picked.label}</p>{" "}
                  <p className="text-base font-semibold">{VISA_TONE_WORD[picked.tone]}</p>
                </div>
              </div>{" "}
              <div className="space-y-4 px-4 py-4 text-base leading-relaxed sm:px-5 sm:py-5">
                <p className="text-lg">{keepWhole(words.meaning)}</p>{" "}
                <p className="flex gap-3">
                  <ListChecksIcon weight="bold" aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary-text" />{" "}
                  <span>{keepWhole(words.next)}</span>
                </p>{" "}
                {more ? (
                  <Link href={more.href} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
                    {keepWhole(more.label)} <ArrowRightIcon weight="bold" aria-hidden="true" className="size-4 shrink-0" />
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="flex min-h-56 flex-col items-start justify-center gap-4 border-2 border-dashed border-foreground/40 p-6">
              <p className="text-lg">Pick the status you see, and its meaning shows here.</p>{" "}
              <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "outline" })}>
                Check it on State&apos;s page <ArrowSquareOutIcon weight="bold" aria-hidden="true" className="size-4" />
              </a>
            </div>
          )}
        </div>{" "}
        <div role="group" aria-label="The status State's page shows" className="grid grid-cols-1 gap-2.5 min-[360px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3 [&>*]:min-w-0">
          {visaStatusesFor(kind).map((s) => {
            const on = s.key === key;
            return (
              <button
                key={s.key}
                type="button"
                aria-pressed={on}
                onClick={() => pick(s.key as VisaStatusKey)}
                className={cn(choiceVariants({ on }), "h-auto min-h-16 items-stretch justify-start gap-0 whitespace-normal p-0 text-left")}
              >
                <span className={cn("flex w-10 shrink-0 items-center justify-center border-r-2 sm:w-12 border-foreground text-foreground lg:w-10 xl:w-12", VISA_TONE_GROUND[s.tone])}>
                  <StatusIcon k={s.key as VisaStatusKey} className="size-6" />
                </span>{" "}
                <span className="flex min-w-0 grow items-center px-2 py-2 text-base font-semibold leading-snug min-[360px]:max-[389px]:text-sm">{s.label}</span>
              </button>
            );
          })}
        </div>
      </div>{" "}
      <a href={STATE_STATUS_URL} target="_blank" rel="noopener noreferrer" className="link mt-4 inline-flex min-h-11 items-center gap-2 text-base lg:hidden">
        Check yours on State&apos;s page <ArrowSquareOutIcon weight="bold" aria-hidden="true" className="size-4 shrink-0" />
      </a>
    </div>
  );
}

/**
 * Pick the status State's visa page shows, and read what it means and what to do. The pick lives in the address
 * (?visa=niv&status=refused), so an answer can be sent to someone. Nothing about the person is asked for.
 */
export function VisaStatusPicker() {
  return (
    <SearchParamsBoundary>
      <Picker />
    </SearchParamsBoundary>
  );
}
