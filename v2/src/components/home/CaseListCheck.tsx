"use client";

import { useRef, useState, type ReactNode } from "react";
import { CircleNotchIcon, WarningIcon } from "@phosphor-icons/react";

import { OWN_CLICK_UNREAD } from "@/components/search/useOwnNumbers";
import { NextTool } from "@/components/tools/NextTool";
import { Button } from "@/components/ui/button";
import { FileDrop } from "@/components/ui/file-drop";
import { PagedTable } from "@/components/ui/paged-table";
import { analytics } from "@/lib/analytics";
import type { ImportResult } from "@/lib/import";
import type { CheckedCase, DateStanding, ListCheck } from "@/lib/listCheck";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";
import { easternDay, formatRelativeDays } from "@convex/lib/time";

/** Signs up, then opens the import on the cases page, where the same file is chosen again: no copy of it is kept here. */
const SAVE_HREF = "/signup?side=managing&next=%2Fcases%3Fopen%3Dimport";
const ACCEPT = ".xlsx,.csv,.json";

interface Result {
  /** The answer in words (listCheckWords). */
  words: string;
  check: ListCheck;
  sample: boolean;
  /** Rows left out, each with the importer's reason. */
  leftOut: string[];
}

/** Red once the day has passed, amber while it's soon, blue after. */
const STANDING: Record<DateStanding, { page: string; words: string }> = {
  passed: { page: "bg-destructive", words: "font-bold text-destructive-text" },
  soon: { page: "bg-data-warn", words: "font-bold text-data-warn-ink" },
  later: { page: "bg-chart-blue", words: "text-muted-foreground" },
};

/** The day as a calendar page. */
function DayPage({ date, standing }: { date: string; standing: DateStanding }) {
  const [day, year] = (shortDate(date) ?? date).split(", ");
  const [month, number] = day!.split(" ");
  return (
    <time dateTime={date} className="block w-14 shrink-0 border-2 border-foreground bg-background text-center text-sm leading-none">
      <span className={cn("block border-b-2 border-foreground py-1 font-bold text-black", STANDING[standing].page)}>{month}</span>{" "}
      <span className="block pt-1.5 text-xl font-bold leading-none tabular-nums">{number}</span>{" "}
      <span className="block pb-1.5 pt-1 tabular-nums">{year}</span>
    </time>
  );
}

function CaseRow({ c }: { c: CheckedCase }) {
  return (
    <tr className="border-b border-border/40 align-top">
      <td className="py-3 pr-4">
        <span className="font-bold">{c.employer || "No employer name"}</span>{" "}
        <span className="block text-sm text-muted-foreground">{c.job}</span>{" "}
        {c.breaks.map((rule) => (
          <span key={rule} className="mt-1.5 flex items-start gap-1.5 text-sm text-destructive-text">
            <WarningIcon weight="bold" className="mt-0.5 size-4 shrink-0" aria-hidden="true" />{" "}
            <span className="min-w-0">{rule}</span>
          </span>
        ))}{" "}
      </td>
      <td className="py-3">
        {c.next ? (
          <span className="flex items-start gap-3">
            <DayPage date={c.next.date} standing={c.next.standing} />{" "}
            <span className="min-w-0">
              <span className="block font-bold leading-snug">{c.next.label}</span>{" "}
              <span className={cn("mt-0.5 block text-sm", STANDING[c.next.standing].words)}>
                {formatRelativeDays(c.next.days)}
              </span>
            </span>
          </span>
        ) : (
          <span className="text-sm text-muted-foreground">No date ahead</span>
        )}{" "}
      </td>
    </tr>
  );
}

/**
 * A firm's own spreadsheet, read and checked in the browser (src/lib/listCheck.ts). The page's promise is that the list
 * stays on the reader's computer: nothing here sends, stores or reports a row, analytics hears only that a check ran,
 * and the reader's code loads when a file is chosen. The words beside the box come in as children, so the answer can
 * take the whole width under both.
 */
