"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
  AirplaneTiltIcon,
  BriefcaseIcon,
  ChatsCircleIcon,
  FileMagnifyingGlassIcon,
  HouseLineIcon,
  ListBulletsIcon,
  UsersIcon,
  UsersThreeIcon,
} from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { ChoiceCard, ProgressStrip, type ChoiceIcon } from "@/components/onboarding/QuestionParts";
import { Button } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import {
  APPLICANTS,
  CATEGORIES,
  COUNTRIES,
  DATE_FIELDS,
  H4_DATES,
  I140_CENTERS,
  INTERVIEW_OUTCOMES,
  NVC_DATES,
  NVC_TIMELINE_OPEN,
  PERM_CASE,
  ROUTES,
  basisOf,
  stepsFor,
  type Basis,
  type TimelineInput,
} from "@/lib/communityTimeline";
import { cn } from "@/lib/utils";
import { shortDate } from "@convex/lib/months";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";

import {
  AccountUpdates,
  CenterPick,
  Contacts,
  DetailDate,
  H4,
  Hints,
  KEPT,
  OFFICE_OPTIONS as OFFICES,
  PREMIUM_CHOICES,
  Pick,
  RfeFields,
  ShowOnBoard,
  pickPremium,
  pickRoute,
  selectCls,
  type Set,
} from "./TimelineFormFields";

/**
 * The share form, one question a screen, the way the signed-in setup asks (the bar and the choices are its parts,
 * QuestionParts): which road first (a job or family, then where it finishes), then each step's date in the road's
 * order (stepsFor), then the country, whose case it is, anything else to add, and a last screen to check and save.
 *
 * - Every question can be skipped. "Not yet" and "I don't know" move on, clearing a day already there; a box never
 *   touched is never sent, so a skipped step is left out of the save exactly as a blank box always was.
 * - "Not yet" on a petition's filing or on the I-485's skips the steps that can only come after it, unless one of them
 *   already holds an answer.
 * - The extras (an RFE, account updates, what the person did, a spouse's H-4) are one screen of choices; each one
 *   picked, or already holding an answer, gets its own screen.
 * - Every screen stays mounted and only the one on view shows, so the form keeps one state and one save. Back is on
 *   every screen after the first; Enter moves on (it saves on the last); focus lands on each screen's question.
 * - A saved timeline, or one filled from a case or an account reading (`review` changing), opens on the last screen,
 *   which lists the answers, each with a way back to its screen.
 *
 * What's sent is the same TimelineInput the server checks, field for field (ShareTimelinePayload.test.tsx).
 */

type Field = keyof TimelineInput;
type Gate = "petition" | "i485";

interface Item {
  key: string;
  /** The fields this screen holds: what a skip clears, what keeps a gated screen in, what the summary reads. */
  fields: readonly Field[];
  /** The steps that must have happened first; "Not yet" on one drops this screen while it holds nothing. */
  after?: readonly Gate[];
  gate?: Gate;
}

/** The extras, offered on one screen. `employment`: a family case has no H-4 papers to report. */
const EXTRAS: readonly { key: string; label: string; icon: ChoiceIcon; fields: readonly Field[]; employment?: true }[] = [
  {
    key: "rfe",
    label: "A request for evidence (RFE)",
    icon: FileMagnifyingGlassIcon,
    fields: ["rfeForm", "rfeReason", "rfeIssuedOn", "rfeRespondedOn", "rfeOutcome", "moreRfes"],
  },
  { key: "updates", label: "Updates in your USCIS account", icon: ListBulletsIcon, fields: ["accountEvents"] },
  { key: "contacts", label: "Something you did to move the case", icon: ChatsCircleIcon, fields: ["contacts"] },
  { key: "h4", label: "A spouse's H-4 papers", icon: UsersIcon, fields: [...H4_DATES.map((f) => f.id), "h4EadRoute"], employment: true },
];

const BASES: readonly { id: Basis; label: string; note: string; icon: ChoiceIcon }[] = [
  { id: "employment", label: "A job", note: "EB-1, EB-2, EB-3 or a national interest waiver", icon: BriefcaseIcon },
  { id: "family", label: "Family", note: "A spouse, parent, child, brother or sister", icon: UsersThreeIcon },
];
const ROUTE_ICON: Record<string, ChoiceIcon> = { adjustment: HouseLineIcon, consular: AirplaneTiltIcon };

