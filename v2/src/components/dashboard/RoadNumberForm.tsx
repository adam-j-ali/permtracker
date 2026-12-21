"use client";

import { knownReceipt, useFillFromDol, useFillReceiptDates, withDecisionNoted } from "@/lib/myCase/fillFromDol";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { roadShownOf, roadUnderWay, type OwnRoadCandidate } from "@convex/lib/ownRoad";
import { FORM_WORDS, ownRoadOfForm, PICKABLE_FORMS, picksFiledAs, uscisFormOf, type PickableForm, type RoadForm } from "@convex/lib/roadNumbers";
import { Button } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";
import { pushWithProgress } from "@/lib/navigationProgress";
import { cn } from "@/lib/utils";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { useI485jReceiptsOpen } from "@/hooks/useI485jReceiptsOpen";

const INPUT =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 font-mono text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/**
 * The box that puts any number from a person's own case on their road (convex/myRoad.ts): a PERM case, a wage request
 * or a USCIS receipt. A receipt doesn't say its form, so it asks once, with the five forms of the road. Used on the
 * green card home and in setup, so the same number lands the same way wherever it's typed.
 */
export function RoadNumberForm({
  onAdded,
  submitLabel = "Add to my road",
  initialNumber = "",
  initialForm = null,
  className,
  onStarted,
  quiet = false,
}: {
  /** A quieter button (outlined, normal size), where the page already shows the person's cases and adding is secondary. */
  quiet?: boolean;
  /** Called once a number is on the road, with what was said about it. */
  onAdded?: (message: string) => void;
  submitLabel?: string;
  /** A number brought from a lookup (src/lib/carriedCase.ts), in the box to add or change. */
  initialNumber?: string;
  /** That receipt's form, when the lookup knew it, so the box doesn't ask. Typing a new number drops it. */
  initialForm?: PickableForm | null;
  className?: string;
  /** After "Start from your dates" makes the road: setup finishes first; elsewhere the case page opens. */
  onStarted?: (caseId: Id<"cases">) => void | Promise<void>;
}): ReactNode {
  const add = useMutation(api.myRoad.add);
  // A road's own form (the I-821, the I-821D, the N-400, an O-1's I-129) is offered only while its road can be kept
  // (convex/lib/roadSwitches.ts), and the I-485's Supplement J only while a case may keep its receipt
  // (convex/lib/i485jReceipts.ts): closed, it's a form we don't follow, as it was.
  const open = useOpenRoads();
  const i485jOpen = useI485jReceiptsOpen();
  const offered: readonly PickableForm[] = i485jOpen ? PICKABLE_FORMS : PICKABLE_FORMS.filter((f) => f !== "I-485J");
  const forms = withOpenRoads(offered, open, ownRoadOfForm);
  const fillFromDol = useFillFromDol();
  const fillReceiptDates = useFillReceiptDates();
  const inputId = useId();
  const statusId = useId();
  const [number, setNumber] = useState(initialNumber);
  const [askForm, setAskForm] = useState(false);
  const [form, setForm] = useState<PickableForm | null>(initialForm);
  // A receipt our records know, or a lookup carried, by a form more than one road files (an I-129: the H-1B's petition
  // or an O-1's; an I-765: the green card's work permit or OPT): only those are offered. A form picked here is never
  // asked again.
  const [askFrom, setAskFrom] = useState<readonly PickableForm[] | null>(null);
  const [picked, setPicked] = useState(false);
  // More than one green card case and a step every road has: which one it goes on (convex/myRoad.ts "case").
  const [choices, setChoices] = useState<{ caseId: Id<"cases">; label: string }[] | null>(null);
  const [pickedCase, setPickedCase] = useState<Id<"cases"> | null>(null);
  const [busy, setBusy] = useState(false);
  // `follow`: a receipt the road can't hold, offered to follow by email instead of turned away.
  const [said, setSaid] = useState<{ ok: boolean; text: string; follow?: string } | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = new FormData(e.currentTarget).get("number");
    const value = (typeof typed === "string" ? typed : number).trim();
    if (!value) {
      setSaid({ ok: false, text: "Type a case or receipt number first." });
      return;
    }
    setBusy(true);
    try {
      // A receipt our records already know is placed by USCIS's own form, never asked (src/app/api/my-road/receipt).
      const known = !form ? await knownReceipt(value) : null;
      if (known && known.form && !offered.includes(known.form as PickableForm)) {
        // Never turned away: a form the road doesn't hold can still be followed by email from its lookup.
        setSaid({
          ok: false,
          text: `USCIS's record shows this receipt is for Form ${known.form}. Your road here doesn't hold that form, but you can still follow the receipt, and we'll email you when USCIS moves it.`,
          follow: value,
        });
        return;
      }
      const seen = picked ? null : (form ?? known?.form ?? null);
      const variants = seen ? withOpenRoads(picksFiledAs(uscisFormOf(seen)), open, ownRoadOfForm) : [];
      if (seen && variants.length > 1) {
        setAskFrom(variants);
        setAskForm(true);
        setForm(null);
        setSaid({ ok: false, text: `USCIS's record shows this receipt is for Form ${uscisFormOf(seen)}. Which one is it?` });
        return;
      }
      const pick = form ?? (known?.form as PickableForm | undefined) ?? null;
      const r = await add({ number: value, ...(pick ? { form: pick } : {}), ...(pickedCase ? { caseId: pickedCase } : {}) });
      if (r.needs === "case" && r.choices) {
        setChoices(r.choices);
        setSaid({ ok: false, text: r.message });
        return;
      }
      if (r.needs === "form") {
        setAskForm(true);
        setSaid({ ok: false, text: "We haven't seen this receipt yet. Which form is it for? It's printed on your notice, beside the receipt number." });
        return;
      }
      // A PERM case or wage request fills its step from DOL's record at once (src/lib/myCase/fillFromDol.ts).
      const filled = r.ok && r.caseId ? await fillFromDol(r.caseId, value) : null;
      // An I-129's dates are the H-1B's own; the road's receipt dates fill for the road's forms.
      const dated = r.ok && r.caseId && known && pick && pick !== "I-129" ? await fillReceiptDates(r.caseId, pick as RoadForm, known) : null;
      const text = [withDecisionNoted(r.message, filled), filled, dated].filter(Boolean).join(" ");
      setSaid({ ok: r.ok, text });
      if (r.ok) {
        // The waiting side's way of making or filling a case, counted beside the case manager's case_created (no
        // number in the event, only what kind it was).
        analytics.capture("road_number_added", { form: pick ?? (/^[A-Z]-\d/i.test(value) ? "dol" : "receipt"), to_chosen_case: Boolean(pickedCase) });
        setNumber("");
        setAskForm(false);
        setAskFrom(null);
        setPicked(false);
        setForm(null);
        setChoices(null);
        setPickedCase(null);
        onAdded?.(text);
      }
    } catch {
      setSaid({ ok: false, text: "That couldn't be added just now. Try again in a minute." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className={className} aria-label="Add a case number to your road">
      <label htmlFor={inputId} className="block text-sm font-semibold text-foreground">
        Case or receipt number
      </label>{" "}
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <input
          id={inputId}
          name="number"
          data-private
          value={number}
          onChange={(e) => {
            setNumber(e.target.value);
            setAskForm(false);
            setAskFrom(null);
            setPicked(false);
            setForm(null);
            setChoices(null);
            setPickedCase(null);
          }}
          placeholder="G-100-… or IOE…"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={64}
          aria-describedby={statusId}
          className={cn(INPUT, "sm:flex-1")}
        />{" "}
        <Button type="submit" size={quiet ? "default" : "lg"} variant={quiet ? "outline" : "default"} loading={busy} className="min-h-11 sm:w-auto">
          {submitLabel}
        </Button>
      </div>{" "}
      {askForm ? (
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-foreground">Which form is it for?</legend>{" "}
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
            {(askFrom ?? forms).map((f) => (
              <label
                key={f}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 border-2 px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                  form === f ? "border-primary-text bg-tint" : "border-input bg-card hover:border-foreground",
                )}
              >
                <input
                  type="radio"
                  name="road-form"
                  value={f}
                  checked={form === f}
                  onChange={() => {
                    setForm(f);
                    setPicked(true);
                  }}
                  className="size-4 shrink-0 accent-[var(--primary)]"
                />{" "}
                <KeepWhole>{FORM_WORDS[f]}</KeepWhole>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}{" "}
      {choices ? (
        <fieldset className="mt-3">
          <legend className="text-sm font-semibold text-foreground">Which case is it for?</legend>{" "}
          <div className="mt-2 grid grid-cols-1 gap-2 [&>*]:min-w-0">
            {choices.map((c) => (
              <label
                key={c.caseId}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 border-2 px-3 text-sm font-semibold focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2",
                  pickedCase === c.caseId ? "border-primary-text bg-tint" : "border-input bg-card hover:border-foreground",
                )}
              >
                <input
                  type="radio"
                  name="road-case"
                  value={c.caseId}
                  checked={pickedCase === c.caseId}
                  onChange={() => setPickedCase(c.caseId)}
                  className="size-4 shrink-0 accent-[var(--primary)]"
                />{" "}
                <KeepWhole>{c.label}</KeepWhole>
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}{" "}
      <p
        id={statusId}
        role="status"
        className={cn("mt-2 text-sm", said ? (said.ok ? "font-semibold text-foreground" : "font-semibold text-data-warn-ink") : "sr-only")}
      >
        {said?.text ?? ""}
        {said?.follow ? (
          <>
            {" "}
            <Link href={`/uscis-case-status?receipt=${encodeURIComponent(said.follow)}`} className="link">
              Follow it by email
            </Link>
          </>
        ) : null}
      </p>{" "}
      <StartFromDates onStarted={onStarted} />
    </form>
  );
}

type Whose = "own" | "spouse" | "child";

const WHOSE_CHOICES: readonly { whose: Whose; label: string }[] = [
  { whose: "own", label: "A new case of my own" },
  { whose: "spouse", label: "My spouse’s case" },
  { whose: "child", label: "My child’s case" },
];

/**
 * No number to hand: the road is made empty and its own page opens, where the filing dates, the employer and the
 * category stand in for the number until it's found (convex/myRoad.ts `start`). Once the person's road is under way
 * (roadUnderWay), it asks whose dates they are first: a new case of their own, a spouse's or a child's (linked to the
 * road), or the case they already have. It never sends them back to that case without asking.
 */
function StartFromDates({ onStarted }: { onStarted?: (caseId: Id<"cases">) => void | Promise<void> }) {
  const start = useMutation(api.myRoad.start);
  const cases = useQuery(api.cases.list, {});
  const router = useRouter();
  const legendId = useId();
  const [busy, setBusy] = useState<Whose | "road" | null>(null);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState(false);
  const road = cases ? roadShownOf(cases as unknown as (OwnRoadCandidate & { _id: Id<"cases"> })[]) : null;
  const underWay = road !== null && roadUnderWay(road);

  const go = async (whose: Whose | null) => {
    setBusy(whose ?? "road");
    setFailed(false);
    try {
      const { caseId } = await start(
        whose === null ? {} : whose === "own" ? { whose } : { whose, ...(road ? { mainCaseId: road._id } : {}) },
      );
      analytics.capture("road_started_from_dates", whose === null ? {} : { whose });
      if (onStarted) await onStarted(caseId);
      else pushWithProgress(router, `/cases/${caseId}`);
    } catch {
      setFailed(true);
      setBusy(null);
    }
  };

  return (
    <div className="mt-3 text-base">
      <p>
        No number?{" "}
        <button
          type="button"
          disabled={busy !== null}
          aria-busy={busy === "road"}
          aria-expanded={underWay ? asking : undefined}
          onClick={() => (underWay ? setAsking(true) : void go(null))}
          className="link inline-flex min-h-11 items-center font-semibold"
        >
          {busy === "road" ? "Opening your case" : "Start from your dates"}
        </button>
      </p>{" "}
      {underWay && asking && road ? (
        <div role="group" aria-labelledby={legendId} className="mt-2">
          <p id={legendId} className="text-sm font-semibold text-foreground">
            You already have a case. Whose dates are these?
          </p>{" "}
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
            {WHOSE_CHOICES.map((c) => (
              <button
                key={c.whose}
                type="button"
                disabled={busy !== null}
                aria-busy={busy === c.whose}
                onClick={() => void go(c.whose)}
                className="flex min-h-11 items-center border-2 border-input bg-card px-3 text-left text-sm font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-60"
              >
                {busy === c.whose ? "Starting that case" : c.label}
              </button>
            ))}{" "}
            <Link
              href={`/cases/${road._id}`}
              className="flex min-h-11 items-center border-2 border-input bg-card px-3 text-sm font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              The case I already have
            </Link>
          </div>
        </div>
      ) : null}{" "}
      {failed ? <p className="text-sm font-semibold text-data-warn-ink">That didn&apos;t open just now. Try again in a minute.</p> : null}
    </div>
  );
}
