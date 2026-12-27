import type { ReactNode } from "react";
import { ArrowRightIcon, CheckIcon, EnvelopeSimpleIcon, FlagIcon, WarningIcon } from "@phosphor-icons/react/ssr";

import { slice } from "@/components/data/RingChart";
import { PERM_WAITING } from "@/components/greenCard/samples";
import { cn } from "@/lib/utils";

/*
 * Pictures of the app drawn in HTML from its own sample data, for the pages that sell an account (the homepage's
 * account band, the sign-up page). They're pictures, so their colours are the light theme's by value and they read
 * the same on a dark panel or in dark mode: paper cards, ink edges, hard shadows, and colour only where it means
 * something (green for a step done, lime for "you", yellow for waiting, blue for an alert, red for a deadline past).
 */

const INK = "#141414";
const CARD = "border-2 border-[#141414] bg-white text-[#141414] shadow-[5px_5px_0_0_#141414]";
const MUTED = "text-[#5E5E5E]";

/** The road (the sample's own, caseRoadView) as squares: done in green with a tick, the sample's own in lime under a "You're here" flag. */
function Road({ names, at }: { names: readonly string[]; at: number }): ReactNode {
  return (
    <div className="relative pt-9">
      <span
        className="absolute top-0 -translate-x-1/2 whitespace-nowrap border-2 border-[#141414] bg-[#2ECC40] px-2 py-0.5 text-sm font-bold text-[#141414]"
        style={{ left: `calc(${(at / (names.length - 1)) * 100}% - ${(at / (names.length - 1)) * 32 - 16}px)` }}
      >
        <FlagIcon weight="fill" className="mr-1 inline size-3.5 align-[-2px]" />
        {`You're here: ${names[at]}`}
      </span>{" "}
      <div className="flex items-center">
        {names.map((name, i) => (
          <span key={name} className="flex flex-1 items-center last:flex-none">
            <span
              className={cn(
                "flex size-8 shrink-0 items-center justify-center border-2 border-[#141414] font-mono text-sm font-bold",
                i < at && "bg-[#8FD694]",
                i === at && "bg-[#2ECC40] shadow-[3px_3px_0_0_#141414]",
                i > at && "bg-white",
              )}
            >
              {i < at ? <CheckIcon weight="bold" className="size-4" /> : i + 1}
            </span>
            {i < names.length - 1 ? <span className={cn("h-[3px] flex-1", i < at ? "bg-[#141414]" : "bg-[#141414]/25")} /> : null}{" "}
          </span>
        ))}
      </div>{" "}
      <div className={cn("mt-1.5 flex justify-between text-sm", MUTED)}>
        <span>{names[0]}</span>{" "}
        <span>{names[names.length - 1]}</span>
      </div>
    </div>
  );
}

/**
 * Someone waiting on their own green card, at a glance: the email that tells them DOL reached their month, the road
 * with them on it and when their step is likely done, how their filing month is going, and the cases ahead.
 */