/** A date step's second question, asked on its screen once the step has a day. */
const FOLLOW: Partial<Record<Field, Field>> = { i140ApprovedOn: "i140Center", i485FiledOn: "i485Center", greenCardOn: "cardArrivedOn" };

const has = (form: TimelineInput, f: Field): boolean => {
  const v = form[f];
  return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
};

/** Short answers drawn as cards; a longer list is a menu. */
const MOST_CARDS = 6;

const questionCls = "block font-heading text-xl font-bold leading-tight sm:text-2xl";
const helpCls = "mt-2 max-w-prose text-base text-muted-foreground";

interface Context {
  road: TimelineRoad | null;
  basis: Basis;
  route: "adjustment" | "consular";
  askRoute: boolean;
  askCase: boolean;
  notYet: ReadonlySet<Gate>;
  extras: Readonly<Record<string, boolean>>;
}

/** The screens for a form as it stands, in the road's order. */
function planFor(form: TimelineInput, c: Context): Item[] {
  const family = c.basis === "family";
  const items: Item[] = [];
  if (!c.road?.basis) items.push({ key: "basis", fields: [] });
  items.push({ key: "category", fields: ["category"] });
  if (c.askRoute) items.push({ key: "route", fields: ["route"] });
  if (c.askCase) items.push({ key: "caseNumber", fields: [] });
  let after: Gate[] = [];
  for (const f of stepsFor(c.route, c.basis)) {
    if (f.id === "interviewOn") {
      if (c.route === "adjustment") items.push({ key: "office", fields: ["fieldOffice", "officeMovedOn"], after });
      // Abroad, the National Visa Center's steps sit between the petition and the interview.
      if (NVC_TIMELINE_OPEN && c.route === "consular") for (const n of NVC_DATES) items.push({ key: n.id, fields: [n.id], after });
      items.push({ key: "interview", fields: ["interview", "interviewOn"], after });
      continue;
    }
    const gate: Gate | undefined = f.id === "i140FiledOn" || f.id === "i130FiledOn" ? "petition" : f.id === "i485FiledOn" ? "i485" : undefined;
    const follow = FOLLOW[f.id] === "cardArrivedOn" && c.route !== "adjustment" ? undefined : FOLLOW[f.id];
    items.push({ key: f.id, fields: follow ? [f.id, follow] : [f.id], after, gate });
    if (gate) after = [...after, gate];
    if (f.id === "i140FiledOn") items.push({ key: "premium", fields: ["premium", "premiumOn"], after });
  }
  items.push({ key: "country", fields: ["country"] }, { key: "applicant", fields: ["applicant"] }, { key: "extras", fields: [] });
  for (const x of EXTRAS) {
    if (x.employment && family) continue;
    if (c.extras[x.key] ?? x.fields.some((f) => has(form, f))) items.push({ key: x.key, fields: x.fields });
  }
  items.push({ key: "share", fields: ["public"] });
  // A gate answered "Not yet" while its own day is still blank shuts the screens after it that hold nothing.
  const shut = new Set(items.filter((i) => i.gate && c.notYet.has(i.gate) && !has(form, i.fields[0]!)).map((i) => i.gate!));
  return items.filter((i) => !(i.after?.some((g) => shut.has(g)) && i.fields.every((f) => !has(form, f))));
}

