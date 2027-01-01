import type { ReactNode } from "react";
import { BellIcon, CheckIcon, EnvelopeSimpleIcon, FlagIcon } from "@phosphor-icons/react/ssr";

import { CARD, MUTED } from "@/components/greenCard/GreenCardCollage";
import { KeepWhole } from "@/components/ui/keep-whole";
import { codeWithMeaning } from "@/lib/uscis/accountCodes";
import { cn } from "@/lib/utils";

/*
 * What an empty signed-in page will hold, drawn from the app's own parts and sample data: the same paper cards, ink
 * edges and stage colours as GreenCardCollage and DeadlinesCollage. Every one is labelled "Sample" and is a picture to
 * a screen reader, with the words in its label.
 */

const STAGE = { pwd: "#0066FF", recruitment: "#9333ea", eta9089: "#D97706", i140: "#059669" } as const;

function Sample({ title, label, className, children }: { title: string; label: string; className?: string; children: ReactNode }): ReactNode {
  return (
    <figure className={cn("m-0 text-left", className)}>
      <div role="img" aria-label={label}>
        <div aria-hidden="true" className={cn(CARD, "p-4 sm:p-5")}>
          <div className="flex items-baseline justify-between gap-3">
            <span className="font-heading text-lg font-bold">{title}</span>{" "}
            <span className={cn("border border-[#141414]/30 px-1.5 text-sm", MUTED)}>Sample</span>
          </div>{" "}
          {children}
        </div>
      </div>
    </figure>
  );
}

const CASES = [
  { who: "Sample case A", job: "Software engineer", stage: "Recruitment", color: STAGE.recruitment, next: "Job order ends in 6 days", at: 1 },
  { who: "Sample case B", job: "Data analyst", stage: "ETA 9089", color: STAGE.eta9089, next: "Filing window opens Monday", at: 2 },
  { who: "Sample case C", job: "Product designer", stage: "I-140", color: STAGE.i140, next: "I-140 due in 40 days", at: 3 },
] as const;

/** A list of cases: each with its stage, its next date and how far it has got. */
export function CasesCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="Cases" label="Sample cases on PERM Tracker, each with a stage, how far along the case is and the next date: a job order ending, a filing window opening and an I-140 due." className={className}>
      <ul className="mt-3 space-y-3">
        {CASES.map((c) => (
          <li key={c.who} className="border-2 border-[#141414] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="min-w-0">
                <span className="block text-base font-bold leading-snug">{c.who}</span>{" "}
                <span className={cn("block text-sm", MUTED)}>{c.job}</span>
              </span>{" "}
              <span className="shrink-0 border-2 border-[#141414] px-2 py-0.5 text-sm font-bold text-white" style={{ background: c.color }}>
                {c.stage}
              </span>
            </div>{" "}
            <div className="mt-2 flex gap-1">
              {Object.values(STAGE).map((color, i) => (
                <span key={color} className="h-2.5 flex-1 border border-[#141414]" style={{ background: i <= c.at ? color : "#ffffff" }} />
              ))}
            </div>{" "}
            <span className="mt-2 block text-sm font-semibold">{c.next}</span>
          </li>
        ))}
      </ul>
    </Sample>
  );
}

/** Which days of a 30-day sample month carry a deadline, and in which stage's colour (counted from 0); TODAY is the lime one. */
const MARKS: Record<number, string> = { 4: STAGE.pwd, 9: STAGE.recruitment, 17: STAGE.recruitment, 22: STAGE.eta9089, 27: STAGE.i140 };
const DAYS_SHOWN = 30;
const TODAY = 15;
const LEGEND = [
  ["PWD", STAGE.pwd],
  ["Recruitment", STAGE.recruitment],
  ["ETA 9089", STAGE.eta9089],
  ["I-140", STAGE.i140],
] as const;

/** A month with each deadline on its day, coloured by stage. */
export function CalendarCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="This month" label="A sample month on PERM Tracker with deadlines on their days, coloured by stage: a wage determination, two recruitment dates, an ETA 9089 filing and an I-140." className={className}>
      <div className="mt-3 grid grid-cols-7 gap-1">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <span key={i} className={cn("text-center text-sm font-bold", MUTED)}>
            {d}{" "}
          </span>
        ))}
        {Array.from({ length: DAYS_SHOWN }, (_, i) => (
          <span key={i} className={cn("flex aspect-square flex-col items-center justify-between border border-[#141414]/40 p-0.5 font-mono text-sm", i === TODAY && "border-2 border-[#141414] bg-[#2ECC40] font-bold")}>
            <span>{i + 1}</span>{" "}
            {MARKS[i] ? <span className="h-2.5 w-full border border-[#141414]" style={{ background: MARKS[i] }} /> : null}
          </span>
        ))}
      </div>{" "}
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {LEGEND.map(([name, color]) => (
          <li key={name} className="flex items-center gap-1.5 text-sm font-semibold">
            <span className="size-3 border border-[#141414]" style={{ background: color }} />
            {name}{" "}
          </li>
        ))}
      </ul>
    </Sample>
  );
}

const BARS = [
  { who: "Sample case A", bars: [[STAGE.pwd, 0, 30], [STAGE.recruitment, 30, 30]] },
  { who: "Sample case B", bars: [[STAGE.pwd, 0, 18], [STAGE.recruitment, 18, 26], [STAGE.eta9089, 50, 26]] },
  { who: "Sample case C", bars: [[STAGE.recruitment, 0, 14], [STAGE.eta9089, 14, 36], [STAGE.i140, 56, 28]] },
] as const;
const TODAY_AT = 62;

