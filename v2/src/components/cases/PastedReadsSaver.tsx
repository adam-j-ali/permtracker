"use client";

/**
 * The account reader's Save to my case, finished in the app: what the person pasted on the public reader waits in this
 * tab (lib/uscis/pastedCarry.ts) until they say yes here, signed in, so it comes through a sign-up, an emailed code or
 * a Google sign-in. Each receipt's updates go to the case that holds it (convex/uscisAccountReads.ts savePaste). One no
 * case holds is added to a waiting person's own road the way any receipt is (convex/myRoad.ts), asking first when its
 * form files more than one kind of case, or put on the case a case manager picks. A form no road has a step for stays
 * saved to the account, followed by email. The list says where each one went.
 */
import { useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useState } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { ownRoadOfForm, picksFiledAs, uscisFormOf } from "@convex/lib/roadNumbers";
import { MAX_READS, maskedReceipt } from "@convex/lib/uscisAccountReads";
import { PasteCasePicker } from "@/components/cases/PasteCasePicker";
import { RoadNumberForm } from "@/components/dashboard/RoadNumberForm";
import { useOnboardingOptional } from "@/components/onboarding/OnboardingProvider";
import { Button } from "@/components/ui/button";
import { keepWhole } from "@/components/ui/keep-whole";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { carriedReceipt } from "@/lib/carriedCase";
import type { PastedRead } from "@/lib/uscis/accountReader";
import { carriedPasted, carryPasted, dropPasted } from "@/lib/uscis/pastedCarry";
import { officeByCode, theOffice } from "@/lib/uscisOffices";

/** What a save does with the office a pasted I-485 receipt detail names, in words; null when it carries none. */
function officeLine(reads: readonly PastedRead[]): string | null {
  const place = reads.flatMap((r) => (r.form === "I-485" && r.office ? (officeByCode(r.office) ?? []) : []))[0];
  return place
    ? `Your USCIS account puts ${reads.length > 1 ? "an" : "your"} I-485 at ${theOffice(place)}. Saving fills in the field office on the case that holds that receipt, unless one is entered there.`
    : null;
}

