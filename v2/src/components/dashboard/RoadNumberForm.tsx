"use client";

import { knownReceipt, useFillFromDol, useFillReceiptDates, withDecisionNoted } from "@/lib/myCase/fillFromDol";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowRightIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useMutation } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { FORM_WORDS, ownRoadOfForm, PICKABLE_FORMS, picksFiledAs, uscisFormOf, type PickableForm, type RoadForm } from "@convex/lib/roadNumbers";
import { Button, buttonVariants } from "@/components/ui/button";
import { KeepWhole } from "@/components/ui/keep-whole";
import { StartFromDates } from "./StartFromDates";
import { analytics } from "@/lib/analytics";
import type { Goal } from "@/lib/myCase/goals";
import { cn } from "@/lib/utils";
import { useOpenRoads, withOpenRoads } from "@/hooks/useOpenRoads";
import { useI485jReceiptsOpen } from "@/hooks/useI485jReceiptsOpen";

const INPUT =
  "h-12 w-full min-w-0 border-2 border-input bg-card px-3 font-mono text-base text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2";

/** The forms most receipts are for; the rest wait under "Another form", so the question fits a phone with its button. */
const COMMON_FORMS: ReadonlySet<PickableForm> = new Set<PickableForm>(["I-140", "I-485", "I-485J", "I-765", "I-131", "I-130"]);

/** The form a goal's own hint asks for, where no road of its own names it (ownRoadOfForm). */
const GOAL_FORM: Partial<Record<Goal, PickableForm>> = { niw: "I-140", eb1a: "I-140", family: "I-130", h1b: "I-129" };

/** The forms offered at once, the goal's own first, then the common ones; and the ones a tap further. */
export function formsToOffer(forms: readonly PickableForm[], goal: Goal | null): { first: PickableForm[]; rest: PickableForm[] } {
  const own = forms.filter((f) => goal !== null && (GOAL_FORM[goal] === f || ownRoadOfForm(f) === goal));
  const first = [...own, ...forms.filter((f) => COMMON_FORMS.has(f) && !own.includes(f))];
  return { first, rest: forms.filter((f) => !first.includes(f)) };
}

/**
 * The box that puts any number from a person's own case on their road (convex/myRoad.ts): a PERM case, a wage request
 * or a USCIS receipt. A receipt doesn't say its form, so it asks once, the question between the number and the button.
 * Used on the green card home and in setup, so the same number lands the same way wherever it's typed.
 */