/** Cases side by side across the months, each stage a bar. */
export function TimelineCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="Timeline" label="A sample timeline on PERM Tracker: three cases as coloured bars across the months, one colour a stage, with a line at today." className={className}>
      <div className="mt-3 space-y-4">
        {BARS.map((row) => (
          <div key={row.who}>
            <span className="block text-sm font-semibold">{row.who}</span>{" "}
            <div className="relative mt-1 h-8 border-2 border-[#141414]">
              {row.bars.map(([color, from, width]) => (
                <span key={color} className="absolute inset-y-1 border border-[#141414]" style={{ background: color, left: `${from}%`, width: `${width}%` }} />
              ))}
              <span className="absolute -inset-y-1 w-0.5 bg-[#141414]" style={{ left: `${TODAY_AT}%` }} />
            </div>
          </div>
        ))}
      </div>{" "}
      <span className="mt-3 flex items-center gap-1.5 text-sm font-semibold">
        <FlagIcon weight="fill" className="size-4 text-[#1A7A25]" />
        The black line is today
      </span>
    </Sample>
  );
}

const NOTICES = [
  { Icon: EnvelopeSimpleIcon, tone: "#2563EB", title: "DOL is now deciding your filing month", when: "Today" },
  { Icon: BellIcon, tone: "#D97706", title: "RFI response due in 5 days", when: "Yesterday" },
  { Icon: CheckIcon, tone: "#059669", title: "PERM certified", when: "Monday" },
] as const;

/** The bell's list: what arrives, newest first. */
export function NoticesCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="Notifications" label="Sample notifications on PERM Tracker: DOL reaching a filing month, a response due in 5 days and a certified PERM." className={className}>
      <ul className="mt-3 space-y-3">
        {NOTICES.map(({ Icon, tone, title, when }) => (
          <li key={title} className="flex items-center gap-3 border-2 border-[#141414] p-3">
            <span className="flex size-10 shrink-0 items-center justify-center border-2 border-[#141414] text-white" style={{ background: tone }}>
              <Icon weight="bold" className="size-5" />
            </span>{" "}
            <span className="min-w-0">
              <span className="block text-base font-bold leading-snug">{title}</span>{" "}
              <span className={cn("block text-sm", MUTED)}>{when}</span>
            </span>
          </li>
        ))}
      </ul>
    </Sample>
  );
}

/** What the extension reads: a case's status at DOL, and an update from the person's own USCIS account. */
export function ExtensionCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="In your toolbar" label="A sample of the extension's panel: a PERM case in analyst review at DOL, and a USCIS account update with what the code means." className={className}>
      <ul className="mt-3 space-y-3">
        <li className="border-2 border-[#141414] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-base font-bold leading-snug">Sample PERM case</span>{" "}
            <span className="shrink-0 border-2 border-[#141414] bg-[#FFD43B] px-2 py-0.5 text-sm font-bold">Analyst review</span>
          </div>{" "}
          <span className={cn("mt-1 block text-sm", MUTED)}>DOL&apos;s status, and the next deadline</span>
        </li>{" "}
        <li className="border-2 border-[#141414] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-base font-bold leading-snug"><KeepWhole>{"Sample I-485"}</KeepWhole></span>{" "}
            <span className="shrink-0 border-2 border-[#141414] bg-[#2563EB] px-2 py-0.5 text-sm font-bold text-white">USCIS account</span>
          </div>{" "}
          <span className={cn("mt-1 block text-sm", MUTED)}>{codeWithMeaning("FTA0", ", ")}</span>
        </li>
      </ul>
    </Sample>
  );
}

/** A case's documents, each labelled with what it is. */
export function DocumentsCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="Documents" label="A sample of a case's documents, each named and labelled by step: a wage determination, a newspaper ad and a notice of filing." className={className}>
      <ul className="mt-3 space-y-2">
        {[
          ["Wage determination.pdf", "PWD", STAGE.pwd],
          ["Sunday ad.pdf", "Recruitment", STAGE.recruitment],
          ["Notice of filing.pdf", "Recruitment", STAGE.recruitment],
        ].map(([name, step, color]) => (
          <li key={name} className="flex items-center justify-between gap-2 border-2 border-[#141414] p-2">
            <span className="min-w-0 truncate text-sm font-semibold">{name}</span>{" "}
            <span className="shrink-0 border-2 border-[#141414] px-2 text-sm font-bold text-white" style={{ background: color }}>{step}</span>
          </li>
        ))}
      </ul>
    </Sample>
  );
}

/** A case's notes, each with its day. */
export function NotesCollage({ className }: { className?: string }): ReactNode {
  return (
    <Sample title="Notes" label="A sample of a case's notes, each with a day: a reminder to ask for the signed offer letter and a note that the job order is posted." className={className}>
      <ul className="mt-3 space-y-2">
        {[
          ["Ask the employer for the signed offer letter", "Due Friday"],
          ["Job order posted with the state", "Monday"],
        ].map(([text, day]) => (
          <li key={text} className="border-2 border-[#141414] p-2">
            <span className="block text-sm font-semibold">{text}</span>{" "}
            <span className={cn("block text-sm", MUTED)}>{day}</span>
          </li>
        ))}
      </ul>
    </Sample>
  );
}
