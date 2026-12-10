"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowRightIcon, CheckIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import { longDate } from "@convex/lib/months";
import { sixYearEnd } from "@convex/lib/perm/calculators/h1b";
import { daysBetween } from "@convex/lib/time";
import { readerToday } from "@/lib/readerToday";
import { KeepWhole } from "@/components/ui/keep-whole";
import { cn } from "@/lib/utils";
import { YourGreenCardHome } from "./YourGreenCardHome";

type CaseRow = Record<string, unknown> & { _id: string; isSample?: boolean; ownVisa?: boolean; caseType?: string };

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v : null);

/**
 * The waiting side's home, named for what the person is working toward: "Your green card", "Your H-1B", or "Your
 * journey" when they have both. Their own H-1B (myRoad.ensureVisa) is its own card; the green card road is the green
 * card home (YourGreenCardHome), which never reads the H-1B as a green card step.
 */
export function WaitingHome(): ReactNode {
  const cases = useQuery(api.cases.list, {}) as CaseRow[] | undefined;
  if (cases === undefined) return null;
  const visa = cases.find((c) => c.ownVisa === true && c.isSample !== true) ?? null;
  const greenCard = cases.some((c) => c.isSample !== true && c.ownVisa !== true && (c.caseType ?? "green-card") === "green-card");
  return (
    <div className="space-y-12">
      <header>
        <h1 className="font-heading text-3xl font-bold leading-tight sm:text-4xl">Your journey</h1>{" "}
        {!visa && !greenCard ? <p className="mt-2 max-w-2xl text-base text-muted-foreground">Add a case number and your road fills in.</p> : null}
      </header>{" "}
      {visa ? <H1bCard c={visa} titled /> : null}{" "}
      {greenCard ? <YourGreenCardHome headingAs="h2" /> : null}
    </div>
  );
}

/**
 * The person's own H-1B at a glance: its three steps (the LCA, the I-129 petition, the time in status) with what each
 * holds, the validity and the six-year limit as a bar, and its page for the rest.
 */
export function H1bCard({ c, titled }: { c: CaseRow; titled: boolean }): ReactNode {
  const today = readerToday();
  const lca = text(c.lcaCaseNumber);
  const receipt = text(c.h1bReceiptNumber);
  const certified = text(c.lcaCertificationDate);
  const filed = text(c.h1bFilingDate);
  const approved = text(c.h1bApprovalDate);
  const start = text(c.h1bStartDate);
  const end = text(c.h1bEndDate);
  const first = text(c.h1bFirstStatusDate);
  const recaptured = typeof c.h1bRecapturedDays === "number" ? c.h1bRecapturedDays : 0;
  let limit: string | null = null;
  try {
    limit = first ? sixYearEnd({ firstStatusDay: first, recapturedDays: recaptured }) : null;
  } catch {
    limit = null;
  }
  const lcaStatus = text(c.liveStatus);
  const steps = [
    { key: "lca", name: "LCA", done: !!certified || /CERTIFIED/i.test(lcaStatus ?? ""), now: !!lca && !certified, note: certified ? `Certified ${longDate(certified)}` : lcaStatus ? sentence(lcaStatus) : lca ? "Filed" : "Its number starts it" },
    { key: "petition", name: "I-129 petition", done: !!approved, now: !approved && (!!receipt || !!filed), note: approved ? `Approved ${longDate(approved)}` : filed ? `Filed ${longDate(filed)}` : receipt ? "Filed" : "Ahead" },
    { key: "status", name: "In H-1B status", done: !!end && end < today, now: !!start && start <= today && (!end || end >= today), note: end ? `Through ${longDate(end)}` : start ? `From ${longDate(start)}` : "Ahead" },
  ];
  const at = steps.findIndex((s) => s.now);
  const used = first && limit ? Math.min(1, Math.max(0, daysBetween(first, today) / Math.max(1, daysBetween(first, limit)))) : null;
  return (
    <section aria-labelledby="your-h1b" className="object object-mine p-5 sm:p-7">
      {titled ? (
        <h2 id="your-h1b" className="font-heading text-2xl font-bold">
          <KeepWhole>Your H-1B</KeepWhole>
        </h2>
      ) : (
        <h2 id="your-h1b" className="sr-only">
          <KeepWhole>Your H-1B, step by step</KeepWhole>
        </h2>
      )}{" "}
      <ol aria-label="Your H-1B, step by step" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {steps.map((s, i) => (
          <li
            key={s.key}
            aria-current={i === at ? "step" : undefined}
            className={cn("flex items-start gap-3 border-2 p-4", i === at ? "border-foreground bg-tint" : "border-border bg-card")}
          >
            <span
              aria-hidden="true"
              className={cn(
                "flex size-9 shrink-0 items-center justify-center border-2 border-foreground font-mono text-sm font-bold",
                s.done ? "bg-[var(--chart-green)] text-[#141414]" : i === at ? "bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {s.done ? <CheckIcon weight="bold" className="size-4" /> : i + 1}
            </span>{" "}
            <span className="min-w-0">
              <span className="block font-semibold">
                <KeepWhole>{s.name}</KeepWhole>
              </span>{" "}
              <span className="block text-sm text-muted-foreground">
                <KeepWhole>{s.note}</KeepWhole>
              </span>
            </span>
          </li>
        ))}
      </ol>{" "}
      {limit ? (
        <div className="mt-6">
          <p className="flex flex-wrap items-baseline justify-between gap-2 text-base">
            <span className="font-semibold">
              <KeepWhole>{`The six-year limit ends ${longDate(limit)}`}</KeepWhole>
            </span>{" "}
            <span className="text-sm text-muted-foreground">
              <KeepWhole>{recaptured > 0 ? `with ${recaptured} days recaptured` : "from your first day in H-1B status"}</KeepWhole>
            </span>
          </p>{" "}
          {used !== null ? (
            <div aria-hidden="true" className="mt-2 flex h-3 border-2 border-foreground">
              <span className="bg-[var(--chart-green)]" style={{ width: `${Math.round(used * 100)}%` }} />{" "}
              <span className="flex-1 bg-card" />
            </div>
          ) : null}
        </div>
      ) : null}{" "}
      <dl className="mt-6 grid grid-cols-1 gap-x-8 gap-y-2 text-base sm:grid-cols-2">
        {lca ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>LCA</dt>{" "}
            <dd>
              <Link href={`/perm-case-status?case=${encodeURIComponent(lca)}`} className="link font-mono text-sm">
                {lca}
              </Link>
            </dd>
          </div>
        ) : null}{" "}
        {receipt ? (
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-border pb-2">
            <dt>
              <KeepWhole>I-129 receipt</KeepWhole>
            </dt>{" "}
            <dd>
              <Link href={`/uscis-case-status?receipt=${encodeURIComponent(receipt)}`} className="link font-mono text-sm">
                {receipt}
              </Link>
            </dd>
          </div>
        ) : null}
      </dl>{" "}
      <p className="mt-4">
        <Link href={`/cases/${c._id}`} className="link inline-flex min-h-11 items-center gap-1 font-semibold">
          <KeepWhole>{"Your H-1B's dates"}</KeepWhole> <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
        </Link>
      </p>
    </section>
  );
}

/** DOL prints its statuses in capitals: read as a sentence. */
function sentence(status: string): string {
  return status === status.toUpperCase() ? status.charAt(0) + status.slice(1).toLowerCase() : status;
}
