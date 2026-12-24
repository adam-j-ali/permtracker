import { Fragment } from "react";
import {
  ArrowDownIcon,
  ArrowRightIcon,
  CalendarCheckIcon,
  FolderOpenIcon,
  HandPalmIcon,
  IdentificationCardIcon,
  TrayIcon,
} from "@phosphor-icons/react/ssr";
import type { Icon } from "@phosphor-icons/react";

import { VISA_TONE_GROUND } from "@/components/consular/visaStatusLook";
import { keepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { visaStatus, type VisaKind, type VisaStatusKey } from "@convex/lib/visaStatus";

interface Stop {
  key: VisaStatusKey;
  icon: Icon;
  line: string;
  /** Not every case stops here, so its tile is dashed. */
  some?: boolean;
}

const PATHS: Record<VisaKind, { title: string; stops: Stop[] }> = {
  iv: {
    title: "A green card or K visa",
    stops: [
      { key: "at-nvc", icon: TrayIcon, line: "Fees, the form and your documents" },
      { key: "ready", icon: CalendarCheckIcon, line: "At the embassy, for the interview" },
      { key: "refused", icon: HandPalmIcon, line: "Held for a document or a check", some: true },
      { key: "issued", icon: IdentificationCardIcon, line: "The visa is printed" },
    ],
  },
  niv: {
    title: "A work, student or visitor visa",
    stops: [
      { key: "received", icon: FolderOpenIcon, line: "Open and ready for your interview" },
      { key: "refused", icon: HandPalmIcon, line: "Held for a document or a check", some: true },
      { key: "issued", icon: IdentificationCardIcon, line: "The visa is made" },
    ],
  },
};

/** The statuses most cases pass through, in order, for each kind of visa: a row on a computer, a column on a phone. */
export function VisaStatusPath() {
  return (
    <div className="space-y-8">
      {(Object.keys(PATHS) as VisaKind[]).map((kind) => (
        <div key={kind}>
          <h3 className="font-heading text-lg font-bold">{keepWhole(PATHS[kind].title)}</h3>{" "}
          <ol className="mt-3 flex flex-col items-stretch gap-1.5 md:flex-row md:items-center md:gap-3">
            {PATHS[kind].stops.map((s, i) => {
              const status = visaStatus(s.key)!;
              return (
                <Fragment key={s.key}>
                  {i > 0 ? (
                    <li aria-hidden="true" className="flex justify-center text-foreground md:shrink-0">
                      <ArrowDownIcon weight="bold" className="size-5 md:hidden" />
                      <ArrowRightIcon weight="bold" className="hidden size-6 md:block" />
                    </li>
                  ) : null}
                  <li className={cn("flex min-w-0 items-stretch border-2 border-foreground bg-card md:min-h-24 md:max-w-72 md:flex-1", s.some && "border-dashed")}>
                    <span className={cn("flex w-14 shrink-0 items-center justify-center border-r-2 border-foreground", VISA_TONE_GROUND[status.tone], s.some && "border-dashed")}>
                      <s.icon weight="fill" aria-hidden="true" className="size-7" />
                    </span>{" "}
                    <span className="min-w-0 self-center px-3 py-2.5">
                      <span className="block text-base font-bold leading-snug">{status.label}{" "}</span>{" "}
                      <span className="block text-sm leading-snug text-soft">{s.some ? `Some cases. ${s.line}` : s.line}</span>
                    </span>
                  </li>
                </Fragment>
              );
            })}
          </ol>
        </div>
      ))}
    </div>
  );
}
