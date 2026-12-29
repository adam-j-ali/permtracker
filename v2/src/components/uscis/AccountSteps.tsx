"use client";

import { keepWhole } from "@/components/ui/keep-whole";
import { PagedList } from "@/components/ui/paged-list";
import { AccountCodeReading } from "@/components/uscis/AccountCodeReading";
import { NextCodeLine } from "@/components/uscis/NextCodeLine";
import { formatInt } from "@/lib/format";
import { CASE_STATUS_FILL } from "@/lib/statusTone";
import { cn } from "@/lib/utils";
import { NOT_LISTED, NO_CODE, SILENT_ONLY, SOURCE_WORDS, accountCode, codeKind, sourceLead as sourceOf } from "@/lib/uscis/accountCodes";
import type { AccountStep } from "@/lib/uscis/accountReader";
import { SAMPLE_GROUP_TINT } from "@/lib/uscisSample";
import { longDate } from "@convex/lib/months";

const CLOCK = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" });

/** A kind's tint by what it means for the person: an approval or a card is good news, the rest is information. */
const KIND_TINT: Record<string, string> = { Approval: "bg-soft-good", Card: "bg-soft-good", "Silent update": "bg-muted" };

const words = (s: AccountStep): string => {
  if (s.kind === "received") return "Received by USCIS";
  if (s.kind === "touch") return "Touched by USCIS with no new code: a silent update";
  return s.code ? (accountCode(s.code)?.short ?? NOT_LISTED) : NO_CODE;
};

const Chip = ({ children, className }: { children: React.ReactNode; className?: string }) => (
  <span className={cn("border-2 border-foreground px-1.5 text-sm font-bold", className)}>{children}</span>
);

const FOLD = "flex min-h-11 cursor-pointer items-center text-base font-semibold underline underline-offset-4";

/**
 * What one update's code means. The newest update carrying a code says it in the open; an older one folds it, so a
 * code that came three times is read once. Where the meaning is written down is always one tap away.
 */
function Meaning({ code, open }: { code: string; open: boolean }) {
  const info = accountCode(code);
  if (!info) return <p className="m-0 mt-1">It isn&apos;t in USCIS&apos;s lists or in the updates people have shared with us so far.</p>;
  if (!open) {
    return (
      <details>
        <summary className={FOLD}>What this code means</summary>
        <AccountCodeReading info={info} />
      </details>
    );
  }
  return (
    <>
      {info.meaning ? <p className="m-0 mt-1">{keepWhole(info.meaning)}</p> : null}{" "}
      {info.todo ? (
        <p className="m-0 mt-1">
          <span className="font-semibold">What to do:</span>{" "}
          {keepWhole(info.todo)}
        </p>
      ) : null}{" "}
      {info.caution ? <p className="m-0 mt-1 border-l-4 border-data-warn pl-3">{keepWhole(info.caution)}</p> : null}{" "}
      <details>
        <summary className={FOLD}>Where this comes from</summary>
        <p className="m-0">{keepWhole(info.seen ? `${sourceOf(info)} ${info.seen}` : sourceOf(info))}</p>
      </details>
    </>
  );
}

/**
 * One case's steps from its own account, newest first, a page at a time, on a line of dots in the status colours: each
 * update's day and time, its code, what kind of event it is, what it means and where that meaning comes from; the day
 * USCIS received it; and a silent touch, drawn hollow. Above them, what came next for other people after the newest code.
 */
export function AccountSteps({ steps, name, form }: { steps: readonly AccountStep[]; name: string; form: string | null }) {
  const newestFirst = [...steps].reverse();
  const newestCode = newestFirst.find((s) => s.code)?.code;
  const newestOfCode = new Set<AccountStep>();
  const seen = new Set<string>();
  for (const s of newestFirst) {
    if (s.code && !seen.has(s.code)) newestOfCode.add(s);
    if (s.code) seen.add(s.code);
  }
  return (
    <>
    {newestCode ? <NextCodeLine form={form} code={newestCode} className="mt-4" /> : null}{" "}
    <section className="mt-5" aria-label="Your steps, from your account">
      <h4 className="text-base font-bold">Your steps, from your account</h4>{" "}
      <PagedList
        items={newestFirst}
        noun="updates"
        label={`Pages of updates on ${name}`}
        as="ol"
        className="mt-3"
        render={(s, i) => {
          const info = s.code ? accountCode(s.code) : undefined;
          const kind = s.kind === "touch" ? "Silent update" : s.kind === "received" ? "Filing" : codeKind(s.code);
          return (
            <li key={`${s.on}-${s.kind}-${s.code}-${i}`} className="grid grid-cols-[1.25rem_1fr] gap-3 [&>*]:min-w-0">
              <span aria-hidden="true" className="flex flex-col items-center">
                <span
                  className={cn(
                    "mt-1 size-4 shrink-0 rounded-full border-2 border-foreground",
                    s.kind === "touch" ? "border-dashed bg-background" : CASE_STATUS_FILL[SAMPLE_GROUP_TINT[s.group] ?? "flat"],
                  )}
                />
                {i < newestFirst.length - 1 ? <span className="w-0.5 flex-1 bg-foreground" /> : null}
              </span>{" "}
              <span className="grid grid-cols-1 pb-5 text-base sm:grid-cols-[10.5rem_1fr] sm:gap-x-4 [&>*]:min-w-0">
                <span className="text-soft">
                  <span className="tabular-nums">{longDate(s.on)}</span>
                  {s.at ? (
                    <>
                      <span className="sm:hidden">,</span>{" "}
                      <span className="text-sm tabular-nums sm:block">{`${CLOCK.format(s.at)} ET`}</span>
                    </>
                  ) : null}
                  {s.afterDays !== null && s.afterDays > 0 ? (
                    <>
                      <span className="sm:hidden">,</span>{" "}
                      <span className="text-sm sm:block">{`${formatInt(s.afterDays)} ${s.afterDays === 1 ? "day" : "days"} in`}</span>
                    </>
                  ) : null}
                </span>{" "}
                <div>
                  <p className="m-0 flex flex-wrap items-center gap-2">
                    {s.code ? <Chip className="bg-card font-mono">{s.code}</Chip> : null}{" "}
                    {kind ? <Chip className={KIND_TINT[kind] ?? "bg-soft-info"}>{kind}</Chip> : null}{" "}
                    {info ? <span className="text-sm text-muted-foreground">{SOURCE_WORDS[info.source]}</span> : null}
                  </p>{" "}
                  <p className="m-0 mt-1 font-semibold">{keepWhole(words(s))}</p>{" "}
                  {s.kind === "touch" ? (
                    <p className="m-0 mt-1">{`${SILENT_ONLY}.`}</p>
                  ) : s.code ? (
                    <Meaning code={s.code} open={newestOfCode.has(s)} />
                  ) : null}
                </div>
              </span>{" "}
            </li>
          );
        }}
      />
    </section>
    </>
  );
}