export function RoadNumberForm({
  onAdded,
  submitLabel = "Add to my road",
  initialNumber = "",
  initialForm = null,
  goal = null,
  className,
  onStarted,
  quiet = false,
  offerOpen = false,
  offerDates = true,
}: {
  /** A quieter button (outlined, normal size), where the page already shows the person's cases and adding is secondary. */
  quiet?: boolean;
  /** The way in without a number, under the button; the add box gives it a place of its own. */
  offerDates?: boolean;
  /** Offers the case the number went on, once it's added. */
  offerOpen?: boolean;
  /** Called once a number is on the road, with what was said about it. */
  onAdded?: (message: string) => void;
  submitLabel?: string;
  /** A number brought from a lookup (src/lib/carriedCase.ts), in the box to add or change. */
  initialNumber?: string;
  /** That receipt's form, when the lookup knew it, so the box doesn't ask. Typing a new number drops it. */
  initialForm?: PickableForm | null;
  /** What the person said they're waiting on, when setup just asked: its form is offered first. */
  goal?: Goal | null;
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
  // `plain`: the line over a question, which is no fault of theirs.
  const [said, setSaid] = useState<{ ok: boolean; text: string; plain?: boolean; follow?: string; caseId?: string } | null>(null);
  const [everyForm, setEveryForm] = useState(false);
  const { first, rest } = askFrom ? { first: askFrom, rest: [] } : formsToOffer(forms, goal);
  const asking = askForm || choices !== null;
  // The question appears after the press, so focus goes to it: a phone shows it, and a screen reader reads it.
  const questionRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (asking) questionRef.current?.focus();
  }, [asking, choices]);
  // The fold's button goes once it opens: focus moves to the first form it held.
  const restRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (everyForm) restRef.current?.querySelector("input")?.focus();
  }, [everyForm]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const typed = new FormData(e.currentTarget).get("number");
    const value = (typeof typed === "string" ? typed : number).trim();
    if (!value) {
      setSaid({ ok: false, text: "Type a case or receipt number first." });
      return;
    }
    if ((askForm && !form) || (choices && !pickedCase)) {
      setSaid({ ok: false, text: askForm && !form ? "Pick the form first." : "Pick the case first." });
      questionRef.current?.focus();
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
          text: `USCIS's record shows this receipt is for Form ${known.form}. Your road here doesn't have that form, but you can still follow the receipt, and we'll email you when USCIS changes the status.`,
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
        setSaid({ ok: false, plain: true, text: `USCIS's record shows this receipt is for Form ${uscisFormOf(seen)}. Which one is yours?` });
        return;
      }
      const pick = form ?? (known?.form as PickableForm | undefined) ?? null;
      const r = await add({ number: value, ...(pick ? { form: pick } : {}), ...(pickedCase ? { caseId: pickedCase } : {}) });
      if (r.needs === "case" && r.choices) {
        setChoices(r.choices);
        setSaid({ ok: false, plain: true, text: r.message });
        return;
      }
      if (r.needs === "form") {
        setAskForm(true);
        setSaid({ ok: false, plain: true, text: "We haven't seen this receipt yet. The form is printed on your notice, beside the receipt number." });
        return;
      }
      // A PERM case or wage request fills its step from DOL's record at once (src/lib/myCase/fillFromDol.ts).
      const filled = r.ok && r.caseId ? await fillFromDol(r.caseId, value) : null;
      // An I-129's dates are the H-1B's own; the road's receipt dates fill for the road's forms.
      const dated = r.ok && r.caseId && known && pick && pick !== "I-129" ? await fillReceiptDates(r.caseId, pick as RoadForm, known) : null;
      const text = [withDecisionNoted(r.message, filled), filled, dated].filter(Boolean).join(" ");
      setSaid({ ok: r.ok, text, caseId: r.ok ? r.caseId : undefined });
      if (r.ok) {
        // The waiting side's way of making or filling a case, counted beside the case manager's case_created (no
        // number in the event, only what kind it was).
        analytics.capture("road_number_added", { form: pick ?? (/^[A-Z]-\d/i.test(value) ? "dol" : "receipt"), to_chosen_case: Boolean(pickedCase) });
        setNumber("");
        setAskForm(false);
        setEveryForm(false);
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

  const send = (
    <Button type="submit" size={quiet ? "default" : "lg"} variant={quiet ? "outline" : "default"} loading={busy} className="min-h-11 sm:w-auto">
      {submitLabel}
    </Button>
  );
  /** "Pick the form first." has been answered. */
  const answered = () => setSaid((s) => (s && !s.ok && !s.plain ? null : s));
  const formChoice = (f: PickableForm) => (
    <Pick
      key={f}
      name="road-form"
      value={f}
      on={form === f}
      label={FORM_WORDS[f]}
      onPick={() => {
        setForm(f);
        setPicked(true);
        answered();
      }}
    />
  );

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
            setEveryForm(false);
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
        {asking ? null : send}
      </div>{" "}
      <p
        id={statusId}
        role="status"
        className={cn("mt-2 text-sm", said ? cn("font-semibold", said.ok || said.plain ? "text-foreground" : "text-data-warn-ink") : "sr-only")}
      >
        {said ? <KeepWhole>{said.text}</KeepWhole> : ""}
        {said?.follow ? (
          <>
            {" "}
            <Link href={`/uscis-case-status?receipt=${encodeURIComponent(said.follow)}`} className="link">
              Follow the receipt by email
            </Link>
          </>
        ) : null}
      </p>{" "}
      {askForm ? (
        <fieldset ref={choices ? undefined : questionRef} tabIndex={-1} className="mt-4 outline-none">
          <legend className="text-base font-semibold text-foreground">Which form is the receipt for?</legend>{" "}
          <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
            {first.map(formChoice)}
            {rest.length > 0 && !everyForm ? (
              <button
                type="button"
                onClick={() => setEveryForm(true)}
                className="flex min-h-11 items-center justify-between gap-2 border-2 border-dashed border-input bg-card px-3 text-left text-sm font-semibold hover:border-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              >
                Another form
                <CaretRightIcon aria-hidden="true" weight="bold" className="size-4 shrink-0 text-muted-foreground" />
              </button>
            ) : null}
          </div>
          {rest.length > 0 && everyForm ? (
            <div ref={restRef} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 [&>*]:min-w-0">
              {rest.map(formChoice)}
            </div>
          ) : null}
        </fieldset>
      ) : null}{" "}
      {choices ? (
        <fieldset ref={questionRef} tabIndex={-1} className="mt-4 outline-none">
          <legend className="text-base font-semibold text-foreground">Which case is the number for?</legend>{" "}
          <div className="mt-2 grid grid-cols-1 gap-2 [&>*]:min-w-0">
            {choices.map((c) => (
              <Pick key={c.caseId} name="road-case" value={c.caseId} on={pickedCase === c.caseId} label={c.label} onPick={() => {
                  setPickedCase(c.caseId);
                  answered();
                }} isPrivate />
            ))}
          </div>
        </fieldset>
      ) : null}{" "}
      {asking ? <div className="mt-3 flex flex-col sm:items-start">{send}</div> : null}{" "}
      {offerOpen && said?.caseId ? (
        <p className="mt-3">
          <Link href={`/cases/${said.caseId}`} className={buttonVariants()}>
            Open your case <ArrowRightIcon weight="bold" aria-hidden="true" />
          </Link>
        </p>
      ) : null}{" "}
      {offerDates ? <StartFromDates onStarted={onStarted} /> : null}
    </form>
  );
}

/** One answer to pick: a radio in a row a thumb can hit. `isPrivate`: a case's own name, blurred while a screen is shared. */
function Pick({ name, value, on, label, onPick, isPrivate }: { name: string; value: string; on: boolean; label: string; onPick: () => void; isPrivate?: boolean }) {
  return (
    <label
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-2 border-2 px-3 text-sm font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2",
        on ? "border-primary-text bg-tint" : "border-input bg-card hover:border-foreground",
      )}
    >
      <input type="radio" name={name} value={value} checked={on} onChange={onPick} className="size-4 shrink-0 accent-[var(--primary)]" />{" "}
      <span className="min-w-0" data-private={isPrivate ? true : undefined}>
        <KeepWhole>{label}</KeepWhole>
      </span>
    </label>
  );
}
