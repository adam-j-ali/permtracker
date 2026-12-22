"use client";

/**
 * Add cases by number, on the case manager's side: paste PERM, wage request, H-1B LCA, H-2A or H-2B numbers (or pick a
 * file that holds them; an LCA opens an H-1B case and an application its own kind, workVisaCaseFor), read each one's DOL record (/api/my-road/record, the record "Fill in from DOL's record" uses in the case
 * form), look at what was found, then add them as cases, each through the same save and rules as a case typed by hand
 * (cases.create). A number already on one of the person's cases, or one DOL hasn't listed yet, is shown and left out.
 *
 * One flow in two places: the case list's dialog (AddByNumberDialog) and setup's cases step (CreateCaseStep), both
 * through `useAddByNumber` and `AddByNumberFields`.
 */
import { useMutation, useQuery } from "convex/react";
import { useId, useState } from "react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { useCw1CasesOpen } from "@/hooks/useCw1CasesOpen";
import { analytics } from "@/lib/analytics";
import { carriesToMyCases, dolCarriedFields, workVisaCaseFor, type DolCarried, type DolCarriedFields } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";
import { toast } from "@/lib/toast";
import { KeepWhole } from "@/components/ui/keep-whole";

export const MAX_NUMBERS = 50;
const AT_ONCE = 3;
/** The most of a picked file that's read: a spreadsheet of case numbers is far smaller. */
const FILE_MAX_BYTES = 1_000_000;

/** A number a case can start from: a PERM case, a wage request, an H-1B's LCA, or an H-2A, H-2B or (once open) CW-1 application. */
const startsACase = (n: string, cw1: boolean): boolean => {
  if (carriesToMyCases(n)) return true;
  const kind = workVisaCaseFor(n)?.caseType;
  return kind !== undefined && (kind !== "cw1" || cw1);
};

/** The numbers a paste holds that a case can start from, each once, the first 50 (`all`: every one). */
export function numbersIn(text: string, cw1 = false): { numbers: string[]; over: number; others: number; all: string[] } {
  const seen = new Set<string>();
  let others = 0;
  for (const raw of text.split(/[\s,;|]+/)) {
    if (!raw) continue;
    const n = tidyCaseNumber(raw).toUpperCase();
    if (startsACase(n, cw1)) seen.add(n);
    else if (/\d{3,}/.test(raw)) others += 1;
  }
  const all = [...seen];
  return { numbers: all.slice(0, MAX_NUMBERS), over: Math.max(0, all.length - MAX_NUMBERS), others, all };
}

type Row =
  | { number: string; state: "reading" | "held" | "unlisted" | "failed" | "refused" }
  | { number: string; state: "found" | "added"; fields: DolCarriedFields; outcome: string | null };

const NOTE: Record<Row["state"], string> = {
  reading: "Reading DOL's record",
  held: "Already in your cases",
  unlisted: "DOL hasn't listed this number yet",
  failed: "DOL's record couldn't be read just now",
  refused: "Couldn't be added: open Add case with this number to see why",
  found: "",
  added: "Added",
};

/**
 * One case created, waiting out the account's case limit when it answers (convex/rateLimitConfig.ts caseCreate: 30 at
 * once, then one a second), so a paste of 50 adds all 50 instead of refusing the last ones.
 */
export async function createPaced<T>(make: () => Promise<T>, wait = (ms: number) => new Promise((r) => setTimeout(r, ms))): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await make();
    } catch (e) {
      const data = (e as { data?: { kind?: string; retryAfter?: number } }).data;
      if (data?.kind !== "RateLimited" || tries >= 5) throw e;
      await wait(Math.min(10_000, (data.retryAfter ?? 1000) + 100));
    }
  }
}

