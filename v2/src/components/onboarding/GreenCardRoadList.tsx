"use client";

import type { ReactNode } from "react";
import {
  CertificateIcon,
  FileTextIcon,
  IdentificationCardIcon,
  ListNumbersIcon,
  StampIcon,
} from "@phosphor-icons/react";

import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";

/** The road to an employment green card, stop by stop, in a reader's words. */
export const GREEN_CARD_ROAD = [
  { Icon: FileTextIcon, stop: "PERM", note: "DOL certifies the job" },
  { Icon: StampIcon, stop: "I-140", note: "USCIS approves the petition" },
  { Icon: ListNumbersIcon, stop: "Your place in line", note: "The visa bulletin reaches your date" },
  { Icon: CertificateIcon, stop: "I-485 or the consulate", note: "Your green card application" },
  { Icon: IdentificationCardIcon, stop: "Your green card", note: "In the mail" },
] as const;

/** The road drawn as joined stops: setup's first screen and the sign-up page's panel for someone waiting on theirs. */
export function GreenCardRoadList({ className }: { className?: string }): ReactNode {
  return (
    <ol aria-label="The road to your green card" className={cn("w-full", className)}>
      {GREEN_CARD_ROAD.map(({ Icon, stop, note }, i) => (
        <li key={stop} className="relative flex gap-3 pb-4 last:pb-0">
          {i < GREEN_CARD_ROAD.length - 1 ? (
            <span aria-hidden="true" className="absolute left-[19px] top-10 bottom-0 w-0.5 bg-border" />
          ) : null}{" "}
          <span className="relative flex size-10 shrink-0 items-center justify-center border-2 border-foreground bg-card">
            <Icon className="size-5" weight="bold" aria-hidden="true" />
          </span>{" "}
          <span className="min-w-0 pt-1">
            <span className="block font-semibold leading-snug">
              <KeepWhole>{stop}</KeepWhole>
            </span>{" "}
            <span className="block text-sm text-muted-foreground">{note}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}
