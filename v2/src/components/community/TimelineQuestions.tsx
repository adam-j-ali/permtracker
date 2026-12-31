"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import {
} from "@phosphor-icons/react";

import { GREEN_CARD_FIELD_LABELS } from "@/lib/perm";
import { DateInput } from "@/components/forms/DateInput";
import type { BoldPictureName } from "@/lib/boldPictures";
import { ChoiceCard } from "@/components/onboarding/QuestionParts";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { Button } from "@/components/ui/button";
import { choiceVariants } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import {
  APPLICANTS,
  CATEGORIES,
  COUNTRIES,
  DATE_FIELDS,
  FILERS,
  FIGURE_DATES,
  H4_DATES,
  I140_CENTERS,
  I485_CENTERS,
  INTERVIEW_OUTCOMES,
  NVC_DATES,
  BIOMETRICS_OUTCOME_OPEN,
  INTERVIEW_COVERED,
  INTERVIEW_COVERED_OPEN,
  INTERVIEW_FOR,
  INTERVIEW_FOR_OPEN,
  takesInterviewCovered,
  PAPERS_OPEN,
  PAPER_KINDS,
  BIOMETRICS_OUTCOMES,
  CONSULATE_NAMED_AT,
  CONSULATE_OPEN,
  HELD_STATUS_OPEN,
  HELD_STATUSES,
  METRIC_MIN_N,
  PRIORITY_DATE_OPEN,
  takesPriorityDate,
  takesHeldStatus,
  NOID_OPEN,
  NVC_ROW_OPEN,
  NVC_TIMELINE_OPEN,
  PERM_CASE,
  ROUTES,
  WORK_DETAILS,
  WORK_DETAILS_OPEN,
  WORK_FIELDS,
  WORK_SECTORS,
  basisOf,
  stepsFor,
  takesWorkDetails,
  type Basis,
  type FigureDate,
  type TimelineInput,
} from "@/lib/communityTimeline";
import { FIELD_SELECT } from "@/lib/fieldBox";
import { cn } from "@/lib/utils";
import { POST_COUNTRY, postCountry } from "@/lib/consular/postCountries";
import { postNameFromSlug } from "@/lib/consular/postName";
import { HOLD_REASONS } from "@convex/lib/holdReasons";
import { shortDate } from "@convex/lib/months";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";
import { FORM_ASKS, FORM_DATES, FORM_TIMELINES, formDaysProblem, formFields, formTimeline, isListable, openForms, ROUND_WORDS, ROW_NAMES_AT, type FormDateId, type FormTimelineId } from "@convex/lib/formTimeline";
import { AFTER_CARD_OFFICE_OPEN } from "@convex/lib/formTimelineSwitches";
import { ASYLUM_DATES, ASYLUM_OFFICE_CHOICES, ASYLUM_OUTCOMES, asylumOrderProblem } from "@convex/lib/asylumTimeline";

import {
  AccountUpdates,
  BiometricsPick,
  CenterPick,
  Contacts,
  DetailDate,
  H4,
  Hints,
  Papers,
  KEPT,
  OFFICE_OPTIONS as OFFICES,
  PREMIUM_CHOICES,
  Pick,
  RfeFields,
  ShowOnBoard,
  pickPremium,
  pickRoute,
  type Set,
  FigureDates,
  CONSULATE_HINT,
  NVC_HINT,
  HoldReasonPick,
  figureDatesOn,
  InterviewCoveredTick,
  InterviewForPick,
  InterviewNotice,
  interviewAnswered,
  pickInterview,
} from "./TimelineFormFields";
import { CASE_NUMBER_TEXT_MAX } from "@/lib/tidyCaseNumber";

/**
 * The share form, one question a screen, the way the signed-in setup asks (the bar and the choices are its parts,
 * QuestionParts): which road first (a job or family, then where it finishes), then each step of the road in its order
 * (stepsFor), then the country, whose case it is, on an NIW or EB-1 timeline its three details (the field of work,
 * research or industry, who filed), anything else to add, and a last screen to check and save.
 *
 * - A step's filing and its decision share one screen, the filing first: the I-140 (or I-130) filed and approved, the
 *   I-485 filed and the green card approved, and abroad the interview and the visa. The work permit and the travel
 *   document, decided together, share one too. Each day keeps its own "Not yet" and "I don't know".
 * - Every question can be skipped. A skip clears a day already there; a box never touched is never sent, so a skipped
 *   step is left out of the save exactly as a blank box always was.
 * - "Not yet" on a filing hides that step's decision, and on a petition's or the I-485's filing it also skips the steps
 *   that can only come after it, unless one of them already holds an answer.
 * - A decision dated before its filing is refused on its screen, naming both days.
 * - Asylum (where `asylum` offers it) is a road of its own: four days, what the office decided and which office has it.
 *   Nothing else is asked, and there's no choice to be listed.
 * - So is a form shared on its own (where `forms` offers it): its days, whatever else it asks, and the choice to be listed.
 *   These hold the same fields, so changing from one to another starts it empty.
 * - The extras (an RFE, account updates, what the person did, a spouse's H-4) are one screen of choices; each one
 *   picked, or already holding an answer, gets its own screen.
 * - Every screen stays mounted and only the one on view shows, so the form keeps one state and one save. The bar
 *   counts screens. Back is on every screen after the first; Enter moves on (it saves on the last); focus lands on
 *   each screen's question.
 * - A saved timeline, or one filled from a case or an account reading (`review` changing), opens on the last screen,
 *   which lists every answer, each with a way back to the screen that holds it, focused on that answer.
 *
 * What's sent is the same TimelineInput the server checks, field for field (ShareTimelinePayload.test.tsx).
 */

type Field = keyof TimelineInput;
type Gate = "petition" | "i485";
type Said = "not-yet" | "unknown";

/** A step's filing and its decision, asked on one screen, and the words for each day when they're out of order. */
interface Pair {
  filing: Field;
  decision: Field;
  words: readonly [filing: string, decision: string];
}

interface Item {
  key: string;
  /** The fields this screen holds: what keeps a gated screen in, what the summary reads. */
  fields: readonly Field[];
  /** The days asked on this screen, stacked in order. */
  dates?: readonly Field[];
  pair?: Pair;
  /** The steps that must have happened first; "Not yet" on one drops this screen while it holds nothing. */
  after?: readonly Gate[];
  /** The step whose filing (this screen's first field) shuts the later steps when it hasn't happened. */
  gate?: Gate;
}

