import { CheckIcon } from "@phosphor-icons/react/ssr";

import { BoldPicture } from "@/components/ui/bold-picture";
import { keepWhole } from "@/components/ui/keep-whole";
import type { BoldPictureName } from "@/lib/boldPictures";
import type { ReceiptLine, ReceiptStage, StageKey } from "@/lib/receiptStages";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { cn } from "@/lib/utils";
import { formatDays } from "@/lib/format";
import { longDate, monthDay } from "@convex/lib/months";

const PICTURE: Record<StageKey, BoldPictureName> = { received: "email", biometrics: "fingerprint", interview: "interview", decision: "card" };

const COLUMNS: Record<number, string> = { 2: "grid-cols-2 max-w-md", 3: "grid-cols-3 max-w-2xl", 4: "grid-cols-2 min-[480px]:grid-cols-4" };

/** What a stop says under its name. */
const said = (s: ReceiptStage) =>
  s.state === "ahead" ? "Not yet" : s.state === "unseen" ? "Not seen" : s.on ? (monthDay(s.on) ?? "Done") : s.state === "now" ? "Now" : "Done";

/**
 * Where a receipt stands: what it's at now, in the status's own colour, then its form's stops as pictures. A stop it
 * has passed is in colour with a tick, the one it's at is outlined in lime, and the rest wait in grey. The full
 * history, by date, is under it (ReceiptRoad).
 */
export function ReceiptStages({ line, className = "" }: { line: ReceiptLine; className?: string }) {
  const tint = SAMPLE_GROUP_TINT[line.grp] ?? "flat";
  const unseen = line.stages.some((s) => s.state === "unseen");
  const facts = [line.on ? longDate(line.on) : null, line.afterDays ? `${formatDays(line.afterDays)} after USCIS received it` : null].filter(Boolean);
  return (
    <div className={className}>
      <div className={cn("border-2 border-foreground px-4 py-3", CASE_STATUS_FILL[tint])}>
        <p className="font-heading text-2xl font-bold leading-tight sm:text-3xl">{keepWhole(line.now)}</p>{" "}
        {facts.length ? <p className="mt-1 text-base">{facts.join(", ")}</p> : null}
      </div>{" "}
      <ol className={cn("mt-5 grid gap-x-3 gap-y-4 [&>*]:min-w-0 sm:gap-x-5", COLUMNS[line.stages.length] ?? COLUMNS[4])}>
        {line.stages.map((s) => {
          const reached = s.state === "seen" || s.state === "now";
          return (
            <li key={s.key} aria-current={s.state === "now" ? "step" : undefined}>
              <span className="relative block">
                <BoldPicture
                  name={PICTURE[s.key]}
                  className={cn(
                    "border-2 p-1",
                    s.state === "now" ? "border-foreground outline outline-4 outline-primary" : reached ? "border-foreground" : "border-dashed border-input",
                    !reached && "opacity-60 grayscale",
                  )}
                />
                {reached ? (
                  <span aria-hidden="true" className="absolute -right-2 -top-2 flex size-6 items-center justify-center border-2 border-foreground bg-data-good text-white">
                    <CheckIcon weight="bold" className="size-3.5" />
                  </span>
                ) : null}
              </span>{" "}
              <span className={cn("mt-2 block text-sm leading-tight sm:text-base", reached ? "font-bold" : "text-muted-foreground")}>{`${s.label} `}</span>{" "}
              <span className="block text-sm text-muted-foreground">{`${said(s)} `}</span>
            </li>
          );
        })}
      </ol>{" "}
      {unseen ? <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted-foreground">Not seen: some cases skip a step, and some passed it before we first looked.</p> : null}
    </div>
  );
}
