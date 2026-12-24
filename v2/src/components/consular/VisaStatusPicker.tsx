"use client";

import { useRef } from "react";
import { ArrowSquareOutIcon } from "@phosphor-icons/react";

import { VisaStatusHeading, VisaStatusMeaning, VisaStatusTiles } from "@/components/consular/VisaStatusParts";
import { buttonVariants } from "@/components/ui/button";
import { ChoiceRow } from "@/components/ui/choice-row";
import { patchAddress, SearchParamsBoundary, useUrlSearchParams } from "@/hooks/useUrlSearchParams";
import { STATE_STATUS_URL } from "@/lib/uscis/receipt";
import { cn } from "@/lib/utils";
import { visaStatus, visaStatusWords, type VisaKind, type VisaStatusKey } from "@convex/lib/visaStatus";

const KINDS = [
  { value: "iv", label: "Green card or K visa" },
  { value: "niv", label: "Work, student or visitor visa" },
] as const satisfies readonly { value: VisaKind; label: string }[];

function Picker() {
  const params = useUrlSearchParams();
  const kind: VisaKind = params.get("visa") === "niv" ? "niv" : "iv";
  const asked = params.get("status");
  const picked = visaStatusWords(asked, kind) ? (visaStatus(asked)?.key as VisaStatusKey) : null;
  const answer = useRef<HTMLDivElement>(null);
  const pick = (k: VisaStatusKey) => {
    patchAddress({ status: k });
    if ((answer.current?.getBoundingClientRect().top ?? 0) < 0) answer.current?.scrollIntoView({ block: "start" });
  };
  return (
    <div data-answer="" className="@container">
      <ChoiceRow
        label="Which visa?"
        options={KINDS}
        value={kind}
        onChange={(v) => patchAddress({ visa: v === "niv" ? "niv" : null, status: visaStatusWords(asked, v) ? asked : null })}
      />{" "}
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[1.3fr_1fr] xl:grid-cols-[1.15fr_1fr] lg:items-start [&>*]:min-w-0">
        {/* On a phone the answer sits above the tiles, so a tap never leaves it below the screen. */}
        <div ref={answer} role="status" className={cn("scroll-mt-20 lg:order-last", !picked && "max-lg:hidden")}>
          {picked ? (
            <div className="object bg-card">
              <VisaStatusHeading status={picked} />{" "}
              <div className="space-y-4 px-4 py-4 text-base leading-relaxed sm:px-5 sm:py-5">
                <VisaStatusMeaning status={picked} kind={kind} />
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
        <VisaStatusTiles kind={kind} value={picked} onPick={pick} className="sm:grid-cols-3 lg:grid-cols-2 2xl:grid-cols-3" />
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