async function readOne(number: string): Promise<Row> {
  try {
    const r = await fetch(`/api/my-road/record?case=${encodeURIComponent(number)}`);
    if (!r.ok) return { number, state: "failed" };
    const got = (await r.json()) as { record: DolCarried; fromDol: boolean };
    const fields = dolCarriedFields(got.record);
    if (!got.fromDol || !fields.employerName) return { number, state: "unlisted" };
    return { number, state: "found", fields, outcome: got.record.outcome ?? null };
  } catch {
    return { number, state: "failed" };
  }
}

/** What an add came to: how many cases went in, how many were refused, and the first one added. */
export interface AddByNumberResult {
  added: number;
  refused: number;
  first: DolCarriedFields | null;
}

/** The paste, the reading and the adding, held for whichever box shows them; `where` names it in the count. */
export function useAddByNumber(active: boolean, where: "cases" | "setup") {
  const held = useQuery(api.cases.numbersHeld, active ? {} : "skip");
  const create = useMutation(api.cases.create);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const cw1 = useCw1CasesOpen();
  const parsed = numbersIn(text, cw1);
  const ready = rows?.filter((r) => r.state === "found").length ?? 0;
  const reading = rows?.some((r) => r.state === "reading") ?? false;

  function reset() {
    setText("");
    setRows(null);
  }

  async function readAll() {
    const have = new Set(held ?? []);
    const start: Row[] = parsed.numbers.map((number) => ({ number, state: have.has(number) ? "held" : "reading" }));
    setRows(start);
    const queue = start.filter((r) => r.state === "reading").map((r) => r.number);
    let next = 0;
    const worker = async () => {
      while (next < queue.length) {
        const number = queue[next++]!;
        const row = await readOne(number);
        setRows((rs) => (rs ?? []).map((r) => (r.number === number ? row : r)));
      }
    };
    await Promise.all(Array.from({ length: AT_ONCE }, worker));
  }

  async function addAll(): Promise<AddByNumberResult> {
    if (!rows) return { added: 0, refused: 0, first: null };
    setBusy(true);
    let added = 0;
    let first: DolCarriedFields | null = null;
    const done = [...rows];
    for (let i = 0; i < done.length; i++) {
      const r = done[i]!;
      if (r.state !== "found") continue;
      const { employerName, positionTitle, ...rest } = r.fields;
      try {
        await createPaced(() => create({ ...rest, ...workVisaCaseFor(r.number), employerName: employerName ?? "", positionTitle: positionTitle ?? "" }));
        done[i] = { ...r, state: "added" };
        added += 1;
        first = first ?? r.fields;
      } catch {
        done[i] = { number: r.number, state: "refused" };
      }
      setRows([...done]);
    }
    setBusy(false);
    analytics.capture("cases_added_by_number", { added, asked: rows.length, where });
    if (added > 0) toast.success(`Added ${added} ${added === 1 ? "case" : "cases"} from DOL's records.`);
    return { added, refused: done.filter((r) => r.state === "refused").length, first };
  }

  return { held, cw1, text, setText, rows, setRows, busy, parsed, ready, reading, reset, readAll, addAll };
}

export type AddByNumberState = ReturnType<typeof useAddByNumber>;

/**
 * The box itself: before reading, the paste (and a file to read numbers from); after, each number with what DOL's
 * record holds. Client details are marked for the screen-sharing mask.
 */
