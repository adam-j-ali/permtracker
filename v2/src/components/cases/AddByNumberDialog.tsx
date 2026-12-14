"use client";

/**
 * Add cases by number, on the case manager's side: paste PERM case numbers or wage request numbers, read each one's
 * DOL record (/api/my-road/record, the record "Fill in from DOL's record" uses in the case form), look at what was
 * found, then add them as cases, each through the same save and rules as a case typed by hand (cases.create). A number
 * already on one of the person's cases, or one DOL hasn't listed yet, is shown and left out.
 */
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { api } from "@convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { analytics } from "@/lib/analytics";
import { carriesToMyCases, dolCarriedFields, type DolCarried, type DolCarriedFields } from "@/lib/dolCarried";
import { tidyCaseNumber } from "@/lib/tidyCaseNumber";
import { toast } from "@/lib/toast";

export const MAX_NUMBERS = 50;
const AT_ONCE = 3;

/** The numbers a paste holds: PERM case and wage request numbers, each once, the first 50. */
export function numbersIn(text: string): { numbers: string[]; over: number; others: number } {
  const seen = new Set<string>();
  let others = 0;
  for (const raw of text.split(/[\s,;]+/)) {
    if (!raw) continue;
    const n = tidyCaseNumber(raw).toUpperCase();
    if (carriesToMyCases(n)) seen.add(n);
    else if (/\d{3,}/.test(raw)) others += 1;
  }
  const all = [...seen];
  return { numbers: all.slice(0, MAX_NUMBERS), over: Math.max(0, all.length - MAX_NUMBERS), others };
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

export function AddByNumberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const held = useQuery(api.cases.numbersHeld, open ? {} : "skip");
  const create = useMutation(api.cases.create);
  const [text, setText] = useState("");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const parsed = numbersIn(text);
  const ready = rows?.filter((r) => r.state === "found").length ?? 0;
  const reading = rows?.some((r) => r.state === "reading") ?? false;

  function close(next: boolean) {
    if (!next) {
      setText("");
      setRows(null);
    }
    onOpenChange(next);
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

  async function addAll() {
    if (!rows) return;
    setBusy(true);
    let added = 0;
    const done = [...rows];
    for (let i = 0; i < done.length; i++) {
      const r = done[i]!;
      if (r.state !== "found") continue;
      const { employerName, positionTitle, ...rest } = r.fields;
      try {
        await createPaced(() => create({ ...rest, employerName: employerName ?? "", positionTitle: positionTitle ?? "" }));
        done[i] = { ...r, state: "added" };
        added += 1;
      } catch {
        done[i] = { number: r.number, state: "refused" };
      }
      setRows([...done]);
    }
    setBusy(false);
    analytics.capture("cases_added_by_number", { added, asked: rows.length });
    if (added > 0) toast.success(`Added ${added} ${added === 1 ? "case" : "cases"} from DOL's records.`);
    if (done.every((r) => r.state !== "refused")) close(false);
  }

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Add cases by number</DialogTitle>
          <DialogDescription>
            Paste PERM case numbers or wage request numbers. We read each one&apos;s DOL record and fill in the employer, the job,
            the dates and DOL&apos;s decision.
          </DialogDescription>
        </DialogHeader>
        {rows === null ? (
          <div>
            <Label htmlFor="add-by-number" className="text-base font-semibold">
              Case numbers
            </Label>
            <textarea
              id="add-by-number"
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={6}
              autoComplete="off"
              spellCheck={false}
              aria-describedby="add-by-number-hint"
              placeholder={"G-100-25324-425560\nP-100-25198-123456"}
              className="mt-2 block w-full min-w-0 border-2 border-input bg-card p-3 font-mono text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />{" "}
            <p id="add-by-number-hint" className="mt-2 text-sm text-muted-foreground">
              {parsed.numbers.length === 0
                ? `One per line or separated by commas, up to ${MAX_NUMBERS} at a time.`
                : `${parsed.numbers.length} ${parsed.numbers.length === 1 ? "number" : "numbers"} found` +
                  (parsed.over > 0 ? `; the ${parsed.over} after the first ${MAX_NUMBERS} wait for the next paste` : "") +
                  (parsed.others > 0 ? `; ${parsed.others} that aren't PERM or wage request numbers are left out` : "") +
                  "."}
            </p>
          </div>
        ) : (
          <ul data-private className="max-h-[55vh] divide-y-2 divide-border overflow-y-auto border-2 border-border" aria-busy={reading}>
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
        )}
        <DialogFooter className="gap-3">
          {rows === null ? (
            <Button onClick={readAll} disabled={parsed.numbers.length === 0 || held === undefined}>
              Read DOL&apos;s records
            </Button>
          ) : (
            <>
              <Button variant="outline" onClick={() => setRows(null)} disabled={busy}>
                Back
              </Button>{" "}
              <Button onClick={addAll} loading={busy} loadingText="Adding..." disabled={reading || ready === 0}>
                {reading ? "Reading DOL's records" : `Add ${ready} ${ready === 1 ? "case" : "cases"}`}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
