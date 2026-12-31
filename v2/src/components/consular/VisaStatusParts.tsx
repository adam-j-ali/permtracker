"use client";

import { IntentLink } from "@/components/ui/intent-link";
import {
  ArrowRightIcon,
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
import { choiceVariants } from "@/components/ui/choice";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { formatInt } from "@convex/lib/format";
import { daysBetween } from "@convex/lib/time";
import { unseenFor } from "@convex/lib/visaLooks";
import { visaStatus, visaStatusesFor, visaStatusWords, type VisaKind, type VisaStatusKey } from "@convex/lib/visaStatus";

/**
 * The drawn parts of a visa status, shared by the public page that says what one means and a saved case's own card: its
 * icon, the tiles to pick one from, its coloured heading and what to do next.
 */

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

/** The pages a status goes on to. */
const MORE: Partial<Record<VisaStatusKey, { href: string; label: string }[]>> = {
  "at-nvc": [
    { href: "/nvc-processing-times", label: "The day NVC has reached this week" },
    { href: "/guides/nvc-and-ds-260-after-an-approved-i140", label: "What NVC asks for, in order" },
  ],
  ready: [{ href: "/consular-posts#interview", label: "When your interview should be scheduled" }],
  received: [{ href: "/visa-wait-times", label: "Interview waits at each consulate" }],
  "administrative-processing": [{ href: "/221g-administrative-processing", label: "How long administrative processing takes" }],
  refused: [{ href: "/221g-administrative-processing", label: "How long a 221(g) takes" }],
};

export function VisaStatusIcon({ status, className }: { status: VisaStatusKey; className?: string }) {
  const Glyph = ICON[status];
  return <Glyph weight="fill" aria-hidden="true" className={className} />;
}

/** The status with its icon on its tone's ground, and the tone's word: wait, your turn, done or closed. */
export function VisaStatusHeading({ status, className }: { status: VisaStatusKey; className?: string }) {
  const s = visaStatus(status);
  if (!s) return null;
  return (
    <div className={cn("flex items-center gap-4 border-b-2 border-foreground px-4 py-3 sm:px-5", VISA_TONE_GROUND[s.tone], className)}>
      <VisaStatusIcon status={status} className="size-10 shrink-0" />{" "}
      <div className="min-w-0">
        <p className="font-heading text-xl font-bold leading-tight sm:text-2xl">{s.label}</p>{" "}
        <p className="text-base font-semibold">{VISA_TONE_WORD[s.tone]}</p>
      </div>
    </div>
  );
}

/**
 * A case's visa status in a list of cases: the page it's from, the status, and how long the last looks have shown it, or
 * how long nobody has looked once that's a week or more.
 */
export function VisaStatusChip({ status, changedOn, checkedOn, today, className }: { status: VisaStatusKey; changedOn: string; checkedOn: string; today: string; className?: string }) {
  const s = visaStatus(status);
  if (!s) return null;
  const unseen = unseenFor({ status, checkedOn }, today);
  const days = unseen ?? Math.max(0, daysBetween(changedOn, today));
  const count = `${formatInt(days)} ${days === 1 ? "day" : "days"}`;
  return (
    <span className={cn("inline-flex max-w-full flex-wrap items-center gap-x-1.5 border border-border px-2 py-0.5 text-xs font-medium", VISA_TONE_GROUND[s.tone], className)}>
      <VisaStatusIcon status={status} className="size-3.5 shrink-0" /> <span>CEAC:</span> <span className="min-w-0 font-semibold">{s.label}</span>
      {days ? (
        <>
          {" "}
          <span className="whitespace-nowrap">{unseen ? `last look ${count} ago` : count}</span>
        </>
      ) : null}
    </span>
  );
}

/** What it means, what to do next, and the pages that go on from there. */
export function VisaStatusMeaning({ status, kind }: { status: VisaStatusKey; kind: VisaKind }) {
  const words = visaStatusWords(status, kind);
  if (!words) return null;
  return (
    <>
      <p className="text-lg">{keepWhole(words.meaning)}</p>{" "}
      <p className="flex gap-3">
        <ListChecksIcon weight="bold" aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-primary-text" /> <span>{keepWhole(words.next)}</span>
      </p>{" "}
      {(MORE[status] ?? []).map((more) => (
        <p key={more.href} className="!mt-1">
          <IntentLink href={more.href} className="link inline-flex min-h-11 items-center gap-2 font-semibold">
            {keepWhole(more.label)} <ArrowRightIcon weight="bold" aria-hidden="true" className="size-4 shrink-0" />
          </IntentLink>
        </p>
      ))}
    </>
  );
}

/** Every status State shows for this kind of visa, one tile each: two across once its container (`@container`) is 20rem wide, the picture over the words until there's room beside them. */
export function VisaStatusTiles({ kind, value, onPick, className }: { kind: VisaKind; value: VisaStatusKey | null; onPick: (k: VisaStatusKey) => void; className?: string }) {
  return (
    <div role="group" aria-label="The status State's page shows" className={cn("grid grid-cols-1 gap-2.5 @xs:grid-cols-2 [&>*]:min-w-0", className)}>
      {visaStatusesFor(kind).map((s) => {
        const key = s.key as VisaStatusKey;
        const on = key === value;
        return (
          <button
            key={key}
            type="button"
            aria-pressed={on}
            onClick={() => onPick(key)}
            className={cn(choiceVariants({ on }), "h-auto min-h-12 items-stretch @xs:min-h-16 justify-start gap-0 whitespace-normal p-0 text-left @xs:@max-sm:flex-col")}
          >
            <span className={cn("flex w-10 shrink-0 items-center justify-center border-r-2 border-foreground text-foreground @xs:@max-sm:h-9 @xs:@max-sm:w-full @xs:@max-sm:border-b-2 @xs:@max-sm:border-r-0 sm:w-12 lg:w-10 xl:w-12", VISA_TONE_GROUND[s.tone])}>
              <VisaStatusIcon status={key} className="size-6" />
            </span>{" "}
            <span className="flex min-w-0 grow items-center px-2 py-2 text-base font-semibold leading-snug">{s.label}</span>
          </button>
        );
      })}
    </div>
  );
}