export function AddByNumberFields({ state, label = "Case numbers" }: { state: AddByNumberState; label?: string }) {
  const { text, setText, rows, parsed, cw1 } = state;
  const boxId = useId();
  const hintId = useId();
  const fileId = useId();
  const [fileNote, setFileNote] = useState<string | null>(null);

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > FILE_MAX_BYTES) {
      setFileNote(`${file.name} is larger than a list of case numbers would be. Copy the numbers from it and paste them instead.`);
      return;
    }
    try {
      const found = numbersIn(await file.text(), cw1).all;
      if (found.length === 0) {
        setFileNote(`No case numbers from DOL in ${file.name}.`);
        return;
      }
      setText((t) => [t.trim(), ...found].filter(Boolean).join("\n"));
      setFileNote(`${found.length} ${found.length === 1 ? "number" : "numbers"} from ${file.name}.`);
    } catch {
      setFileNote(`${file.name} couldn't be read. Paste the numbers instead.`);
    }
  }

  if (rows !== null) {
    return (
      <ul data-private className="max-h-[55vh] divide-y-2 divide-border overflow-y-auto border-2 border-border" aria-busy={state.reading}>
        {rows.map((r) => (
          <li key={r.number} className="p-3">
            <p className="font-mono text-sm font-semibold">{r.number}</p>{" "}
            {r.state === "found" || r.state === "added" ? (
              <p className="text-base">
                {r.fields.employerName}
                {r.fields.positionTitle ? <span className="text-muted-foreground">{` · ${r.fields.positionTitle}`}</span> : null}
                {r.outcome ? <span className="text-muted-foreground">{` · ${r.outcome.toLowerCase()}`}</span> : null}
                {r.state === "added" ? <span className="font-semibold">{" · Added"}</span> : null}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{NOTE[r.state]}</p>
            )}
          </li>
        ))}
      </ul>
    );
  }

  return (
    <div>
      <Label htmlFor={boxId} className="text-base font-semibold">
        {label}
      </Label>
      <textarea
        id={boxId}
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={hintId}
        placeholder={"G-100-25324-425560\nP-100-25198-123456\nI-200-26001-123456"}
        className="mt-2 block w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      />{" "}
      <p id={hintId} className="mt-2 text-sm text-muted-foreground">
        {parsed.numbers.length === 0
          ? `One per line or separated by commas, up to ${MAX_NUMBERS} at a time.`
          : `${parsed.numbers.length} ${parsed.numbers.length === 1 ? "number" : "numbers"} found` +
            (parsed.over > 0 ? `; the ${parsed.over} after the first ${MAX_NUMBERS} wait for the next paste` : "") +
            (parsed.others === 1 ? "; 1 that isn't one of these DOL numbers is left out" : "") +
            (parsed.others > 1 ? `; ${parsed.others} that aren't one of these DOL numbers are left out` : "") +
            "."}
      </p>{" "}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
        <label
          htmlFor={fileId}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-sm font-semibold underline underline-offset-2 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
        >
          Or read them from a file{" "}
          <span className="font-normal text-muted-foreground">(CSV or text)</span>
          <input
            id={fileId}
            type="file"
            accept=".csv,.tsv,.txt,text/csv,text/plain,text/tab-separated-values"
            className="sr-only"
            onChange={(e) => {
              void readFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </label>{" "}
        <p role="status" aria-live="polite" className={fileNote ? "text-sm text-muted-foreground" : "sr-only"}>
          {fileNote ?? ""}
        </p>
      </div>
    </div>
  );
}

export function AddByNumberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const state = useAddByNumber(open, "cases");
  const { rows, setRows, busy, parsed, ready, reading, held } = state;

  function close(next: boolean) {
    if (!next) state.reset();
    onOpenChange(next);
  }

  async function addAll() {
    const { refused } = await state.addAll();
    if (refused === 0) close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add cases by number</DialogTitle>
          <DialogDescription>
            <KeepWhole>
              {"Paste DOL case numbers: PERM, wage request, H-1B LCA, H-2A or H-2B. We read each one's DOL record " +
                "and fill in the employer, the job, the dates and DOL's decision."}
            </KeepWhole>
          </DialogDescription>
        </DialogHeader>
        <AddByNumberFields state={state} />
        <DialogFooter className="gap-3">
          {rows === null ? (
            <Button onClick={() => void state.readAll()} disabled={parsed.numbers.length === 0 || held === undefined}>
              Read DOL&apos;s records
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setRows(null)} disabled={busy}>
                Back
              </Button>{" "}
              <Button onClick={() => void addAll()} loading={busy} loadingText="Adding..." disabled={reading || ready === 0}>
                {reading ? "Reading DOL's records" : `Add ${ready} ${ready === 1 ? "case" : "cases"}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