export function TimelineQuestions({
  uid,
  form,
  set,
  caseNumber = "",
  onCaseNumber,
  road = null,
  finish,
  beforeFinish,
  review,
}: {
  uid: string;
  form: TimelineInput;
  set: Set;
  /** The optional PERM case number, as typed. Without `onCaseNumber` (a case's own page) it isn't asked. */
  caseNumber?: string;
  onCaseNumber?: (v: string) => void;
  /** The road the timeline follows, when known: its basis and path take the place of those questions. */
  road?: TimelineRoad | null;
  /** The form's own save (and remove) buttons, on the last screen. */
  finish: ReactNode;
  /** A box shown above the save (the account reader's yes). */
  beforeFinish?: ReactNode;
  /** Changes when a saved or filled-in timeline arrives (open it on the last screen), and goes falsy when it's removed. */
  review?: unknown;
}) {
  const route = form.route === "consular" ? "consular" : "adjustment";
  const [basisPick, setBasisPick] = useState<Basis | null>(null);
  const basis: Basis = road?.basis ?? basisPick ?? basisOf(form.category);
  const family = basis === "family";
  const [notYet, setNotYet] = useState<ReadonlySet<Gate>>(() => new Set());
  const [extras, setExtras] = useState<Readonly<Record<string, boolean>>>({});
  const ctx: Context = {
    road,
    basis,
    route,
    // The path question stays while the case hasn't one, or the form holds another (a timeline saved before).
    askRoute: !road?.route || road.route !== route,
    askCase: !family && onCaseNumber !== undefined,
    notYet,
    extras,
  };
  const plan = planFor(form, ctx);

  // Where the person is: the screen's key ("" for the first) and its place, which a screen leaving the plan keeps.
  const [pos, setPos] = useState<{ key: string; index: number }>(() => ({ key: review ? "share" : "", index: 0 }));
  const [backTo, setBackTo] = useState(false);
  const [moves, setMoves] = useState(0);
  // A new `review` moves the form in the same render it arrives in (React's "adjust state when a prop changes").
  const [seen, setSeen] = useState(review);
  if (!Object.is(seen, review)) {
    setSeen(review);
    setBackTo(false);
    setPos({ key: review ? "share" : "", index: 0 });
  }
  const found = pos.key === "" ? 0 : plan.findIndex((i) => i.key === pos.key);
  const index = found >= 0 ? found : Math.min(pos.index, plan.length - 1);
  const item = plan[index]!;
  const last = plan.length - 1;

  const root = useRef<HTMLDivElement>(null);
  const screens = useRef(new Map<string, HTMLDivElement | null>());
  useEffect(() => {
    if (moves === 0) return;
    // The new screen's question, so a keyboard or a screen reader carries on where the form went.
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    later(() => {
      screens.current.get(item.key)?.querySelector<HTMLElement>("[data-q]")?.focus({ preventScroll: true });
      const top = root.current?.getBoundingClientRect().top;
      if (top !== undefined && (top < 0 || top > window.innerHeight * 0.5)) root.current?.scrollIntoView?.({ block: "start" });
    });
    // Runs on each move only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);

  const go = (key: string, from: readonly Item[] = plan) => {
    setPos({ key, index: Math.max(0, from.findIndex((p) => p.key === key)) });
    setMoves((m) => m + 1);
  };
  const next = (from: readonly Item[] = plan) => {
    if (backTo) {
      setBackTo(false);
      go("share", from);
      return;
    }
    const i = from.findIndex((p) => p.key === item.key);
    go(from[Math.min(i + 1, from.length - 1)]!.key, from);
  };
  const back = () => {
    setBackTo(false);
    go(plan[Math.max(0, index - 1)]!.key);
  };
  /** A second question that opens on its screen (premium's day, the interview's day) takes the focus. */
  const focusSoon = (id: string) => {
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    later(() => document.getElementById(id)?.focus());
  };

  // The case number is checked as it's given, so a mistyped one is fixed on its own screen.
  const [caseNote, setCaseNote] = useState<string | null>(null);
  const caseIsBad = () => {
    const typed = caseNumber.trim().toUpperCase();
    return typed !== "" && !PERM_CASE.test(typed);
  };
  const onward = () => {
    if (item.key === "caseNumber" && caseIsBad()) {
      setCaseNote("That isn't a PERM case number. Leave the box empty if the case has none.");
      return;
    }
    next();
  };

  /** "Not yet" or "I don't know": a day already there is cleared, and "Not yet" on a gate shuts what follows it. */
  const skipDate = (field: Field, gate: Gate | undefined, notYetSaid: boolean) => {
    const cleared = has(form, field);
    if (cleared) set(field, null);
    if (notYetSaid && gate) {
      const flags = new Set(notYet).add(gate);
      setNotYet(flags);
      next(planFor(cleared ? { ...form, [field]: null } : form, { ...ctx, notYet: flags }));
      return;
    }
    next();
  };

  /** A pick that moves on. Picking it again (after Back) moves on too. */
  const choose = (field: Field, value: string) => {
    set(field, value as never);
    next();
  };
  /** "Not saying" and the like: an answer already given is cleared, as the empty choice in a menu always did. */
  const skipChoice = (field: Field) => {
    if (has(form, field)) set(field, null);
    next();
  };

  const pickBasis = (b: Basis) => {
    setBasisPick(b);
    // A category from the other road would be sent under this one's steps.
    if (form.category && basisOf(form.category) !== b) set("category", null);
    next(planFor(form, { ...ctx, basis: b, askCase: b !== "family" && onCaseNumber !== undefined }));
  };

  const toggleExtra = (x: (typeof EXTRAS)[number]) => {
    const on = extras[x.key] ?? x.fields.some((f) => has(form, f));
    // Turning one off takes its answers with it, so nothing off the screens is sent.
    if (on) for (const f of x.fields) if (has(form, f)) set(f, null);
    setExtras({ ...extras, [x.key]: !on });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
    const tag = (e.target as HTMLElement).tagName;
    if (tag === "BUTTON" || tag === "A" || tag === "TEXTAREA") return;
    // On the last screen Enter saves, as in any form.
    if (item.key === "share") return;
    e.preventDefault();
    onward();
  };

  const categories = road?.perm
    ? CATEGORIES.filter((c) => c.perm)
    : road?.basis || basisPick || form.category
      ? CATEGORIES.filter((c) => c.basis === basis)
      : CATEGORIES;

  // ---- The screens ----

  const qid = (key: string) => `${uid}-q-${key}`;

  const choices = (
    key: string,
    question: string,
    options: readonly { id: string; label: string; note?: string; icon?: ChoiceIcon }[],
    value: string | null | undefined,
    onPick: (id: string) => void,
    skip: { label: string; onSkip: () => void } | null,
    help?: ReactNode,
  ) => (
    <div role="group" aria-labelledby={qid(key)}>
      <p id={qid(key)} tabIndex={-1} data-q className={questionCls}>
        <KeepWhole>{question}</KeepWhole>
      </p>{" "}
      {help ? <p className={helpCls}>{help}</p> : null}{" "}
      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        {options.map((o) => (
          <ChoiceCard key={o.id} icon={o.icon} label={o.label} note={o.note} on={value === o.id} onPick={() => onPick(o.id)} />
        ))}
      </div>{" "}
      {skip ? (
        <button type="button" onClick={skip.onSkip} className={cn(choiceVariants({ on: false }), "mt-3 text-base")}>
          {skip.label}
        </button>
      ) : null}
    </div>
  );

  /** A long list as a menu, its question the label. */
  const menu = (field: Field, question: string, options: readonly { id: string; label: string }[], empty: string, help?: ReactNode) => (
    <div>
      <label htmlFor={`${uid}-${field}`} className={questionCls}>
        <KeepWhole>{question}</KeepWhole>
      </label>{" "}
      {help ? (
        <p id={`${uid}-${field}-hint`} className={helpCls}>
          {help}
        </p>
      ) : null}{" "}
      <select
        id={`${uid}-${field}`}
        data-q
        className={cn(selectCls, "mt-5 max-w-md")}
        value={(form[field] as string | null | undefined) ?? ""}
        onChange={(e) => set(field, (e.target.value || null) as never)}
        aria-describedby={help ? `${uid}-${field}-hint` : undefined}
      >
        <option value="">{empty}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );

  const dateAsk = (field: Field, label: string, gate: Gate | undefined, follow?: ReactNode) => (
    <div>
      <label htmlFor={`${uid}-${field}`} className={questionCls}>
        {keepWhole(label)}
      </label>{" "}
      <p id={`${uid}-${field}-hint`} className={helpCls}>
        Only if it has happened. Your notice or your USCIS account has the day.
      </p>{" "}
      <DateInput
        id={`${uid}-${field}`}
        data-q
        aria-describedby={`${uid}-${field}-hint`}
        value={(form[field] as string | null | undefined) ?? ""}
        onChange={(e) => set(field, (e.target.value || null) as never)}
        className="mt-5 max-w-xs"
      />{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => skipDate(field, gate, true)} className={cn(choiceVariants({ on: false }), "text-base")}>
          Not yet
        </button>{" "}
        <button type="button" onClick={() => skipDate(field, gate, false)} className={cn(choiceVariants({ on: false }), "text-base")}>
          I don&apos;t know
        </button>
      </div>{" "}
      {follow ? <div className="mt-6 max-w-md border-t-2 border-border pt-4">{follow}</div> : null}
    </div>
  );

  const dateLabel = (id: string) => DATE_FIELDS.find((f) => f.id === id)?.label ?? NVC_DATES.find((f) => f.id === id)?.label ?? id;

  function screen(i: Item): ReactNode {
    switch (i.key) {
      case "basis":
        return choices(
          "basis",
          "What is your green card based on?",
          BASES,
          basisPick ?? (form.category ? basisOf(form.category) : null),
          (b) => pickBasis(b as Basis),
          { label: "Not sure", onSkip: () => next() },
        );
      case "category":
        return categories.length <= MOST_CARDS
          ? choices("category", "Which category?", categories, form.category, (v) => choose("category", v), {
              label: "Not saying",
              onSkip: () => skipChoice("category"),
            })
          : menu("category", "Category", categories, "Not saying");
      case "route":
        return choices(
          "route",
          `After the ${family ? "I-130" : "I-140"}, where does the case go?`,
          ROUTES.map((r) => ({ ...r, icon: ROUTE_ICON[r.id] })),
          route,
          (v) => {
            pickRoute(form, set, v);
            next(planFor({ ...form, route: v }, { ...ctx, route: v === "consular" ? "consular" : "adjustment", askRoute: !road?.route || road.route !== v }));
          },
          { label: "Not sure yet", onSkip: () => next() },
        );
      case "caseNumber":
        return (
          <div>
            <label htmlFor={`${uid}-case`} className={questionCls}>
              PERM case number, if the case has one
            </label>{" "}
            <p id={`${uid}-case-hint`} className={helpCls}>
              <KeepWhole>{"It lets us add DOL's own PERM dates. It never shows on any page. Leave it empty for EB-1 or a waiver."}</KeepWhole>
            </p>{" "}
            <Input
              id={`${uid}-case`}
              data-q
              value={caseNumber}
              onChange={(e) => {
                onCaseNumber?.(e.target.value);
                setCaseNote(null);
              }}
              placeholder="G-100-25324-425560"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="mt-5 max-w-sm"
              aria-describedby={caseNote ? `${uid}-case-hint ${uid}-case-note` : `${uid}-case-hint`}
            />{" "}
            {caseNote ? (
              <p id={`${uid}-case-note`} role="alert" className="mt-2 text-base font-semibold">
                {caseNote}
              </p>
            ) : null}{" "}
            <button
              type="button"
              onClick={() => {
                onCaseNumber?.("");
                setCaseNote(null);
                next();
              }}
              className={cn(choiceVariants({ on: false }), "mt-3 text-base")}
            >
              I don&apos;t have it
            </button>
          </div>
        );
      case "premium":
        return (
          <>
            {choices(
              "premium",
              "Did the I-140 have premium processing?",
              PREMIUM_CHOICES.map((c) => ({ id: String(c.value), label: c.label })),
              form.premium === undefined ? undefined : String(form.premium),
              (v) => {
                const value = v === "true" ? true : v === "false" ? false : null;
                pickPremium(set, value);
                // Premium asks its day next, on this screen; the other answers move on.
                if (value === true) focusSoon(`${uid}-premiumOn`);
                else next();
              },
              null,
            )}{" "}
            {form.premium === true || has(form, "premiumOn") ? (
              <div className="mt-6 max-w-md border-t-2 border-border pt-4">
                <DetailDate uid={uid} id="premiumOn" form={form} set={set} />
              </div>
            ) : null}
          </>
        );
      case "office":
        return (
          <>
            {menu("fieldOffice", "USCIS office handling the I-485", OFFICES.map((o) => ({ id: o.code, label: o.label })), "Not sure", "Your interview notice or a transfer notice names it.")}{" "}
            {has(form, "fieldOffice") || has(form, "officeMovedOn") ? (
              <div className="mt-6 max-w-md border-t-2 border-border pt-4">
                <DetailDate uid={uid} id="officeMovedOn" form={form} set={set} />
              </div>
            ) : null}
          </>
        );
      case "interview":
        return (
          <>
            {choices(
              "interview",
              "The interview",
              INTERVIEW_OUTCOMES,
              form.interview,
              (v) => {
                set("interview", v);
                if (v === "held") focusSoon(`${uid}-interviewOn`);
                else next();
              },
              { label: "Not yet, or not sure", onSkip: () => skipChoice("interview") },
            )}{" "}
            {form.interview === "held" || has(form, "interviewOn") ? (
              <div className="mt-6 max-w-md border-t-2 border-border pt-4">
                <label htmlFor={`${uid}-interviewOn`} className="text-base font-semibold">
                  {dateLabel("interviewOn")}
                </label>{" "}
                <DateInput
                  id={`${uid}-interviewOn`}
                  value={form.interviewOn ?? ""}
                  onChange={(e) => set("interviewOn", e.target.value || null)}
                  className="mt-1.5 max-w-xs"
                />
              </div>
            ) : null}
          </>
        );
      case "country":
        return choices("country", "Country of chargeability", COUNTRIES, form.country, (v) => choose("country", v), {
          label: "Not saying",
          onSkip: () => skipChoice("country"),
        }, "Usually the country you were born in.");
      case "applicant":
        return choices("applicant", "Whose case this is", APPLICANTS, form.applicant, (v) => choose("applicant", v), {
          label: "Not saying",
          onSkip: () => skipChoice("applicant"),
        });
      case "extras":
        return (
          <div role="group" aria-labelledby={qid("extras")}>
            <p id={qid("extras")} tabIndex={-1} data-q className={questionCls}>
              Anything else to add?
            </p>{" "}
            <p className={helpCls}>Pick any that apply, or none. Each one gets a screen of its own.</p>{" "}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              {EXTRAS.filter((x) => !(x.employment && family)).map((x) => (
                <ChoiceCard
                  key={x.key}
                  toggle
                  icon={x.icon}
                  label={x.label}
                  on={extras[x.key] ?? x.fields.some((f) => has(form, f))}
                  onPick={() => toggleExtra(x)}
                />
              ))}
            </div>
          </div>
        );
      case "rfe":
        return (
          <div role="group" aria-labelledby={qid("rfe")}>
            <p id={qid("rfe")} tabIndex={-1} data-q className={questionCls}>
              Your request for evidence (RFE)
            </p>{" "}
            <RfeFields uid={uid} form={form} set={set} className="mt-5" />
          </div>
        );
      case "updates":
        return (
          <Titled label="Updates in your USCIS account">
            <AccountUpdates uid={uid} form={form} set={set} />
          </Titled>
        );
      case "contacts":
        return (
          <Titled label="What you did to move the case">
            <Contacts uid={uid} form={form} set={set} />
          </Titled>
        );
      case "h4":
        return (
          <Titled label="A spouse's H-4">
            <H4 uid={uid} form={form} set={set} />
          </Titled>
        );
      case "share":
        return (
          <div>
            <p id={qid("share")} tabIndex={-1} data-q className={questionCls}>
              Check and save
            </p>{" "}
            <Answers
              plan={plan}
              answer={answerOf}
              onChange={(key) => {
                setBackTo(true);
                go(key);
              }}
            />{" "}
            <div className="mt-6 space-y-6">
              <Hints form={form} />{" "}
              <ShowOnBoard form={form} set={set} kept={KEPT} />{" "}
              {beforeFinish}
            </div>
          </div>
        );
      default: {
        // A date step of the road, with its second question once it has a day.
        const field = i.fields[0]!;
        const follow = i.fields[1];
        const shown = follow && (has(form, field) || has(form, follow));
        return dateAsk(
          field,
          dateLabel(field),
          i.gate,
          !shown ? undefined : follow === "i140Center" ? (
            <Pick id={`${uid}-center`} label="Where the I-140 was decided" value={form.i140Center ?? ""} empty="Not sure" options={I140_CENTERS} onChange={(v) => set("i140Center", v || null)} />
          ) : follow === "i485Center" ? (
            <CenterPick uid={uid} form={form} set={set} />
          ) : (
            <DetailDate uid={uid} id="cardArrivedOn" form={form} set={set} />
          ),
        );
      }
    }
  }

  /** A screen's name and its answer, for the last screen's list; null while it holds none. */
  function answerOf(i: Item): { name: string; answer: string } | null {
    const label = (list: readonly { id: string; label: string }[], v: unknown) => list.find((o) => o.id === v)?.label ?? null;
    const day = (f: Field) => (has(form, f) ? (shortDate(form[f] as string) ?? (form[f] as string)) : null);
    const join = (...parts: (string | null | undefined)[]) => parts.filter(Boolean).join(", ") || null;
    const count = (f: Field, one: string, many: string) => {
      const n = (form[f] as readonly unknown[] | null | undefined)?.length ?? 0;
      return n === 0 ? null : `${n} ${n === 1 ? one : many}`;
    };
    const named = (name: string, answer: string | null) => (answer ? { name, answer } : null);
    switch (i.key) {
      case "basis":
        return named("Based on", label(BASES, basisPick ?? (form.category ? basisOf(form.category) : null)));
      case "category":
        return named("Category", label(CATEGORIES, form.category));
      case "route":
        return named("Where the case goes", label(ROUTES, route));
      case "caseNumber":
        return named("PERM case number", caseNumber.trim().toUpperCase() || null);
      case "premium":
        return named("Premium processing", join(PREMIUM_CHOICES.find((c) => c.value === form.premium && form.premium !== undefined)?.label, day("premiumOn")));
      case "office":
        return named("USCIS office", join(OFFICES.find((o) => o.code === form.fieldOffice)?.label, day("officeMovedOn") && `moved ${day("officeMovedOn")}`));
      case "interview":
        return named("The interview", join(label(INTERVIEW_OUTCOMES, form.interview), day("interviewOn")));
      case "country":
        return named("Country of chargeability", label(COUNTRIES, form.country));
      case "applicant":
        return named("Whose case this is", label(APPLICANTS, form.applicant));
      case "extras":
      case "share":
        return null;
      case "rfe":
        return named("RFE", join(form.rfeForm ? `on the ${label([{ id: "i140", label: "I-140" }, { id: "i485", label: "I-485" }], form.rfeForm)}` : null, count("moreRfes", "more", "more")));
      case "updates":
        return named("Account updates", count("accountEvents", "update", "updates"));
      case "contacts":
        return named("What you did", count("contacts", "contact", "contacts"));
      case "h4":
        return named("A spouse's H-4", join(...H4_DATES.map((f) => day(f.id))));
      default: {
        const [field, follow] = i.fields;
        const second = follow === "i140Center" ? label(I140_CENTERS, form.i140Center) : follow === "cardArrivedOn" ? day("cardArrivedOn") && `arrived ${day("cardArrivedOn")}` : follow ? (form[follow] as string | null | undefined) : null;
        return named(dateLabel(field!), join(day(field!), second));
      }
    }
  }

  const questions = plan.length - 1;
  const done = index / plan.length;
  const words = index < last ? `Question ${index + 1} of ${questions}` : "Last step";

  return (
    <div ref={root} onKeyDown={onKeyDown} className="scroll-mt-24">
      <ProgressStrip label="Your timeline" share={(index + 0.5) / plan.length} done={done} words={words} valueText={words} />{" "}
      {plan.map((i) => (
        <div
          key={i.key}
          ref={(el) => {
            screens.current.set(i.key, el);
          }}
          hidden={i.key !== item.key}
          className="mt-6"
        >
          {screen(i)}
        </div>
      ))}{" "}
      <div className="mt-8 flex flex-wrap items-center gap-3">
        {index > 0 ? (
          <Button type="button" variant="outline" onClick={back}>
            Back
          </Button>
        ) : null}{" "}
        {item.key === "share" ? (
          finish
        ) : (
          <Button type="button" onClick={onward} className="max-sm:flex-1">
            {backTo ? "Done" : "Next"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** A part that carries its own heading (a fieldset's legend), given the screen's focus point, named so focus reads it. */
function Titled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} tabIndex={-1} data-q>
      {children}
    </div>
  );
}

/** Every answered screen in order, each with a way back to it. */
function Answers({
  plan,
  answer,
  onChange,
}: {
  plan: readonly Item[];
  answer: (i: Item) => { name: string; answer: string } | null;
  onChange: (key: string) => void;
}) {
  const rows = plan.flatMap((i) => {
    const a = answer(i);
    return a ? [{ key: i.key, ...a }] : [];
  });
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Your answers" className="mt-4 border-t-2 border-border">
      {rows.map((r) => (
        <li key={r.key} className="flex items-center justify-between gap-3 border-b border-border py-1.5">
          <span className="min-w-0">
            <span className="block text-sm text-muted-foreground">
              <KeepWhole>{r.name}</KeepWhole>
            </span>{" "}
            <span className="block text-base font-semibold" translate="no">
              <KeepWhole>{r.answer}</KeepWhole>
            </span>
          </span>{" "}
          <button
            type="button"
            onClick={() => onChange(r.key)}
            className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Change<span className="sr-only">{` ${r.name}`}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