/** The extras, offered on one screen. `employment`: a family case has no H-4 papers to report. */
const EXTRAS: readonly { key: string; label: string; picture: BoldPictureName; fields: readonly Field[]; employment?: true }[] = [
  {
    key: "rfe",
    label: NOID_OPEN ? "A request for evidence (RFE) or a notice of intent to deny" : "A request for evidence (RFE)",
    picture: "email",
    fields: ["rfeNotice", "rfeForm", "rfeReason", "rfeIssuedOn", "rfeRespondedOn", "rfeOutcome", "moreRfes"],
  },
  { key: "updates", label: "Updates in your USCIS account", picture: "find", fields: ["accountEvents"] },
  { key: "contacts", label: "Something you did to move the case", picture: "bell", fields: ["contacts"] },
  { key: "h4", label: "A spouse's H-4 papers", picture: "family", fields: [...H4_DATES.map((f) => f.id), "h4EadRoute"], employment: true },
  // Asked once the Privacy Policy names them.
  ...(PAPERS_OPEN ? [{ key: "papers", label: "OPT, an I-539 or other papers", picture: "cap" as const, fields: ["papers" as const] }] : []),
];

const BASES: readonly { id: Basis; label: string; note: string; picture: BoldPictureName }[] = [
  { id: "employment", label: "A job", note: "EB-1, EB-2, EB-3 or a national interest waiver", picture: "employer" },
  { id: "family", label: "Family", note: "A spouse, parent, child, brother or sister", picture: "family" },
];
/** The third group, where the form offers it. A case before an immigration judge has no asylum office steps to give. */
const ASYLUM_BASIS = { id: "asylum", label: "Asylum", note: "Form I-589, with a USCIS asylum office", picture: "shield" } as const satisfies (typeof BASES)[number];
/** The forms shared on their own, each a road of its own. */
const FORM_PICTURE: Partial<Record<FormTimelineId, BoldPictureName>> = { i751: "rings", n400: "certificate", tps: "globe", daca: "cap" };
/** The forms with a card of their own; the others are picked from one menu, so the first screen stays short. */
const formBases = (forms: ReturnType<typeof openForms>): typeof BASES =>
  forms.flatMap((f) => (FORM_PICTURE[f.id] ? [{ id: f.id, label: f.label, note: `To ${f.what}`, picture: FORM_PICTURE[f.id]! }] : []));
const otherBases = (forms: ReturnType<typeof openForms>) => forms.filter((f) => !FORM_PICTURE[f.id]);
const NO_FORMS: ReturnType<typeof openForms> = [];
/** Such a form's days that share a screen, where it has them both: the decision, and a TPS work permit filed on its own. */
const FORM_SCREENS: readonly { key: string; dates: readonly FormDateId[] }[] = [
  { key: "afterDecision", dates: ["afterApprovedOn", "afterDeniedOn"] },
  { key: "afterPermit", dates: ["afterPermitFiledOn", "afterPermitApprovedOn"] },
];
const ROUTE_PICTURE: Record<string, BoldPictureName> = { adjustment: "card", consular: "globe" };
const CLASS_HELP = `If your timeline is in the public lists, its row names the visa class only once at least ${ROW_NAMES_AT} listed timelines name it.`;
/** Under each of an NIW or EB-1 timeline's three details: what the Privacy Policy promises about them. */
const DETAIL_HELP = "Optional. It's shown only in totals, never with your dates.";
const APPROVAL_WORDS = ["filing day", "approval day"] as const;

const has = (form: TimelineInput, f: Field): boolean => {
  const v = form[f];
  return v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0);
};

/** Every consulate that issues immigrant visas, by city with its country, in the order a reader looks one up. */
const CONSULATES = Object.keys(POST_COUNTRY)
  .map((id) => ({ id, name: postNameFromSlug(id), country: postCountry(id) }))
  .map(({ id, name, country }) => ({ id, label: country === name ? name : `${name}, ${country}` }))
  .sort((a, b) => a.label.localeCompare(b.label));
const CONSULATE_HELP = `The interview letter names it. Your dates count in that consulate's figures. If your timeline is in the public lists, its row names the consulate only once at least ${CONSULATE_NAMED_AT} listed timelines name it.`;

/** A consulate's 221(g), its reason and the documents sent; the passport and the entry have the screen after the visa. */
const HOLD_FIELDS: readonly Field[] = ["consularAdminProcessingOn", "holdReason", "consularDocumentsSentOn"];
const ARRIVAL_FIELDS: readonly Field[] = ["passportReturnedOn", "usEntryOn"];

/**
 * The extras this road offers: a family case has no H-4 papers, and a denial or an I-130's interview once it's asked. An
 * interview still ahead has the day it was scheduled here; one that was held has it on its own screen.
 */
function extrasFor(route: string, basis: Basis, form: TimelineInput): typeof EXTRAS {
  const figure = figureDatesOn(route, basis);
  const ids = (kind: FigureDate["kind"]) => figure.filter((f) => f.kind === kind).map((f) => f.id);
  return [
    ...EXTRAS.filter((x) => !(x.employment && basis === "family")),
    ...(PRIORITY_DATE_OPEN && takesPriorityDate(form) ? [{ key: "priorityDate", label: "Your priority date", picture: "date" as const, fields: ["priorityDate" as const] }] : []),
    ...(HELD_STATUS_OPEN && takesHeldStatus({ category: form.category, route }) ? [{ key: "heldStatus", label: "The status you hold while you wait", picture: "passport" as const, fields: ["heldStatus" as const] }] : []),
    ...(ids("denial").length ? [{ key: "denial", label: "A denial from USCIS", picture: "email" as const, fields: ids("denial") }] : []),
    ...(ids("interview").length ? [{ key: "i130Interview", label: "An interview on the I-130", picture: "find" as const, fields: ids("interview") }] : []),
    ...(ids("notice").length && !interviewAnswered(form) && form.interview !== "waived"
      ? [{ key: "notice", label: "An interview that's scheduled and still ahead", picture: "interview" as const, fields: ids("notice") }]
      : []),
    ...(ids("consulate").length ? [{ key: "hold", label: "A 221(g) at the consulate", picture: "globe" as const, fields: HOLD_FIELDS }] : []),
  ];
}

/** Short answers drawn as cards; a longer list is a menu. */
const MOST_CARDS = 6;