export function GreenCardCollage({ className }: { className?: string }): ReactNode {
  const s = PERM_WAITING;
  const names = s.road.map((r) => r.name);
  const at = Math.max(0, s.road.findIndex((r) => r.state === "now"));
  const decided = Number(/^(\d{1,3})%/.exec(s.peers?.line ?? "")?.[1] ?? 61);
  const ahead = s.places?.find((p) => p.key === "perm")?.ahead?.figure ?? "21,380";
  const next = s.next[0];
  const [likely, between] = (s.nowLine ?? "").replace(/\.$/, "").split(", between ");
  return (
    <figure className={cn("m-0", className)}>
      <div
        role="img"
        aria-label={`A sample case on PERM Tracker. An email says DOL is now deciding April 2026, the case's filing month. Its road shows ${names.slice(0, at).join(" and ").toLowerCase() || "no step"} done and the case at ${names[at]}, step ${at + 1} of ${names.length}. ${s.nowLine ?? ""} Next, the I-140, likely ${next?.window ?? ""}. ${decided}% of PERM cases filed in April 2026 are decided, and ${ahead} cases are ahead of this one.`}
        className="flex flex-col"
      >
        <div aria-hidden="true" className="contents">
          {/* The alert, tucked over the road card's corner. */}
          <div className={cn(CARD, "relative z-20 ml-auto flex w-[88%] items-start gap-3 p-3 sm:w-[78%]")}>
            <span className="flex size-10 shrink-0 items-center justify-center border-2 border-[#141414] bg-[#2563EB] text-white">
              <EnvelopeSimpleIcon weight="bold" className="size-5" />
            </span>{" "}
            <span className="min-w-0">
              <span className={cn("block text-sm", MUTED)}>PERM Tracker · 7:02 AM</span>{" "}
              <span className="block text-base font-bold leading-snug">DOL is now deciding April 2026, your filing month</span>
            </span>
          </div>

          {/* The road and the answer. */}
          <div className={cn(CARD, "relative z-10 -mt-4 p-5 pt-8 pb-10 sm:p-6 sm:pt-9 sm:pb-11")}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-heading text-lg font-bold">Your green card</span>{" "}
              <span className={cn("border border-[#141414]/30 px-1.5 text-sm", MUTED)}>Sample case</span>
            </div>{" "}
            <div className="mt-2">
              <Road names={names} at={at} />
            </div>{" "}
            <p className="mt-5 font-heading text-2xl font-bold leading-tight sm:text-[1.75rem]">{likely}</p>{" "}
            {between ? <p className={cn("mt-1 text-base", MUTED)}>{`between ${between}`}</p> : null}{" "}
            {next ? (
              <p className="mt-4 flex items-center gap-2 text-base font-semibold">
                <ArrowRightIcon weight="bold" className="size-4 shrink-0 text-[#1A7A25]" />
                {`Next: ${next.label}, likely ${next.window}`}
              </p>
            ) : null}
          </div>

          {/* People like you, and the line ahead. */}
          <div className="relative z-20 -mt-5 ml-3 flex flex-col gap-3 min-[360px]:flex-row sm:ml-6">
            <div className={cn(CARD, "min-w-0 flex-1 p-4")}>
              <span className="block text-sm font-semibold">Filed in April 2026, like you</span>{" "}
              <div className="mt-3 flex items-center gap-4">
                <svg viewBox="0 0 200 200" className="size-20 shrink-0 sm:size-24">
                  <path d={slice(0, decided / 100)} fill="#8FD694" stroke="#141414" strokeWidth={4} strokeLinejoin="round" />
                  <path d={slice(decided / 100, 1)} fill="#F5D76E" stroke="#141414" strokeWidth={4} strokeLinejoin="round" />
                </svg>{" "}
                <div className="min-w-0 space-y-1 text-sm">
                  <span className="block font-semibold">{`${decided}% decided`}</span>{" "}
                  <span className="block font-semibold text-[#A84D08]">{`You're in the ${100 - decided}% waiting`}</span>
                </div>
              </div>
            </div>{" "}
            <div className="flex shrink-0 flex-col justify-center min-[360px]:w-[34%] border-2 border-[#141414] bg-[#141414] p-4 text-white shadow-[5px_5px_0_0_#141414]">
              <span className="font-heading text-2xl font-bold leading-none tabular-nums sm:text-3xl">{ahead}</span>{" "}
              <span className="mt-1.5 text-sm leading-snug text-white/80">cases ahead of yours</span>
            </div>
          </div>
        </div>
      </div>
    </figure>
  );
}

const DOCKET = [
  { when: "Overdue", what: "Recruitment report", who: "Sample case A", date: "Dec 8", tone: "bg-[#E05A44]", Icon: WarningIcon },
  { when: "This week", what: "File the ETA 9089", who: "Sample case B", date: "Dec 12", tone: "bg-[#E8A33D]", Icon: null },
  { when: "This week", what: "RFI response due", who: "Sample case C", date: "Dec 14", tone: "bg-[#E8A33D]", Icon: null },
  { when: "This month", what: "Wage determination expires", who: "Sample case D", date: "Dec 30", tone: "bg-[#2563EB]", Icon: null },
] as const;

/** Someone managing cases, at a glance: the reminder email, and every deadline worked out and sorted by when it falls. */
export function DeadlinesCollage({ className }: { className?: string }): ReactNode {
  return (
    <figure className={cn("m-0", className)}>
      <div
        role="img"
        aria-label="Sample cases on PERM Tracker. A reminder email says an RFI response is due in 5 days. The deadlines list sorts every date: a recruitment report overdue, the ETA 9089 filing and the RFI response this week, a wage determination expiring this month."
        className="flex flex-col"
      >
        <div aria-hidden="true" className="contents">
          <div className={cn(CARD, "relative z-20 ml-auto flex w-[88%] items-start gap-3 p-3 sm:w-[78%]")}>
            <span className="flex size-10 shrink-0 items-center justify-center border-2 border-[#141414] bg-[#2563EB] text-white">
              <EnvelopeSimpleIcon weight="bold" className="size-5" />
            </span>{" "}
            <span className="min-w-0">
              <span className={cn("block text-sm", MUTED)}>PERM Tracker · 8:00 AM</span>{" "}
              <span className="block text-base font-bold leading-snug">RFI response due in 5 days, Sample case C</span>
            </span>
          </div>{" "}
          <div className={cn(CARD, "relative z-10 -mt-4 p-5 pt-8 sm:p-6 sm:pt-9")}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-heading text-lg font-bold">Deadlines</span>{" "}
              <span className={cn("border border-[#141414]/30 px-1.5 text-sm", MUTED)}>Sample cases</span>
            </div>{" "}
            <ul className="mt-4 space-y-2">
              {DOCKET.map((d) => (
                <li key={d.what} className="flex items-stretch border-2 border-[#141414]">
                  <span className={cn("w-2.5 shrink-0 border-r-2 border-[#141414]", d.tone)} />{" "}
                  <span className="flex min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2">
                    <span className="min-w-0">
                      <span className={cn("block text-sm", MUTED)}>{`${d.when} · ${d.who}`}</span>{" "}
                      <span className="block text-base font-bold leading-snug">{d.what}</span>
                    </span>{" "}
                    <span className="shrink-0 font-mono text-base font-bold" style={{ color: INK }}>
                      {d.date}
                    </span>
                  </span>{" "}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </figure>
  );
}
