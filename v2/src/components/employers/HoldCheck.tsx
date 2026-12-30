"use client";

import { Fragment, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { IntentLink } from "@/components/ui/intent-link";

import { EmployerPicker, type PickedEmployer } from "@/components/entities/EmployerPicker";
import { buttonVariants } from "@/components/ui/button";
import { ShareLine } from "@/components/updates/ShareLine";
import { keepWhole } from "@/components/ui/keep-whole";
import { useClearanceFor } from "@/hooks/useClearanceFor";
import { behindLine, HOLD_NO_REASON, HOLD_PERM_ONLY, holdAnswer, holdRecordLine, holdShareLine, type BehindMonths, type EmployerStageRow } from "@/lib/employerStages";
import { debarredAnswer, type DebarredLists } from "@/lib/debarred";
import { entityHref } from "@/lib/entityPayload";
import { easternDay } from "@/lib/time";
import { cn } from "@/lib/utils";

/**
 * "Is my company suspended?", answered for one employer on the under-review page's first screen.
 *
 * The name box is the site's employer picker. The answer comes from the census the page already holds (the same
 * rows its table gets, so the page carries them once) and the list of every other employer with a case on hold:
 * `holdAnswer` writes the line, so it dates a hold exactly as the rest of the page does.
 *
 * HOLDS ARE PERM ONLY. No other program's record has a status for a stopped employer (HOLD_PERM_ONLY says what was
 * tested), so the answer says it's PERM's alone.
 * What can stop an employer in every program is a debarment, so the lines under it answer from DOL's four lists, one
 * for each program that names a match, with each list's own day.
 *
 * A failed name search is the picker's own message ("couldn't be searched just now"), never an answer.
 */

// The answer as a picture, drawn only when asked for, so the page doesn't carry the drawing code.
const HoldPicture = dynamic(() => import("./HoldPicture").then((m) => m.HoldPicture), {
  ssr: false,
  loading: () => <p className="text-base">Drawing the picture&hellip;</p>,
});

const FOLLOW = buttonVariants({ size: "lg" });
const QUIET = buttonVariants({ variant: "outline", size: "lg" });

export function HoldCheck({
  employers,
  alsoHeld,
  asOf,
  logFrom,
  behind = null,
  debarred = null,
}: {
  employers: EmployerStageRow[];
  alsoHeld: EmployerStageRow[] | null;
  asOf: string;
  logFrom: string | null;
  /** The employers slower than their filing months, already on the page below. */
  behind?: BehindMonths | null;
  /** DOL's debarment rows not yet over, for the line about every program; null when they couldn't be read. */
  debarred?: DebarredLists | null;
}) {
  // The picker asks the employer search, which sits behind Cloudflare's browser check.
  useClearanceFor("/api/perm-entities/employer");
  const [picked, setPicked] = useState<PickedEmployer | null>(null);
  const answer = useMemo(() => (picked ? holdAnswer(picked, { employers, alsoHeld, logFrom, asOf }) : null), [picked, employers, alsoHeld, logFrom, asOf]);
  const line = answer && picked ? holdShareLine(answer, asOf, entityHref("employer", picked.slug)) : null;

  const barred = answer && picked ? debarredAnswer(picked, debarred, easternDay()) : null;
  const slower = answer && picked ? behindLine(picked.slug, behind) : null;

  return (
    <div className="mt-4">
      <div className="max-w-xl">
        <EmployerPicker label="Employer name" withLive recentField="employer" onChoose={setPicked} />
      </div>{" "}
      <div role="status" data-hold-answer="" className={answer ? cn("mt-5 border-l-4 pl-4", answer.kind === "held" ? "border-data-warn" : "border-border") : undefined}>
        {answer ? (
          <>
            <p className="font-heading text-xl font-bold leading-snug [overflow-wrap:anywhere] sm:text-2xl">
              {picked && answer.text.startsWith(picked.name) ? (
                <>
                  <span translate="no">{keepWhole(picked.name)}</span>
                  {keepWhole(answer.text.slice(picked.name.length))}
                </>
              ) : (
                keepWhole(answer.text)
              )}
            </p>{" "}
            {answer.certified ? <p className="mt-2 text-base leading-relaxed">{keepWhole(answer.certified)}</p> : null}{" "}
            {slower ? (
              <p className="mt-2 text-base leading-relaxed" data-behind-line="">
                {keepWhole(slower)}
              </p>
            ) : null}{" "}
            <p className="mt-1.5 text-sm text-muted-foreground">
              {`${answer.kind === "clear" ? "" : `${holdRecordLine(asOf)} `}${answer.kind === "held" ? `${HOLD_NO_REASON} ` : ""}${HOLD_PERM_ONLY}`}
            </p>{" "}
            {barred ? (
              <div className="mt-4" data-debarred-line="">
                {barred.lines.map((text, i) => (
                  <Fragment key={text}>
                    <p className={cn("text-base leading-relaxed", i > 0 && "mt-1.5", barred.listed && text.includes(", barred ") && "font-bold")}>{keepWhole(text)}</p>{" "}
                  </Fragment>
                ))}
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {barred.source ? <>{keepWhole(barred.source)} </> : null}
                  <IntentLink href="/debarments" className="link">
                    See the lists
                  </IntentLink>
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </div>{" "}
      {answer && picked ? (
        <div className="mt-4 flex flex-wrap gap-3 [&>a]:max-w-full [&>a]:whitespace-normal [&>a]:text-center">
          <IntentLink href={`${entityHref("employer", picked.slug)}#follow`} className={FOLLOW}>
            {`Follow ${picked.name}`}
          </IntentLink>{" "}
          {answer.kind === "held" ? (
            <>
              <IntentLink href="/guides/employer-suspended-from-perm" className={QUIET}>
                What a hold means at each stage
              </IntentLink>{" "}
              <IntentLink href="/sponsor-finder" className={QUIET}>
                Find other sponsors
              </IntentLink>
            </>
          ) : null}
        </div>
      ) : null}{" "}
      {answer && picked && line ? (
        // The answer as one line for a group chat, its date and the employer's page typed out, like the receipt blocks',
        // and the same as a picture. Quiet buttons: following the employer stays the one lime action here.
        <ShareLine
          className="mt-5"
          quiet
          line={line}
          day={asOf}
          event="hold_line_shared"
          picture={<HoldPicture name={picked.name} slug={picked.slug} answer={answer} asOf={asOf} line={line} />}
        />
      ) : null}
    </div>
  );
}