const questionCls = "block font-heading text-xl font-bold leading-tight sm:text-2xl";
const helpCls = "mt-2 max-w-prose text-base text-muted-foreground";
const followCls = "mt-4 max-w-md";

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
  const abroad = c.route === "consular";
  const items: Item[] = [];
  if (!c.road?.basis) items.push({ key: "basis", fields: [] });
  if (c.basis === "asylum") {
    for (const { id } of ASYLUM_DATES) {
      items.push(id === "asylumDecidedOn" ? { key: "asylumDecision", fields: [id, "asylumOutcome"], dates: [id] } : { key: id, fields: [id], dates: [id] });
    }
    return [...items, { key: "asylumOffice", fields: ["asylumOffice"] }, { key: "share", fields: ["public"] }];
  }
  const shared = formTimeline(c.basis);
  if (shared) {
    const own: readonly FormDateId[] = shared.dates;
    for (const id of own) {
      const together = FORM_SCREENS.find((s) => s.dates.includes(id) && s.dates.every((d) => own.includes(d)));
      if (!together) items.push({ key: id, fields: [id], dates: [id] });
      else if (id === together.dates[0]) items.push({ key: together.key, fields: together.dates, dates: together.dates });
    }
    return [...items, ...shared.asks.map((f) => ({ key: f, fields: [f] })), { key: "share", fields: ["public"] }];
  }
  items.push({ key: "category", fields: ["category"] });
  if (c.askRoute) items.push({ key: "route", fields: ["route"] });
  if (c.askCase) items.push({ key: "caseNumber", fields: [] });
  let after: Gate[] = [];
  for (const { id } of stepsFor(c.route, c.basis)) {
    switch (id) {
      case "i140FiledOn":
      case "i130FiledOn": {
        const decision = id === "i140FiledOn" ? "i140ApprovedOn" : "i130ApprovedOn";
        items.push({
          key: "petition",
          fields: id === "i140FiledOn" ? [id, decision, "i140Center"] : [id, decision],
          dates: [id, decision],
          pair: { filing: id, decision, words: APPROVAL_WORDS },
          gate: "petition",
          after,
        });
        after = [...after, "petition"];
        if (id === "i140FiledOn") items.push({ key: "premium", fields: ["premium", "premiumOn"], after });
        break;
      }
      case "i485FiledOn":
        items.push({
          key: "i485",
          fields: ["i485FiledOn", "i485Center", "greenCardOn", "cardArrivedOn"],
          dates: ["i485FiledOn", "greenCardOn"],
          pair: { filing: "i485FiledOn", decision: "greenCardOn", words: APPROVAL_WORDS },
          gate: "i485",
          after,
        });
        after = [...after, "i485"];
        break;
      case "eadOn":
        items.push({ key: "eadAp", fields: ["eadOn", "apOn"], dates: ["eadOn", "apOn"], after });
        break;
      case "biometricsOn":
        items.push({ key: BIOMETRICS_OUTCOME_OPEN ? "biometrics" : id, fields: BIOMETRICS_OUTCOME_OPEN ? ["biometrics", id] : [id], dates: [id], after });
        break;
      case "interviewOn":
        if (!abroad) items.push({ key: "office", fields: ["fieldOffice", "officeMovedOn"], after });
        // Abroad, the National Visa Center's steps sit between the petition and the interview.
        if (NVC_TIMELINE_OPEN && abroad) for (const n of NVC_DATES) items.push({ key: n.id, fields: [n.id], dates: [n.id], after });
        if (CONSULATE_OPEN && abroad) items.push({ key: "consulate", fields: ["consulate"], after });
        items.push(
          abroad
            ? {
                key: "interview",
                fields: ["interview", "interviewFor", "interviewCovered", "interviewOn", "greenCardOn"],
                pair: { filing: "interviewOn", decision: "greenCardOn", words: ["interview day", "visa day"] },
                after,
              }
            : { key: "interview", fields: ["interview", "interviewFor", "interviewCovered", "interviewOn"], after },
        );
        // Once the visa has its day, the passport and the entry that follow it.
        if (abroad && figureDatesOn(c.route, c.basis).some((f) => f.kind === "consulate") && (has(form, "greenCardOn") || ARRIVAL_FIELDS.some((f) => has(form, f)))) {
          items.push({ key: "arrival", fields: ARRIVAL_FIELDS, dates: ARRIVAL_FIELDS, after });
        }
        break;
      // Asked on their pair's screen.
      case "i140ApprovedOn":
      case "i130ApprovedOn":
      case "apOn":
      case "greenCardOn":
        break;
      default:
        items.push({ key: id, fields: [id], dates: [id], after });
    }
  }
  items.push({ key: "country", fields: ["country"] }, { key: "applicant", fields: ["applicant"] });
  // An NIW or EB-1 timeline's three details, one a screen, each skippable.
  if (WORK_DETAILS_OPEN && takesWorkDetails(form.category)) for (const f of WORK_DETAILS) items.push({ key: f, fields: [f] });
  items.push({ key: "extras", fields: [] });
  for (const x of extrasFor(c.route, c.basis, form)) {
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
  asylum = false,
  forms = NO_FORMS,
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
  /** Offer asylum beside a job and family. */
  asylum?: boolean;
  /** The forms to offer on their own too. */
  forms?: ReturnType<typeof openForms>;
  /** The form's own save (and remove) buttons, on the last screen. */
  finish: ReactNode;
  /** A box shown above the save (the account reader's yes). */
  beforeFinish?: ReactNode;
  /** Changes when a saved or filled-in timeline arrives (open it on the last screen), and goes falsy when it's removed. */
  review?: unknown;
}) {
  const route = form.route === "consular" ? "consular" : "adjustment";
  const offeredBases = [...BASES, ...(asylum ? [ASYLUM_BASIS] : []), ...formBases(forms)];
  const [basisPick, setBasisPick] = useState<Basis | null>(null);
  const [menuPick, setMenuPick] = useState("");
  const basis: Basis = road?.basis ?? basisPick ?? basisOf(form.category);
  const family = basis === "family";
  const sharedForm = formTimeline(basis);
  const [notYet, setNotYet] = useState<ReadonlySet<Gate>>(() => new Set());
  const [extras, setExtras] = useState<Readonly<Record<string, boolean>>>({});
  // Each day's skip as the person gave it, so its chip shows picked and "Not yet" on a filing hides its decision.
  const [said, setSaid] = useState<Readonly<Partial<Record<Field, Said>>>>({});
  const ctx: Context = {
    road,
    basis,
    route,
    // The path question stays while the case hasn't one, or the form holds another (a timeline saved before).
    askRoute: !road?.route || road.route !== route,
    askCase: basis === "employment" && onCaseNumber !== undefined,
    notYet,
    extras,
  };
  const plan = planFor(form, ctx);

  // Where the person is: the screen's key ("" for the first), its place, which a screen leaving the plan keeps, and
  // the answer to put the focus on when the last screen's Change opened it.
  const [pos, setPos] = useState<{ key: string; index: number; focus?: string }>(() => ({ key: review ? "share" : "", index: 0 }));
  const [backTo, setBackTo] = useState(false);
  const [moves, setMoves] = useState(0);
  // A new `review` moves the form in the same render it arrives in (React's "adjust state when a prop changes").
  const [seen, setSeen] = useState(review);
  if (!Object.is(seen, review)) {
    setSeen(review);
    setBackTo(false);
    // The timeline that arrived says its own basis.
    setBasisPick(null);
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
    // The new screen's question (or the answer Change named), so a keyboard or a screen reader carries on there.
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    later(() => {
      const target = pos.focus ? document.getElementById(pos.focus) : screens.current.get(item.key)?.querySelector<HTMLElement>("[data-q]");
      target?.focus({ preventScroll: true });
      const top = root.current?.getBoundingClientRect().top;
      if (top !== undefined && (top < 0 || top > window.innerHeight * 0.5)) root.current?.scrollIntoView?.({ block: "start" });
    });
    // Runs on each move only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moves]);

  const go = (key: string, from: readonly Item[] = plan, focus?: string) => {
    setPos({ key, index: Math.max(0, from.findIndex((p) => p.key === key)), focus });
    setOrderNote(null);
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
  /** A question that opens on its screen (premium's day, the interview's day, the next day of a pair) takes the focus. */
  const focusSoon = (id: string) => {
    const later = typeof requestAnimationFrame === "function" ? requestAnimationFrame : (f: () => void) => setTimeout(f, 0);
    later(() => document.getElementById(id)?.focus());
  };

  const dayOf = (f: Field, from: TimelineInput = form) => (has(from, f) ? (shortDate(from[f] as string) ?? (from[f] as string)) : null);

  // A decision dated before its filing is refused on its screen.
  const [orderNote, setOrderNote] = useState<string | null>(null);
  const outOfOrder = (i: Item): string | null => {
    if (basis === "asylum") {
      const days = Object.fromEntries(ASYLUM_DATES.flatMap(({ id }) => (form[id] ? [[id, form[id]]] : [])));
      const problem = asylumOrderProblem(days);
      return problem && i.fields.includes(problem.field) ? problem.message : null;
    }
    if (sharedForm) {
      const days = Object.fromEntries(FORM_DATES.flatMap(({ id }) => (form[id] ? [[id, form[id]]] : [])));
      const problem = formDaysProblem(days);
      return problem && i.fields.includes(problem.field) ? problem.message : null;
    }
    if (i.key === "interview" && form.interviewOn && form.interviewScheduledOn && form.interviewOn < form.interviewScheduledOn) {
      return `The interview, ${dayOf("interviewOn")}, is before the day you were told of it, ${dayOf("interviewScheduledOn")}. Check both days.`;
    }
    if (!i.pair) return null;
    const { filing, decision, words } = i.pair;
    const a = form[filing] as string | null | undefined;
    const b = form[decision] as string | null | undefined;
    if (!a || !b || b >= a) return null;
    return `The ${words[1]}, ${dayOf(decision)}, is before the ${words[0]}, ${dayOf(filing)}. Check both days.`;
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
    const problem = outOfOrder(item);
    if (problem) {
      setOrderNote(problem);
      return;
    }
    // A form picked from the menu is taken on Next, as a card's is on its click.
    if (item.key === "basis" && menuPick) {
      pickBasis(menuPick as Basis);
      return;
    }
    next();
  };

  /** The days a screen shows now: a decision is hidden while its filing is "Not yet" and it holds nothing. */
  const shownDates = (i: Item, now: TimelineInput, saying: typeof said): Field[] =>
    (i.dates ?? []).filter((d) => !(i.pair && d === i.pair.decision && saying[i.pair.filing] === "not-yet" && !has(now, d)));

  /**
   * A day's "Not yet" or "I don't know": a day already there is cleared, and the focus goes to the screen's next day, or
   * the form moves on. "Not yet" on a petition's or the I-485's filing shuts what follows it.
   */
  const skipDay = (i: Item, field: Field, kind: Said) => {
    const cleared = has(form, field);
    if (cleared) set(field, null);
    // No decision day, no decision.
    if (field === "asylumDecidedOn" && has(form, "asylumOutcome")) set("asylumOutcome", null);
    const now = cleared ? { ...form, [field]: null } : form;
    const saying = { ...said, [field]: kind };
    setSaid(saying);
    setOrderNote(null);
    let flags = notYet;
    if (kind === "not-yet" && i.gate && field === i.fields[0]) {
      flags = new Set(notYet).add(i.gate);
      setNotYet(flags);
    }
    const days = shownDates(i, now, saying);
    const following = days[days.indexOf(field) + 1];
    if (following) focusSoon(`${uid}-${following}`);
    else next(planFor(now, { ...ctx, notYet: flags }));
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

  /** The interview's "Not yet" or "I don't know": the answer and its day are cleared; "Not yet" hides the visa's day. */
  const skipInterview = (i: Item, kind: Said) => {
    for (const f of ["interview", "interviewOn"] as const) if (has(form, f)) set(f, null);
    const saying = { ...said, interviewOn: kind };
    setSaid(saying);
    setOrderNote(null);
    const visa = i.pair?.decision;
    if (visa && !(kind === "not-yet" && !has(form, visa))) focusSoon(`${uid}-${visa}`);
    else next();
  };

  const pickBasis = (b: Basis) => {
    setBasisPick(b);
    setMenuPick("");
    // A category from the other road would be sent under this one's steps.
    const toForm = formTimeline(b) !== undefined;
    if (toForm && form.category !== b) for (const f of formFields()) if (has(form, f)) set(f, null);
    if (b === "asylum" || toForm) set("category", b);
    else if (form.category && basisOf(form.category) !== b) set("category", null);
    next(planFor(form, { ...ctx, basis: b, askCase: b === "employment" && onCaseNumber !== undefined }));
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
  const formName = sharedForm?.form;
  const rounds = Object.entries((sharedForm && ROUND_WORDS[sharedForm.id]) ?? {}).map(([id, label]) => ({ id, label }));
  const dateLabel = (id: string) => (id === "afterFiledOn" && formName ? `${formName} filed` : null) ?? FORM_DATES.find((f) => f.id === id)?.label ?? DATE_FIELDS.find((f) => f.id === id)?.label ?? NVC_DATES.find((f) => f.id === id)?.label ?? FIGURE_DATES.find((f) => f.id === id)?.label ?? ASYLUM_DATES.find((f) => f.id === id)?.label ?? id;

  const choices = (
    key: string,
    question: string,
    options: readonly { id: string; label: string; note?: string; picture?: BoldPictureName }[],
    value: string | null | undefined,
    onPick: (id: string) => void,
    skip: ReactNode,
    help?: ReactNode,
    small = false,
  ) => (
    <div role="group" aria-labelledby={qid(key)}>
      <p id={qid(key)} tabIndex={-1} data-q={small ? undefined : true} className={small ? "text-base font-semibold" : questionCls}>
        <KeepWhole>{question}</KeepWhole>
      </p>{" "}
      {help ? <p className={helpCls}>{help}</p> : null}{" "}
      <div className={cn(small ? "mt-2" : "mt-5", "grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0")}>
        {options.map((o) => (
          <ChoiceCard key={o.id} picture={o.picture} label={o.label} note={o.note} on={value === o.id} onPick={() => onPick(o.id)} />
        ))}
      </div>{" "}
      {skip ? <div className="mt-3 flex flex-wrap gap-2">{skip}</div> : null}
    </div>
  );
  /** A skip. `about`: the id of the day it answers for, read after its name by a screen reader; its skip shows picked. */
  const skipChip = (label: string, onSkip: () => void, on = false, about?: string) => (
    <button type="button" aria-pressed={about ? on : undefined} aria-describedby={about} onClick={onSkip} className={cn(choiceVariants({ on }), "text-base")}>
      {label}
    </button>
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
        className={cn(FIELD_SELECT, "mt-5 max-w-md")}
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

  /** One day: its label above its box, then its own "Not yet" and "I don't know". The first on a screen takes the focus. */
  const dayBlock = (i: Item, field: Field, opts: { big: boolean; first: boolean }) => (
    <div data-day={field}>
      <label id={`${uid}-${field}-label`} htmlFor={`${uid}-${field}`} className={opts.big ? questionCls : "block text-base font-semibold"}>
        {keepWhole(dateLabel(field))}
      </label>{" "}
      {opts.big ? (
        <p id={`${uid}-${field}-hint`} className={helpCls}>
          Only if it has happened. Your notice or your USCIS account has the day.
        </p>
      ) : null}{" "}
      <DateInput
        id={`${uid}-${field}`}
        data-q={opts.first ? true : undefined}
        data-private
        aria-describedby={opts.big ? `${uid}-${field}-hint` : undefined}
        value={(form[field] as string | null | undefined) ?? ""}
        onChange={(e) => {
          set(field, (e.target.value || null) as never);
          if (said[field]) setSaid({ ...said, [field]: undefined });
          setOrderNote(null);
        }}
        className={cn(opts.big ? "mt-5" : "mt-2", "max-w-xs")}
      />{" "}
      <div className="mt-3 flex flex-wrap gap-2">
        {skipChip("Not yet", () => skipDay(i, field, "not-yet"), said[field] === "not-yet", `${uid}-${field}-label`)}{" "}
        {skipChip("I don't know", () => skipDay(i, field, "unknown"), said[field] === "unknown", `${uid}-${field}-label`)}
      </div>
    </div>
  );

  /** A day's second question, under its day once the day is given (or the question already holds an answer). */
  const followUp = (field: Field, of: Field): ReactNode => {
    if (!has(form, of) && !has(form, field)) return null;
    const body =
      field === "i140Center" ? (
        <Pick id={`${uid}-center`} label="Where the I-140 was decided" value={form.i140Center ?? ""} empty="Not sure" options={I140_CENTERS} onChange={(v) => set("i140Center", v || null)} />
      ) : field === "i485Center" ? (
        <CenterPick uid={uid} form={form} set={set} />
      ) : (
        <DetailDate uid={uid} id={field as "cardArrivedOn"} form={form} set={set} />
      );
    return <div className={followCls}>{body}</div>;
  };
  const FOLLOW: Partial<Record<Field, Field>> = { i140ApprovedOn: "i140Center", i485FiledOn: "i485Center", greenCardOn: "cardArrivedOn" };

  const QUESTION: Record<string, string> = {
    petition: `When was your ${family ? "I-130" : "I-140"} filed, and when was it approved?`,
    i485: "When was your I-485 filed, and when was it approved?",
    eadAp: "When were your work permit and travel document approved?",
    afterDecision: "When was it approved or denied?",
    afterPermit: "When was your TPS work permit filed, and when was it approved?",
    arrival: "When did your passport come back, and when did you enter the US?",
  };

  const DAYS_HELP: Partial<Record<string, string>> = {
    arrival: CONSULATE_HINT,
    afterPermit: "If its Form I-765 went in with your I-821, both have the same filing day.",
  };

  const note = orderNote ? (
    <p role="alert" className="mt-4 border-2 border-foreground bg-card p-3 text-base font-semibold">
      {orderNote}
    </p>
  ) : null;

  /** A screen of days: one day under its own question, or a step's days stacked under one. */
  const daysScreen = (i: Item) => {
    const days = shownDates(i, form, said);
    if ((i.dates ?? []).length === 1) {
      return (
        <>
          {dayBlock(i, days[0]!, { big: true, first: true })}{" "}
          {NVC_ROW_OPEN && i.key === NVC_DATES[0].id ? <p className="mt-3 text-sm text-muted-foreground"><KeepWhole>{NVC_HINT}</KeepWhole></p> : null}{" "}
          {item.key === i.key ? note : null}
        </>
      );
    }
    return (
      <div role="group" aria-labelledby={qid(i.key)}>
        <p id={qid(i.key)} className={questionCls}>
          <KeepWhole>{QUESTION[i.key] ?? ""}</KeepWhole>
        </p>{" "}
        <p className={helpCls}><KeepWhole>{`Only the days that have happened. ${DAYS_HELP[i.key] ?? "Your notices or your USCIS account have them."}`}</KeepWhole></p>{" "}
        {days.map((d, n) => (
          <div key={d} className="mt-6">
            {dayBlock(i, d, { big: false, first: n === 0 })}{" "}
            {FOLLOW[d] && !(d === "greenCardOn" && route !== "adjustment") ? followUp(FOLLOW[d]!, d) : null}
          </div>
        ))}{" "}
        {item.key === i.key ? note : null}
      </div>
    );
  };

  function screen(i: Item): ReactNode {
    switch (i.key) {
      case "basis": {
        const others = otherBases(forms);
        const picked = basisPick ?? (form.category ? basisOf(form.category) : null);
        const chosen = menuPick || (others.some((f) => f.id === picked) ? picked! : "");
        return (
          <>
            {choices(
              "basis",
              forms.length > 0 ? "Which case are you sharing?" : asylum ? "What is your case based on?" : "What is your green card based on?",
              offeredBases,
              picked,
              (b) => pickBasis(b as Basis),
              skipChip("Not sure", () => next()),
            )}{" "}
            {others.length > 0 ? (
              <div className="mt-6">
                <label htmlFor={`${uid}-other-form`} className="block text-base font-semibold">
                  Another USCIS form
                </label>{" "}
                <select id={`${uid}-other-form`} className={cn(FIELD_SELECT, "mt-2 w-full min-w-0 max-w-xl truncate")} value={chosen} onChange={(e) => setMenuPick(e.target.value)}>
                  <option value="">Pick a form</option>
                  {others.map((f) => (
                    <option key={f.id} value={f.id}>{`${f.form}, to ${f.what}`}</option>
                  ))}
                </select>
              </div>
            ) : null}
          </>
        );
      }
      case "asylumBiometricsOn":
      case "asylumInterviewOn":
      case "asylumDecision":
        return (
          <>
            {dayBlock(i, i.fields[0]!, { big: true, first: true })}{" "}
            {i.key === "asylumDecision" && (has(form, "asylumDecidedOn") || has(form, "asylumOutcome")) ? (
              <div className="mt-6 border-t-2 border-border pt-4">
                {choices(
                  "asylumOutcome",
                  "What did the asylum office decide?",
                  ASYLUM_OUTCOMES,
                  form.asylumOutcome,
                  (v) => set("asylumOutcome", v),
                  skipChip("Not saying", () => skipChoice("asylumOutcome")),
                  undefined,
                  true,
                )}
              </div>
            ) : null}{" "}
            {item.key === i.key ? note : null}
          </>
        );
      case "afterRound":
        return choices(
          "afterRound",
          basis === "daca" ? "Is this your first DACA request, or a renewal?" : "Is this your first time applying for TPS, or a re-registration?",
          rounds,
          form.afterRound,
          (v) => choose("afterRound", v),
          skipChip("Not saying", () => skipChoice("afterRound")),
        );
      case "afterCountry":
        return menu("afterCountry", "Which country is your TPS for?", FORM_ASKS.afterCountry.choices, "Not saying", "We use it only to say how many months a country's cases take, once enough people have shared. The public list never shows it.");
      case "afterPetition":
      case "afterStatus":
        return menu(i.key, `Which visa is the ${formName} for?`, FORM_ASKS[i.key].choices, "Not saying", CLASS_HELP);
      case "afterPremium":
        return choices("afterPremium", "Did you pay for premium processing?", FORM_ASKS.afterPremium.choices, form.afterPremium, (v) => choose("afterPremium", v), skipChip("Not saying", () => skipChoice("afterPremium")));
      case "afterOffice":
        return menu("afterOffice", `Which USCIS office has the ${formName}?`, OFFICES.map((o) => ({ id: o.code, label: o.label })), "Not sure", `${sharedForm?.dates.some((d) => d === "afterInterviewOn") ? "Your interview notice or a transfer notice names it." : "Your notices from USCIS name it."} ${AFTER_CARD_OFFICE_OPEN ? `If your timeline is in the public lists, its row names the office only once at least ${ROW_NAMES_AT} listed timelines name it.` : "The public list doesn't show it."}`);
      case "asylumOffice":
        return menu("asylumOffice", "Which asylum office has the case?", ASYLUM_OFFICE_CHOICES, "Not sure", "The office's letters to you name it.");
      case "category":
        return categories.length <= MOST_CARDS
          ? choices("category", "Which category?", categories, form.category, (v) => choose("category", v), skipChip("Not saying", () => skipChoice("category")))
          : menu("category", "Category", categories, "Not saying");
      case "route":
        return choices(
          "route",
          `After the ${family ? "I-130" : "I-140"}, where does the case go?`,
          ROUTES.map((r) => ({ ...r, picture: ROUTE_PICTURE[r.id] })),
          route,
          (v) => {
            pickRoute(form, set, v);
            next(planFor({ ...form, route: v }, { ...ctx, route: v === "consular" ? "consular" : "adjustment", askRoute: !road?.route || road.route !== v }));
          },
          skipChip("Not sure yet", () => next()),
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
              maxLength={CASE_NUMBER_TEXT_MAX}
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
            <div className="mt-3">
              {skipChip("I don't have it", () => {
                onCaseNumber?.("");
                setCaseNote(null);
                next();
              })}
            </div>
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
      case "consulate":
        return menu("consulate", "Which post (US embassy or consulate) has the case?", CONSULATES, "Not sure", CONSULATE_HELP);
      case "interview": {
        // Abroad the visa shares the interview's screen; it's hidden while the interview is "Not yet".
        const visa = i.pair?.decision;
        const showVisa = visa && !(said.interviewOn === "not-yet" && !has(form, visa));
        const outcome = choices(
          "interview",
          "The interview",
          INTERVIEW_OUTCOMES,
          form.interview,
          (v) => {
            pickInterview(form, set, v);
            if (said.interviewOn) setSaid({ ...said, interviewOn: undefined });
            if (v === "held") focusSoon(`${uid}-interviewOn`);
            else if (showVisa) focusSoon(`${uid}-${visa}`);
            else next();
          },
          <>
            {skipChip("Not yet", () => skipInterview(i, "not-yet"), said.interviewOn === "not-yet", qid("interview"))}{" "}
            {skipChip("I don't know", () => skipInterview(i, "unknown"), said.interviewOn === "unknown", qid("interview"))}
          </>,
          undefined,
          Boolean(visa),
        );
        const day =
          form.interview === "held" || has(form, "interviewOn") ? (
            <div className="mt-6 max-w-md border-t-2 border-border pt-4">
              <label htmlFor={`${uid}-interviewOn`} className="text-base font-semibold">
                {dateLabel("interviewOn")}
              </label>{" "}
              <DateInput
                id={`${uid}-interviewOn`}
                value={form.interviewOn ?? ""}
                onChange={(e) => {
                  set("interviewOn", e.target.value || null);
                  setOrderNote(null);
                }}
                className="mt-1.5 max-w-xs"
              />{" "}
              <InterviewForPick uid={uid} form={form} set={set} className="mt-4" />{" "}
              <InterviewCoveredTick form={form} set={set} className="mt-4" />{" "}
              <InterviewNotice uid={uid} form={form} set={set} className="mt-4" />
            </div>
          ) : null;
        if (!visa) {
          return (
            <>
              {outcome}
              {day} {item.key === i.key ? note : null}
            </>
          );
        }
        return (
          <div role="group" aria-labelledby={qid("interview-step")}>
            <p id={qid("interview-step")} tabIndex={-1} data-q className={questionCls}>
              When was your interview, and when was the visa issued?
            </p>{" "}
            <div className="mt-5">{outcome}</div>
            {day}{" "}
            {showVisa ? <div className="mt-6">{dayBlock(i, visa, { big: false, first: false })}</div> : null}{" "}
            {item.key === i.key ? note : null}
          </div>
        );
      }
      case "biometrics":
        return (
          <>
            {dayBlock(i, "biometricsOn", { big: true, first: true })}{" "}
            <div className={followCls}>
              <BiometricsPick uid={uid} form={form} set={set} />
            </div>
          </>
        );
      case "country":
        return choices(
          "country",
          "Country of chargeability",
          COUNTRIES,
          form.country,
          (v) => choose("country", v),
          skipChip("Not saying", () => skipChoice("country")),
          "Usually the country you were born in.",
        );
      case "applicant":
        return choices("applicant", "Whose case this is", APPLICANTS, form.applicant, (v) => choose("applicant", v), skipChip("Not saying", () => skipChoice("applicant")));
      case "workField":
        return menu("workField", "Your field of work", WORK_FIELDS, "Not saying", DETAIL_HELP);
      case "workSector":
        return choices(
          "workSector",
          "Your work is mostly",
          WORK_SECTORS,
          form.workSector,
          (v) => choose("workSector", v),
          skipChip("Not saying", () => skipChoice("workSector")),
          DETAIL_HELP,
        );
      case "filedBy":
        return choices("filedBy", "Who filed it", FILERS, form.filedBy, (v) => choose("filedBy", v), skipChip("Not saying", () => skipChoice("filedBy")), DETAIL_HELP);
      case "priorityDate":
        return (
          <div>
            <label htmlFor={`${uid}-priorityDate`} className={questionCls}>
              Your priority date
            </label>{" "}
            <p id={`${uid}-priorityDate-hint`} className={helpCls}>
              <KeepWhole>
                {`Your ${family ? "I-130" : "I-140"} notice has it. It's used only in totals over at least ${METRIC_MIN_N} people, never on your timeline's row.`}
              </KeepWhole>
            </p>{" "}
            <DateInput
              id={`${uid}-priorityDate`}
              data-q
              data-private
              aria-describedby={`${uid}-priorityDate-hint`}
              value={form.priorityDate ?? ""}
              onChange={(e) => set("priorityDate", e.target.value || null)}
              className="mt-5 max-w-xs"
            />
          </div>
        );
      case "heldStatus":
        return menu("heldStatus", "The status you hold while you wait", HELD_STATUSES, "Not saying", `Leave it if yours isn't here. It's used only in totals over at least ${METRIC_MIN_N} people, never on your timeline's row.`);
      case "extras":
        return (
          <div role="group" aria-labelledby={qid("extras")}>
            <p id={qid("extras")} tabIndex={-1} data-q className={questionCls}>
              Anything else to add?
            </p>{" "}
            <p className={helpCls}>Pick any that apply, or none. Each one gets a screen of its own.</p>{" "}
            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              {extrasFor(route, basis, form).map((x) => (
                <ChoiceCard
                  key={x.key}
                  toggle
                  picture={x.picture}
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
              {NOID_OPEN ? "Your request for evidence, or notice of intent to deny" : "Your request for evidence (RFE)"}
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
      case "denial":
      case "i130Interview":
        return (
          <div role="group" aria-labelledby={qid(i.key)}>
            <p id={qid(i.key)} tabIndex={-1} data-q className={questionCls}>
              <KeepWhole>{i.key === "denial" ? "When did USCIS deny it?" : "When was the interview on your I-130?"}</KeepWhole>
            </p>{" "}
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
              <FigureDates uid={uid} form={form} set={set} route={route} basis={basis} kind={i.key === "denial" ? "denial" : "interview"} />
            </div>
          </div>
        );
      case "notice":
        return (
          <div role="group" aria-labelledby={qid("notice")}>
            <p id={qid("notice")} tabIndex={-1} data-q className={questionCls}>
              Your interview that&apos;s still ahead
            </p>{" "}
            <InterviewNotice uid={uid} form={form} set={set} className="mt-5 max-w-md" />
          </div>
        );
      case "hold":
        return (
          <div role="group" aria-labelledby={qid("hold")}>
            <p id={qid("hold")} tabIndex={-1} data-q className={questionCls}>
              Your 221(g) at the consulate
            </p>{" "}
            <p className={helpCls}>The officer&apos;s letter has its day and what it asks for. {CONSULATE_HINT}</p>{" "}
            <div className="mt-6">{dayBlock(i, "consularAdminProcessingOn", { big: false, first: false })}</div>{" "}
            <div className={followCls}>
              <HoldReasonPick uid={uid} form={form} set={set} />
            </div>{" "}
            <div className="mt-6">{dayBlock(i, "consularDocumentsSentOn", { big: false, first: false })}</div>
          </div>
        );
      case "papers":
        return (
          <Titled label="Papers beside your case">
            <Papers uid={uid} form={form} set={set} family={family} />
          </Titled>
        );
      case "share":
        return (
          <div>
            <p id={qid("share")} tabIndex={-1} data-q className={questionCls}>
              Check and save
            </p>{" "}
            <Answers
              rows={plan.flatMap(answersOf)}
              onChange={(key, focus) => {
                setBackTo(true);
                go(key, plan, focus);
              }}
            />{" "}
            <div className="mt-6 space-y-6">
              {basis === "asylum" ? (
                <p className="border-2 border-border bg-background p-4 text-base">
                  <KeepWhole>
                    {"Your asylum timeline is never listed, even without your name, and never shown by itself. It counts only in totals: how " +
                      `long each step took, and how many cases ended each way. ${KEPT}`}
                  </KeepWhole>
                </p>
              ) : sharedForm && !isListable(sharedForm.id) ? (
                <p className="border-2 border-border bg-background p-4 text-base">
                  <KeepWhole>{`Your ${formName} timeline is never listed. It counts only in totals. ${KEPT}`}</KeepWhole>
                </p>
              ) : formName ? (
                <ShowOnBoard form={form} set={set} kept={KEPT} formName={formName} />
              ) : (
                <>
                  <Hints form={form} /> <ShowOnBoard form={form} set={set} kept={KEPT} />
                </>
              )}{" "}
              {beforeFinish}
            </div>
          </div>
        );
      default:
        return daysScreen(i);
    }
  }

  /** A screen's answers for the last screen's list, one row a field, each naming where Change puts the focus. */
  function answersOf(i: Item): Answer[] {
    const label = (list: readonly { id: string; label: string }[], v: unknown) => list.find((o) => o.id === v)?.label ?? null;
    const count = (f: Field, one: string, many: string) => {
      const n = (form[f] as readonly unknown[] | null | undefined)?.length ?? 0;
      return n === 0 ? null : `${n} ${n === 1 ? one : many}`;
    };
    const row = (name: string, answer: string | null | undefined, focus?: string): Answer[] => (answer ? [{ key: i.key, name, answer, focus }] : []);
    const day = (f: Field, name = dateLabel(f)) => row(name, dayOf(f), `${uid}-${f}`);
    switch (i.key) {
      case "basis":
        return row(formName ? "Form" : "Based on", label([...BASES, ASYLUM_BASIS, ...FORM_TIMELINES], basisPick ?? (form.category ? basisOf(form.category) : null)));
      case "asylumDecision":
        return [...day("asylumDecidedOn"), ...row("What the office decided", label(ASYLUM_OUTCOMES, form.asylumOutcome))];
      case "afterRound":
        return row("Kind of filing", label(rounds, form.afterRound));
      case "afterCountry":
        return row("Country your TPS is for", label(FORM_ASKS.afterCountry.choices, form.afterCountry), `${uid}-afterCountry`);
      case "afterPetition":
        return row("Visa class", label(FORM_ASKS.afterPetition.choices, form.afterPetition), `${uid}-afterPetition`);
      case "afterStatus":
        return row("Visa class", label(FORM_ASKS.afterStatus.choices, form.afterStatus), `${uid}-afterStatus`);
      case "afterPremium":
        return row("Premium processing", label(FORM_ASKS.afterPremium.choices, form.afterPremium));
      case "afterOffice":
        return row("USCIS office", OFFICES.find((o) => o.code === form.afterOffice)?.label, `${uid}-afterOffice`);
      case "asylumOffice":
        return row("Asylum office", label(ASYLUM_OFFICE_CHOICES, form.asylumOffice), `${uid}-asylumOffice`);
      case "category":
        return row("Category", label(CATEGORIES, form.category));
      case "route":
        return row("Where the case goes", label(ROUTES, route));
      case "caseNumber":
        return row("PERM case number", caseNumber.trim().toUpperCase() || null);
      case "petition":
        return [
          ...day(i.pair!.filing),
          ...day(i.pair!.decision),
          ...row("Where the I-140 was decided", label(I140_CENTERS, form.i140Center), `${uid}-center`),
        ];
      case "premium":
        return [
          ...row("Premium processing", form.premium === undefined ? null : PREMIUM_CHOICES.find((c) => c.value === form.premium)?.label),
          ...day("premiumOn", "Premium requested"),
        ];
      case "i485":
        return [
          ...day("i485FiledOn"),
          ...row("Service center", label(I485_CENTERS, form.i485Center), `${uid}-i485-center`),
          ...day("greenCardOn", "Green card approved"),
          ...day("cardArrivedOn", "Card arrived"),
        ];
      case "office":
        return [...row("USCIS office", OFFICES.find((o) => o.code === form.fieldOffice)?.label, `${uid}-fieldOffice`), ...day("officeMovedOn", "Moved to the office")];
      case "consulate":
        return row(GREEN_CARD_FIELD_LABELS.consularPost, CONSULATES.find((o) => o.id === form.consulate)?.label, `${uid}-consulate`);
      case "interview":
        return [
          ...row("The interview", label(INTERVIEW_OUTCOMES, form.interview)),
          ...row("Who the interview was for", INTERVIEW_FOR_OPEN ? label(INTERVIEW_FOR, form.interviewFor) : null),
          ...row("What it covered", INTERVIEW_COVERED_OPEN && takesInterviewCovered(form) ? label(INTERVIEW_COVERED, form.interviewCovered) : null),
          ...day("interviewOn"),
          ...(interviewAnswered(form) ? day("interviewScheduledOn") : []),
          ...(i.pair ? day("greenCardOn", "Visa issued") : []),
        ];
      case "biometrics":
        return [...row("How biometrics went", label(BIOMETRICS_OUTCOMES, form.biometrics)), ...day("biometricsOn")];
      case "country":
        return row("Country of chargeability", label(COUNTRIES, form.country));
      case "applicant":
        return row("Whose case this is", label(APPLICANTS, form.applicant));
      case "workField":
        return row("Field of work", label(WORK_FIELDS, form.workField), `${uid}-workField`);
      case "workSector":
        return row("Your work is mostly", label(WORK_SECTORS, form.workSector));
      case "filedBy":
        return row("Who filed it", label(FILERS, form.filedBy));
      case "priorityDate":
        return row("Priority date", dayOf("priorityDate"), `${uid}-priorityDate`);
      case "heldStatus":
        return row("Status you hold", label(HELD_STATUSES, form.heldStatus), `${uid}-heldStatus`);
      case "extras":
      case "share":
        return [];
      case "rfe":
        return row(form.rfeNotice === "noid" ? "Notice of intent to deny" : "RFE", [form.rfeForm ? `On the ${form.rfeForm === "i140" ? "I-140" : "I-485"}` : null, count("moreRfes", "more", "more")].filter(Boolean).join(", "));
      case "updates":
        return row("Account updates", count("accountEvents", "update", "updates"));
      case "contacts":
        return row("What you did", count("contacts", "contact", "contacts"));
      case "h4":
        return row("A spouse's H-4", H4_DATES.map((f) => dayOf(f.id)).filter(Boolean).join(", "));
      case "denial":
      case "notice":
      case "i130Interview":
        return FIGURE_DATES.filter((f) => i.fields.includes(f.id)).flatMap((f) => day(f.id, f.label));
      case "hold":
        return [
          ...day("consularAdminProcessingOn"),
          ...row("Why the 221(g)", label(HOLD_REASONS, form.holdReason), `${uid}-holdReason`),
          ...day("consularDocumentsSentOn"),
        ];
      case "papers":
        return row("Other papers", (form.papers ?? []).flatMap((p) => PAPER_KINDS.find((k) => k.id === p?.kind)?.label ?? []).join(", "));
      default:
        return (i.dates ?? []).flatMap((d) => day(d));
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

interface Answer {
  /** The screen holding the answer. */
  key: string;
  name: string;
  answer: string;
  /** The element Change puts the focus on; the screen's question when none. */
  focus?: string;
}


/** A part that carries its own heading (a fieldset's legend), given the screen's focus point, named so focus reads it. */
function Titled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} tabIndex={-1} data-q>
      {children}
    </div>
  );
}

/** Every answer in order, each with a way back to the screen that holds it. */
function Answers({ rows, onChange }: { rows: readonly Answer[]; onChange: (key: string, focus?: string) => void }) {
  if (rows.length === 0) return null;
  return (
    <ul aria-label="Your answers" className="mt-4 border-t-2 border-border">
      {rows.map((r) => (
        <li key={`${r.key}-${r.name}`} className="flex items-center justify-between gap-3 border-b border-border py-1.5">
          <span className="min-w-0">
            <span className="block text-sm text-muted-foreground">
              <KeepWhole>{r.name}</KeepWhole>
            </span>{" "}
            {/* A case page in the app fills these from the case, so its screen-sharing mask covers them. */}
            <span className="block text-base font-semibold" translate="no" data-private>
              <KeepWhole>{r.answer}</KeepWhole>
            </span>
          </span>{" "}
          <button
            type="button"
            onClick={() => onChange(r.key, r.focus)}
            className="inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Change<span className="sr-only">{` ${r.name}`}</span>
          </button>{" "}
        </li>
      ))}
    </ul>
  );
}