export function CaseListCheck({ children }: { children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const answer = useRef<HTMLDivElement>(null);

  const run = async (read: () => Promise<{ valid: ImportResult["valid"]; errors: string[] }>, sample: boolean) => {
    setBusy(true);
    setProblem(null);
    setResult(null);
    try {
      const [{ checkCaseList, listCheckWords }, { valid, errors }] = await Promise.all([import("@/lib/listCheck"), read()]);
      if (valid.length === 0) {
        setProblem(errors[0] ?? "No cases were found in this file.");
      } else {
        const check = checkCaseList(valid, easternDay());
        setResult({ words: listCheckWords(check), check, sample, leftOut: errors });
      }
      analytics.capture("case_list_checked", { sample, read: valid.length > 0 });
    } catch {
      // Not reported: an error here can quote a cell.
      setProblem("This file couldn't be read. Save it again as Excel or CSV and choose it once more.");
      analytics.capture("case_list_checked", { sample, read: false });
    } finally {
      setBusy(false);
      requestAnimationFrame(() => answer.current?.focus());
    }
  };

  const checkFile = (file: File) =>
    run(async () => {
      const { isImportFile, parseCaseImportFile } = await import("@/lib/import");
      if (!isImportFile(file.name)) return { valid: [], errors: ["Choose an Excel (.xlsx) or CSV file."] };
      const { valid, errors } = await parseCaseImportFile(file);
      return { valid, errors: errors.map((e) => (e.field === "file" ? e.message : `Row ${e.row + 1}: ${e.message}`)) };
    }, false);

  const checkSample = () => run(async () => ({ valid: (await import("@/lib/listCheckSample")).sampleCaseList(easternDay()), errors: [] }), true);

  return (
    <>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-12 [&>*]:min-w-0">
        <div>{children}</div>{" "}
        <div>
          <FileDrop accept={ACCEPT} label="Choose your case list" disabled={busy} onFile={checkFile} className="bg-card p-6 sm:p-8">
            {busy ? (
              <p className="flex items-center justify-center gap-2 text-lg font-bold">
                <CircleNotchIcon className="size-5 animate-spin motion-reduce:animate-none" aria-hidden="true" /> Checking your dates
              </p>
            ) : (
              <>
                <p className="text-lg font-bold">Drop your spreadsheet here, or press to choose it</p>{" "}
                <p className="mt-1 text-base text-muted-foreground">Excel or CSV. It stays on your computer.</p>
              </>
            )}
          </FileDrop>{" "}
          <Button type="button" variant="outline" onClick={checkSample} disabled={busy} className="mt-4 min-h-11">
            Try it with a sample list
          </Button>
        </div>
      </div>{" "}
      <div ref={answer} tabIndex={-1} aria-live="polite" className={cn("outline-none", OWN_CLICK_UNREAD)} data-private={result && !result.sample ? "" : undefined}>
        {problem ? <p className="mt-6 border-2 border-data-warn bg-card p-4 text-base">{problem}</p> : null}
        {result ? (
          <div className="mt-6 border-2 border-border bg-card p-5 sm:p-6">
            <p className="text-lg font-bold leading-snug sm:text-xl">{result.words}</p>{" "}
            {result.leftOut.length > 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                {`${result.leftOut.length === 1 ? "One row was" : `${result.leftOut.length} rows were`} left out. ${result.leftOut[0]}`}
              </p>
            ) : null}{" "}
            <PagedTable
              className="mt-5"
              label="Your cases, soonest date first"
              noun="cases"
              perPage={10}
              drawPageOnly
              tableClassName="w-full border-collapse text-left text-base"
              headClassName="border-b-2 border-border"
              columns={[
                { label: "Case", className: "py-2 pr-4 font-bold", keys: result.check.cases.map((c) => c.employer) },
                { label: "Next date", className: "w-1/2 py-2 font-bold sm:w-2/5", keys: result.check.cases.map((c) => c.next?.date ?? null) },
              ]}
              rows={result.check.cases.map((c) => (
                <CaseRow key={c.row} c={c} />
              ))}
            />{" "}
            <NextTool href={SAVE_HREF}>{result.sample ? "Track your own cases free" : "Get an email before each date, free"}</NextTool>{" "}
            {result.sample ? null : (
              <p className="mt-2 text-sm text-muted-foreground">Once your account is made, choose the same file and every case is added.</p>
            )}
          </div>
        ) : null}
      </div>
    </>
  );
}
