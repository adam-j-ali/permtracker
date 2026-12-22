"use client";

/**
 * Saving a pasted USCIS account to cases, for every place that takes a paste (PastedReadsSaver, which finishes the public
 * reader's save, and AccountPasteDialog inside the app). Each receipt's updates go to the case that holds it
 * (convex/uscisAccountReads.ts savePaste). One no case holds is added to a waiting person's own road the way any receipt
 * is (convex/myRoad.ts), asking first when its form files more than one kind of case, or put on the case a case manager
 * picks. A form no road has a step for stays saved to the account, followed by email.
 */
import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ownRoadOfForm, picksFiledAs, uscisFormOf } from "@convex/lib/roadNumbers";
import { MAX_READS } from "@convex/lib/uscisAccountReads";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { carriedReceipt } from "@/lib/carriedCase";
import type { PastedRead } from "@/lib/uscis/accountReader";

type Refused = "sample" | "form" | "taken";
export interface PasteRow {
  read: PastedRead;
  caseId: Id<"cases"> | null;
  note: string | null;
  /** The road holds another receipt of this form: this one replaces it, or it's a spouse's or a child's. */
  clash?: true;
}

const refusedLine = (why: Refused, form: string | null): string =>
  why === "sample"
    ? "That's the sample case. Pick a real one."
    : why === "taken"
      ? `That case already holds a different ${form ?? ""} receipt.`.replace("  ", " ")
      : `That case has no place for ${form ? `Form ${form}` : "this receipt"}. Pick another.`;

/** A form no road has a step for: it's saved to the account, on no case, and nothing is left to ask. */
export const noStep = (r: PastedRead): boolean => r.form !== null && carriedReceipt(r.receipt, r.form) === null;

export function usePasteSave(onRows?: (rows: PasteRow[]) => void) {
  const onboarding = useOnboardingOptional();
  const waiting = onboarding?.side === "waiting";
  const clientOpen = useQuery(api.uscisAccountReads.pasteClientIsOpen) === true;
  const save = useMutation(api.uscisAccountReads.savePaste);
  const add = useMutation(api.myRoad.add);
  const start = useMutation(api.myRoad.start);
  const roads = useOpenRoads();
  const [rows, setRows] = useState<PasteRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  /** Save these, at most MAX_READS a call, and say where each went. */
  async function saveAll(list: readonly PastedRead[], on: { receipt: string; caseId: Id<"cases"> }[] = []): Promise<{ rows: PasteRow[]; message: string }> {
    const out: PasteRow[] = [];
    let message = "";
    for (let i = 0; i < list.length; i += MAX_READS) {
      const part = list.slice(i, i + MAX_READS);
      const r = await save({ reads: part, ...(on.length > 0 ? { on } : {}) });
      if (!r.ok) throw new Error(r.message);
      message = r.message;
      for (const read of part) {
        const p = r.placed?.find((x) => x.receipt === read.receipt);
        out.push({ read, caseId: p?.caseId ?? null, note: p?.refused ? refusedLine(p.refused, read.form) : null });
      }
    }
    return { rows: out, message };
  }

  async function run(work: () => Promise<PasteRow[]>) {
    setBusy(true);
    setSaid(null);
    try {
      const next = await work();
      onRows?.(next);
      setRows(next);
    } catch (e) {
      setSaid(e instanceof Error && e.message && !/server error|\[CONVEX/i.test(e.message) ? e.message : "That didn't save. What you pasted is still here, so try again.");
    } finally {
      setBusy(false);
    }
  }

  const saveAllOf = (reads: readonly PastedRead[]) =>
    run(async () => {
      const first = await saveAll(reads);
      if (!waiting) return first.rows;
      // Someone waiting: a receipt none of their cases holds joins their road, as if they had typed it there. The
      // I-485 goes first: with it on the road, the rest filed beside it often place themselves.
      const done = new Map(first.rows.map((r) => [r.read.receipt, r]));
      const loose = first.rows.filter((r) => r.caseId === null).sort((a, b) => Number(b.read.form === "I-485") - Number(a.read.form === "I-485"));
      for (const { read } of loose) {
        const again = (await saveAll([read])).rows[0]!;
        const form = again.caseId === null ? carriedReceipt(read.receipt, read.form)?.form : undefined;
        // A form that files more than one kind of case (an I-765, an I-129) is asked about, never assumed.
        const sure = form && withOpenRoads(picksFiledAs(uscisFormOf(form)), roads, ownRoadOfForm).length === 1;
        if (!sure) {
          done.set(read.receipt, again);
          continue;
        }
        const a = await add({ number: read.receipt, form });
        done.set(read.receipt, a.ok && a.caseId ? (await saveAll([read])).rows[0]! : { ...again, note: a.message, ...(a.needs ? {} : { clash: true as const }) });
      }
      return first.rows.map((r) => done.get(r.read.receipt)!);
    });

  const place = (read: PastedRead, caseId?: Id<"cases">) =>
    run(async () => {
      const again = (await saveAll([read], caseId ? [{ receipt: read.receipt, caseId }] : [])).rows[0]!;
      return (rows ?? []).map((r) => (r.read.receipt === read.receipt ? again : r));
    });

  /** A spouse's or child's own case, made for this receipt and linked to the person's, with its updates on it. */
  const placeOnFamily = (read: PastedRead, whose: "spouse" | "child") =>
    run(async () => {
      const { caseId } = await start({ whose });
      const again = (await saveAll([read], [{ receipt: read.receipt, caseId }])).rows[0]!;
      return (rows ?? []).map((r) => (r.read.receipt === read.receipt ? again : r));
    });

  const reset = () => {
    setRows(null);
    setSaid(null);
  };

  return { rows, busy, said, waiting, clientOpen, saveAllOf, place, placeOnFamily, reset };
}

export type PasteSave = ReturnType<typeof usePasteSave>;