type Refused = "sample" | "form" | "taken";
interface Row {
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
const noStep = (r: PastedRead): boolean => r.form !== null && carriedReceipt(r.receipt, r.form) === null;

const nameOf = (r: PastedRead): string => `${r.form ?? "A case"}, receipt ${maskedReceipt(r.receipt)}`;

export function PastedReadsSaver() {
  const onboarding = useOnboardingOptional();
  const waiting = onboarding?.side === "waiting";
  const open = useQuery(api.uscisAccountReads.pasteSaveIsOpen);
  const clientOpen = useQuery(api.uscisAccountReads.pasteClientIsOpen) === true;
  const save = useMutation(api.uscisAccountReads.savePaste);
  const add = useMutation(api.myRoad.add);
  const start = useMutation(api.myRoad.start);
  const roads = useOpenRoads();
  const [reads, setReads] = useState<PastedRead[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  useEffect(() => setReads(carriedPasted()), []);

  /** Save these, at most MAX_READS a call, and say where each went. */
  async function saveAll(list: readonly PastedRead[], on: { receipt: string; caseId: Id<"cases"> }[] = []): Promise<{ rows: Row[]; message: string }> {
    const out: Row[] = [];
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

  /** Keep in this tab only what still has no case, so a reload asks about those alone. */
  function settle(next: Row[]) {
    const left = next.filter((r) => r.caseId === null && !noStep(r.read)).map((r) => r.read);
    if (left.length > 0) carryPasted(left);
    else dropPasted();
    setRows(next);
  }

  async function run(work: () => Promise<Row[]>) {
    setBusy(true);
    setSaid(null);
    try {
      settle(await work());
    } catch (e) {
      setSaid(e instanceof Error && e.message && !/server error|\[CONVEX/i.test(e.message) ? e.message : "That didn't save. What you pasted is still here: try again.");
    } finally {
      setBusy(false);
    }
  }

  const saveCarried = () =>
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

  // The setup wizard asks for a number itself; this waits under it.
  if (onboarding?.showWizard) return null;

  if (rows) {
    const left = rows.filter((r) => r.caseId === null && !noStep(r.read)).length;
    const onCases = rows.every((r) => r.caseId !== null);
    return (
      <section aria-labelledby="pasted-saved" className="mb-6 border-2 border-foreground bg-card p-5" aria-live="polite" data-private>
        <h2 id="pasted-saved" className="font-heading text-lg font-bold">
          {left === 0 ? (!onCases ? "Saved" : rows.length === 1 ? "Saved to your case" : `Saved, all ${rows.length} on their cases`) : `${left === 1 ? "One receipt needs" : `${left} receipts need`} a case`}
        </h2>{" "}
        {said ? <p role="alert" className="mt-2 border-l-4 border-data-warn pl-3 text-base">{said}</p> : null}{" "}
        <ul className="mt-3 divide-y-2 divide-border">
          {rows.map((r) => (
            <li key={r.read.receipt} className="py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                <span className="text-base font-semibold">{keepWhole(nameOf(r.read))}</span>{" "}
                {r.caseId ? (
                  <Link href={`/cases/${r.caseId}`} className="link inline-flex min-h-11 items-center text-base">
                    See it on the case
                  </Link>
                ) : null}
              </div>{" "}
              {r.caseId ? null : noStep(r.read) ? (
                <p className="mt-1 text-base text-soft">
                  {keepWhole(`Saved to your account. No case here has a step for Form ${r.read.form}, so we follow this receipt by email instead.`)}{" "}
                  <Link href="/settings?tab=uscis-account" className="link">
                    See what you saved
                  </Link>
                </p>
              ) : (
                <>
                  <p className="mt-1 text-base text-soft">{r.note ?? "None of your cases holds this receipt yet."}</p>{" "}
                  {waiting && r.clash ? (
                    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                      {clientOpen ? (
                        <>
                          <Button variant="outline" disabled={busy} onClick={() => void placeOnFamily(r.read, "spouse")}>
                            It&apos;s my spouse&apos;s
                          </Button>{" "}
                          <Button variant="outline" disabled={busy} onClick={() => void placeOnFamily(r.read, "child")}>
                            It&apos;s my child&apos;s
                          </Button>{" "}
                        </>
                      ) : null}
                      <Link href="/cases" className="link inline-flex min-h-11 items-center text-base">
                        Open your case
                      </Link>
                    </div>
                  ) : waiting ? (
                    <RoadNumberForm
                      initialNumber={r.read.receipt}
                      initialForm={carriedReceipt(r.read.receipt, r.read.form)?.form ?? null}
                      className="mt-3"
                      quiet
                      onAdded={() => void place(r.read)}
                    />
                  ) : clientOpen ? (
                    <PasteCasePicker form={r.read.form} busy={busy} onPick={(caseId) => void place(r.read, caseId)} />
                  ) : (
                    <p className="mt-1 text-base text-soft">
                      Put the receipt number on its case, then press{" "}
                      <button type="button" className="link font-semibold" disabled={busy} onClick={() => void place(r.read)}>
                        Save again
                      </button>
                      .
                    </p>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  if (reads.length === 0 || open !== true) return null;
  const updates = reads.reduce((n, r) => n + r.updates.length, 0);
  const receipts = `${reads.length} ${reads.length === 1 ? "receipt" : "receipts"}`;
  const office = officeLine(reads);

  return (
    <section aria-labelledby="pasted-save" className="mb-6 border-2 border-border bg-card p-5 shadow-hard">
      <h2 id="pasted-save" className="font-heading text-lg font-bold">
        Save what you pasted to your case?
      </h2>{" "}
      {updates > 0 || !office ? (
        <p className="mt-2 text-base text-soft">
          {`${updates} ${updates === 1 ? "update" : "updates"} from ${receipts}: each one's day, form and code, with its receipt number, saved to the case that holds it, as if you had typed them in.${waiting ? " If none does yet, it's added to your road." : ""}`}
        </p>
      ) : null}{" "}
      {office ? (
        <p className="mt-2 text-base text-soft" data-private>
          {keepWhole(office)}
        </p>
      ) : null}{" "}
      {said ? <p role="alert" className="mt-3 border-l-4 border-data-warn pl-3 text-base">{said}</p> : null}{" "}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button loading={busy} loadingText="Saving..." onClick={() => void saveCarried()}>
          Save to my case
        </Button>{" "}
        <Button
          variant="outline"
          onClick={() => {
            dropPasted();
            setReads([]);
          }}
        >
          Not now
        </Button>
      </div>
    </section>
  );
}
