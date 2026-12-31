"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { IntentLink } from "@/components/ui/intent-link";
import { PlusIcon, XIcon, CaretDownIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_CODES,
  CATEGORIES,
  COUNTRIES,
  DATE_FIELDS,
  basisOf,
  type Basis,
  stepsFor,
  EVENT_FORMS,
  I140_CENTERS,
  APPLICANTS,
  CONTACT_KINDS,
  DENIED_DATES_OPEN,
  DETAIL_DATES,
  FIGURE_DATES,
  figureDates,
  figureDatesFor,
  CONSULATE_STEPS_OPEN,
  I130_INTERVIEW_OPEN,
  INTERVIEW_SCHEDULED_OPEN,
  H4_DATES,
  H4_EAD_ROUTES,
  I485_CENTERS,
  INTERVIEW_COVERED,
  INTERVIEW_COVERED_OPEN,
  INTERVIEW_FOR,
  INTERVIEW_FOR_OPEN,
  takesInterviewCovered,
  INTERVIEW_OUTCOMES,
  MAX_CONTACTS,
  MAX_MORE_RFES,
  MAX_ACCOUNT_EVENTS,
  NVC_DATES,
  BIOMETRICS_OUTCOME_OPEN,
  MORE_PAPERS_OPEN,
  STATUS_PAPERS_OPEN,
  PAPERS_OPEN,
  PAPER_KINDS,
  paperKindsFor,
  paperSlot,
  BIOMETRICS_OUTCOMES,
  NOID_OPEN,
  NVC_ROW_OPEN,
  NVC_TIMELINE_OPEN,
  RFE_DAYS_OPEN,
  RFE_NOTICES,
  RFE_FORMS,
  RFE_OUTCOMES,
  RFE_REASONS,
  ROUTES,
  type DateFieldId,
  type TimelineInput,
  formHints,
  isListedCode,
  CONSULATE_NAMED_AT,
  CONSULATE_OPEN,
  tellsNvcRow,
} from "@/lib/communityTimeline";
import { formTimeline, ROW_NAMES_AT, tellsFormOffice } from "@convex/lib/formTimeline";
import { USCIS_OFFICES, isCenter, officePlace } from "@/lib/uscisOffices";
import { NOT_LISTED, SOURCE_WORDS, accountCode } from "@/lib/uscis/accountCodes";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { HOLD_REASONS } from "@convex/lib/holdReasons";
import { LISTED_SEARCH_TEXT_LIVE } from "@convex/lib/listedSearchText";
import { IOE_SYSTEM } from "@convex/lib/receiptWords";
import type { TimelineRoad } from "@convex/lib/timelineShareRoads";
import { FIELD_BOX } from "@/lib/fieldBox";
import { CASE_NUMBER_TEXT_MAX } from "@/lib/tidyCaseNumber";

/**
 * The boxes of a shared timeline, ONE field list: each part here (a date, a pick, the account updates, the RFEs, a
 * spouse's H-4, the box for the public lists) is what the share form asks with. The share form (ShareTimeline) asks
 * them one question a screen (TimelineQuestions); `TimelineFormFields` lays every box out at once.
 *
 * Every box is a date or a pick from a fixed list (convex/lib/communityTimeline.ts); there's no free text.
 * - The I-485's own boxes come first (the office, the filing, biometrics, the interview, the green card), with the
 *   rest behind one fold. A PERM case number is optional there.
 * - A known road (`road`, convex/lib/timelineShareRoads.ts) shows that road alone: a case abroad never sees an I-485
 *   box, a family case never an I-140. A PERM case's road (`road.perm`) offers only the PERM categories and asks every
 *   date up front.
 */

export type Set = <K extends keyof TimelineInput>(k: K, v: TimelineInput[K]) => void;

export const selectCls =
  `mt-1.5 block w-full ${FIELD_BOX}`;
// Two columns, and a last field left alone in its row spans both, so no row ends half way across. It goes on
// a box inside a fieldset, never the fieldset: as a grid, Safari kept its title at the wider width once the page narrowed.
const gridCls = "grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0 sm:[&>:last-child:nth-child(odd)]:col-span-2";
const legendCls = "mb-2 text-base font-semibold";
const foldCls =
  "flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden";

/** The offices, field offices by place first and the centers after, as the picker lists them. */
export const OFFICE_OPTIONS = [...USCIS_OFFICES]
  .sort((a, b) => Number(isCenter(a)) - Number(isCenter(b)) || officePlace(a).localeCompare(officePlace(b)))
  .map((o) => ({ code: o.code, label: officePlace(o) }));

/** The I-485's own dates, in the order the short form asks for them. */
const I485_FIRST: readonly DateFieldId[] = ["i485FiledOn", "biometricsOn", "interviewOn", "greenCardOn"];

export function Pick({
  id,
  label,
  value,
  empty,
  options,
  onChange,
  className,
}: {
  id: string;
  label: string;
  value: string;
  /** The first option's words, for "no answer"; omit when one must be picked. */
  empty?: string;
  options: readonly { id: string; label: string }[];
  onChange: (v: string) => void;
  className?: string;
}) {
  return (
    <div className={className}>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} className={selectCls} value={value} onChange={(e) => onChange(e.target.value)}>
        {empty !== undefined ? <option value="">{empty}</option> : null}
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function Dates({ uid, ids, form, set }: { uid: string; ids: readonly DateFieldId[]; form: TimelineInput; set: Set }) {
  return (
    <>
      {DATE_FIELDS.filter((f) => ids.includes(f.id)).map((f) => (
        <Fragment key={f.id}>
          {" "}
          <div>
            <Label htmlFor={`${uid}-${f.id}`}>{keepWhole(f.label)}</Label>
            <DateInput
              id={`${uid}-${f.id}`}
              value={(form[f.id] as string | null | undefined) ?? ""}
              onChange={(e) => set(f.id, e.target.value || null)}
              className="mt-1.5"
            />
          </div>
        </Fragment>
      ))}
    </>
  );
}

/** The National Visa Center's steps on a case finishing abroad (NVC_DATES), in State's order, drawn like the other dates. */
function NvcDates({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <>
      {NVC_DATES.map((f) => (
        <Fragment key={f.id}>
          {" "}
          <div>
            <Label htmlFor={`${uid}-${f.id}`}>{keepWhole(f.label)}</Label>
            <DateInput id={`${uid}-${f.id}`} value={form[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value || null)} className="mt-1.5" />
          </div>
        </Fragment>
      ))}
      {NVC_ROW_OPEN ? <p className="text-sm text-muted-foreground sm:col-span-2">{NVC_HINT}</p> : null}
    </>
  );
}

/** A consular timeline's own steps after its petition: the interview and the visa. The National Visa Center's go before them. */
const ABROAD_LAST: readonly DateFieldId[] = ["interviewOn", "greenCardOn"];

function OfficePick({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={`${uid}-office`}><KeepWhole>{"USCIS office handling the I-485"}</KeepWhole></Label>
      <select
        id={`${uid}-office`}
        className={selectCls}
        value={form.fieldOffice ?? ""}
        onChange={(e) => set("fieldOffice", e.target.value || null)}
        aria-describedby={`${uid}-office-hint`}
      >
        <option value="">Not sure</option>
        {OFFICE_OPTIONS.map((o) => (
          <option key={o.code} value={o.code}>
            {o.label}
          </option>
        ))}
      </select>
      <p id={`${uid}-office-hint`} className="mt-1.5 text-sm text-muted-foreground">
        Your interview notice or a transfer notice names it.
      </p>
    </div>
  );
}

export function CenterPick({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <div className="sm:col-span-2">
      <Label htmlFor={`${uid}-i485-center`}><KeepWhole>{"Service center that took in the I-485"}</KeepWhole></Label>
      <select
        id={`${uid}-i485-center`}
        className={selectCls}
        value={form.i485Center ?? ""}
        onChange={(e) => set("i485Center", e.target.value || null)}
        aria-describedby={`${uid}-i485-center-hint`}
      >
        <option value="">Not sure</option>
        {I485_CENTERS.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <p id={`${uid}-i485-center-hint`} className="mt-1.5 text-sm text-muted-foreground">
        The receipt&apos;s first three letters name it: LIN Nebraska, SRC Texas, EAC Vermont, WAC California, YSC Potomac,
        MSC or NBC the National Benefits Center. IOE is {IOE_SYSTEM} and names none.
      </p>
    </div>
  );
}

type Update = NonNullable<TimelineInput["accountEvents"]>[number];
const OTHER = "__other";
let rowSeq = 0;
const rowId = () => `u${(rowSeq += 1)}`;

/** A chosen or typed code's meaning in a line, with where it comes from; a code we don't have yet says so. */
function CodeMeaningLine({ code }: { code: string }) {
  const info = accountCode(code);
  return (
    <p className="mt-2 text-sm text-muted-foreground" aria-live="polite">
      <span className="font-mono font-bold text-foreground">{code.trim().toUpperCase()}</span>
      {": "}
      {/* An "ours" or "unsaid" short meaning already says so ("(our reading)", "USCIS doesn't say"). */}
      {keepWhole(info ? (info.source === "uscis" ? `${info.short} (${SOURCE_WORDS.uscis})` : info.short) : NOT_LISTED)}
    </p>
  );
}

/**
 * The dated updates in a person's own USCIS account: each a date, the form it landed on and the code it showed. The
 * code is a pick from the codes filers name most, "Other" with a box to type it, or none for a silent update. The
 * chosen code's meaning shows under it.
 */
export function AccountUpdates({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  const events = form.accountEvents ?? [];
  // A stable name for each row, so removing one never hands its "Other" box to the next.
  const [ids, setIds] = useState<string[]>(() => events.map(rowId));
  const [typing, setTyping] = useState<ReadonlySet<string>>(() => new Set());
  const count = events.length;
  useEffect(() => {
    // A saved timeline loaded after the form drew: one name per row it brought.
    if (ids.length !== count) setIds(Array.from({ length: count }, rowId));
  }, [count, ids.length]);

  const write = (next: Update[]) => set("accountEvents", next.length > 0 ? next : null);
  const change = (i: number, patch: Partial<Update>) => write(events.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  const add = () => {
    setIds([...ids, rowId()]);
    write([...events, { on: null, form: null, code: null }]);
  };
  const remove = (i: number) => {
    setIds(ids.filter((_, j) => j !== i));
    write(events.filter((_, j) => j !== i));
  };

  return (
    <fieldset className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
      <legend className={legendCls}>Updates in your USCIS account</legend>
      <p className="-mt-1 text-sm leading-relaxed text-muted-foreground">
        Each time your online account showed a new date: the day, the form it was on, and the code, if you saw one. A new
        date with no code and no new status is a silent update. Skip any you aren&apos;t sure of.{" "}
        <IntentLink href="/uscis-account-reader#codes" className="link">
          What each code means
        </IntentLink>
        . Or paste your account&apos;s data into the{" "}
        <IntentLink href="/uscis-account-reader" className="link">
          account reader
        </IntentLink>{" "}
        and it fills these in, in your browser.
      </p>{" "}
      {events.map((e, i) => {
        const id = ids[i] ?? `${uid}-u${i}`;
        const code = e?.code ?? "";
        const isOther = typing.has(id) || (code !== "" && !isListedCode(code.toUpperCase()));
        const pick = isOther ? OTHER : code;
        return (
          <Fragment key={id}>
            <fieldset className="border-2 border-border p-3">
              <legend className="px-1 text-sm font-semibold">Account update {i + 1}</legend>
              <div className={gridCls}>
                <div>
                  <Label htmlFor={`${uid}-${id}-on`}>Date it showed</Label>
                  <DateInput id={`${uid}-${id}-on`} value={e?.on ?? ""} onChange={(ev) => change(i, { on: ev.target.value || null })} className="mt-1.5" />
                </div>{" "}
                <Pick
                  id={`${uid}-${id}-form`}
                  label="Form"
                  value={e?.form ?? ""}
                  empty="Not sure"
                  options={EVENT_FORMS}
                  onChange={(v) => change(i, { form: v || null })}
                />{" "}
                <div>
                  <Label htmlFor={`${uid}-${id}-code`}>Code</Label>
                  <select
                    id={`${uid}-${id}-code`}
                    className={selectCls}
                    value={pick}
                    onChange={(ev) => {
                      const v = ev.target.value;
                      const next = new Set(typing);
                      if (v === OTHER) next.add(id);
                      else next.delete(id);
                      setTyping(next);
                      change(i, { code: v === OTHER || v === "" ? null : v });
                    }}
                  >
                    <option value="">No code: a silent update</option>
                    {ACCOUNT_CODES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    <option value={OTHER}>Other (type the code)</option>
                  </select>
                </div>{" "}
                {isOther ? (
                  <div>
                    <Label htmlFor={`${uid}-${id}-typed`}>Type the code</Label>
                    <Input
                      id={`${uid}-${id}-typed`}
                      value={code}
                      onChange={(ev) => change(i, { code: ev.target.value.toUpperCase().slice(0, 6) || null })}
                      autoComplete="off"
                      autoCapitalize="characters"
                      spellCheck={false}
                      maxLength={6}
                      className="mt-1.5 font-mono"
                      aria-describedby={`${uid}-${id}-typed-hint`}
                    />
                    <p id={`${uid}-${id}-typed-hint`} className="mt-1.5 text-sm text-muted-foreground">
                      2 to 6 letters and digits, starting with a letter. We look at a typed code before it shows.
                    </p>
                  </div>
                ) : null}
              </div>{" "}
              {/* The chosen code's meaning, beside it: the one table every page reads (src/lib/uscis/accountCodes.ts). */}
              {code.trim() !== "" ? <CodeMeaningLine code={code} /> : null}{" "}
              <button
                type="button"
                onClick={() => remove(i)}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-4" weight="bold" aria-hidden="true" /> Remove account update {i + 1}
              </button>
            </fieldset>{" "}
          </Fragment>
        );
      })}
      {events.length < MAX_ACCOUNT_EVENTS ? (
        <button
          type="button"
          onClick={add}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {events.length === 0 ? "Add an account update" : "Add another update"}
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">That&apos;s {MAX_ACCOUNT_EVENTS} updates, the most a timeline keeps.</p>
      )}
    </fieldset>
  );
}

/** What the person might add, under the form. Never blocks a save. */
export function Hints({ form }: { form: TimelineInput }) {
  const hints = formHints(form);
  if (hints.length === 0) return null;
  return (
    <div className="text-sm leading-relaxed text-muted-foreground">
      <p className="font-semibold text-foreground">Worth adding, if you have it</p>{" "}
      <ul className="mt-1 list-disc space-y-1 pl-5">
        {hints.map((h) => (
          <li key={h}>{h} </li>
        ))}
      </ul>
    </div>
  );
}

type RfeRow = { notice?: string | null; form?: string | null; reason?: string | null; issuedOn?: string | null; respondedOn?: string | null; outcome?: string | null };

/** Which it was, asked first on each while NOID_OPEN is on: its answer names the day under it. */
function NoticePick({ id, value, onChange }: { id: string; value: string | null | undefined; onChange: (v: string | null) => void }) {
  if (!NOID_OPEN) return null;
  return <Pick id={id} label="What USCIS sent" value={value ?? ""} empty="Not saying" options={RFE_NOTICES} onChange={(v) => onChange(v || null)} className="sm:col-span-2" />;
}
const datedLabel = (notice: string | null | undefined) => (notice === "noid" ? "Notice dated" : "RFE dated");
/** One more of either, on the button that adds it and the box it opens. */
const ANOTHER = NOID_OPEN ? "RFE or notice" : "RFE";

/** The RFEs after the first: an I-485 RFE after an I-140 one, say. Shown once the first RFE's form is picked. */
function MoreRfes({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  const list = (form.moreRfes ?? []) as RfeRow[];
  const [ids, setIds] = useState<string[]>(() => list.map(rowId));
  const count = list.length;
  useEffect(() => {
    if (ids.length !== count) setIds(Array.from({ length: count }, rowId));
  }, [count, ids.length]);
  // Hidden only while it holds nothing: a list the person filled stays in sight even if the first RFE is cleared.
  if (!form.rfeForm && list.length === 0) return null;
  const write = (next: RfeRow[]) => set("moreRfes", next.length > 0 ? next : null);
  const change = (i: number, patch: RfeRow) => write(list.map((e, j) => (j === i ? { ...e, ...patch } : e)));
  return (
    <div className={`mt-4 grid grid-cols-1 gap-4 [&>*]:min-w-0`}>
      {list.map((e, i) => {
        const id = ids[i] ?? `${uid}-r${i}`;
        return (
          <Fragment key={id}>
            <fieldset className="border-2 border-border p-3">
              <legend className="px-1 text-sm font-semibold">{`Another ${ANOTHER} ${i + 1}`}</legend>
              <div className={gridCls}>
                <NoticePick id={`${uid}-${id}-notice`} value={e?.notice} onChange={(v) => change(i, { notice: v })} />{" "}
                <Pick id={`${uid}-${id}-form`} label="On which form" value={e?.form ?? ""} empty="Pick one" options={RFE_FORMS} onChange={(v) => change(i, { form: v || null })} />{" "}
                <Pick id={`${uid}-${id}-reason`} label="What it asked about" value={e?.reason ?? ""} empty="Not saying" options={RFE_REASONS} onChange={(v) => change(i, { reason: v || null })} />{" "}
                <div>
                  <Label htmlFor={`${uid}-${id}-issued`}>{datedLabel(e?.notice)}</Label>
                  <DateInput id={`${uid}-${id}-issued`} value={e?.issuedOn ?? ""} onChange={(ev) => change(i, { issuedOn: ev.target.value || null })} className="mt-1.5" />
                </div>{" "}
                <div>
                  <Label htmlFor={`${uid}-${id}-resp`}>Response sent</Label>
                  <DateInput id={`${uid}-${id}-resp`} value={e?.respondedOn ?? ""} onChange={(ev) => change(i, { respondedOn: ev.target.value || null })} className="mt-1.5" />
                </div>{" "}
                <Pick id={`${uid}-${id}-out`} label="What happened" value={e?.outcome ?? ""} empty="Not saying" options={RFE_OUTCOMES} onChange={(v) => change(i, { outcome: v || null })} className="sm:col-span-2" />
              </div>{" "}
              <button
                type="button"
                onClick={() => {
                  setIds(ids.filter((_, j) => j !== i));
                  write(list.filter((_, j) => j !== i));
                }}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-4" weight="bold" aria-hidden="true" /> {`Remove another ${ANOTHER} ${i + 1}`}
              </button>
            </fieldset>{" "}
          </Fragment>
        );
      })}
      {list.length < MAX_MORE_RFES ? (
        <button
          type="button"
          onClick={() => {
            setIds([...ids, rowId()]);
            write([...list, { form: null, reason: null, issuedOn: null, respondedOn: null, outcome: null }]);
          }}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {`Add another ${ANOTHER}`}
        </button>
      ) : null}
    </div>
  );
}

/** The first RFE's boxes, and the RFEs after it once the first has its form. */
export function RfeFields({ uid, form, set, className }: { uid: string; form: TimelineInput; set: Set; className?: string }) {
  return (
    <>
      <div className={className ? `${className} ${gridCls}` : gridCls}>
        <NoticePick id={`${uid}-rfe-notice`} value={form.rfeNotice} onChange={(v) => set("rfeNotice", v)} />{" "}
        <Pick id={`${uid}-rfe-form`} label="On which form" value={form.rfeForm ?? ""} empty={NOID_OPEN ? "No RFE or notice" : "No RFE"} options={RFE_FORMS} onChange={(v) => set("rfeForm", v || null)} />{" "}
        <Pick id={`${uid}-rfe-reason`} label="What it asked about" value={form.rfeReason ?? ""} empty="Not saying" options={RFE_REASONS} onChange={(v) => set("rfeReason", v || null)} />{" "}
        <div>
          <Label htmlFor={`${uid}-rfe-issued`}>{datedLabel(form.rfeNotice)}</Label>
          <DateInput id={`${uid}-rfe-issued`} value={form.rfeIssuedOn ?? ""} onChange={(e) => set("rfeIssuedOn", e.target.value || null)} className="mt-1.5" />
        </div>{" "}
        <div>
          <Label htmlFor={`${uid}-rfe-resp`}>Response sent</Label>
          <DateInput id={`${uid}-rfe-resp`} value={form.rfeRespondedOn ?? ""} onChange={(e) => set("rfeRespondedOn", e.target.value || null)} className="mt-1.5" />
        </div>{" "}
        <Pick
          id={`${uid}-rfe-out`}
          label="What happened"
          value={form.rfeOutcome ?? ""}
          empty="Not saying"
          options={RFE_OUTCOMES}
          onChange={(v) => set("rfeOutcome", v || null)}
          className="sm:col-span-2"
        />{" "}
        {RFE_DAYS_OPEN ? <p className="text-sm text-muted-foreground sm:col-span-2">{RFE_HINT}</p> : null}
      </div>{" "}
      <MoreRfes uid={uid} form={form} set={set} />
    </>
  );
}

function Rfe({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <details className="group/more border-2 border-border p-2" open={Boolean(form.rfeForm)}>
      <summary className={foldCls}>
        <CaretDownIcon className="size-4 shrink-0 fold-caret" weight="bold" aria-hidden="true" /> Got a request for
        evidence (RFE)?
      </summary>
      <RfeFields uid={uid} form={form} set={set} className="mt-3" />
    </details>
  );
}

/**
 * Premium or regular, asked as a question (Dec 8 2026): one tick box saved a regular I-140 as "didn't say", so not one
 * of 98 PERM-based reports said regular. The answer is `premium` (true, false, null for not sure); the request's day
 * shows only with premium.
 */
export const PREMIUM_CHOICES: { label: string; value: boolean | null }[] = [
  { label: "Premium", value: true },
  { label: "Regular, no premium", value: false },
  { label: "Not sure", value: null },
];

/** Premium or regular, as answered. The request's day means nothing without premium, so any other answer clears it. */
export function pickPremium(set: Set, value: boolean | null): void {
  set("premium", value);
  if (value !== true) set("premiumOn", null);
}

function Premium({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  const q = `${uid}-premium-q`;
  return (
    <>
    <div role="radiogroup" aria-labelledby={q} className="sm:col-span-2">
      <p id={q} className="text-base font-semibold">
        <KeepWhole>{"Did the I-140 have premium processing?"}</KeepWhole>
      </p>{" "}
      <div className="mt-1 flex flex-wrap gap-x-5">
        {PREMIUM_CHOICES.map((c) => (
          <label key={c.label} className="flex min-h-11 items-center gap-2 text-base">
            <input
              type="radio"
              name={`${uid}-premium`}
              className="size-5 shrink-0 accent-primary"
              checked={(form.premium ?? null) === c.value}
              onChange={() => pickPremium(set, c.value)}
            />{" "}
            {c.label}
          </label>
        ))}
      </div>
    </div>{" "}
    {form.premium === true ? <DetailDate uid={uid} id="premiumOn" form={form} set={set} /> : null}
    </>
  );
}

/** One of the detail dates (DETAIL_DATES), drawn like the other dates. */
export function DetailDate({ uid, id, form, set }: { uid: string; id: (typeof DETAIL_DATES)[number]["id"]; form: TimelineInput; set: Set }) {
  const f = DETAIL_DATES.find((d) => d.id === id)!;
  return (
    <div>
      <Label htmlFor={`${uid}-${id}`}>{keepWhole(f.label)}</Label>
      <DateInput id={`${uid}-${id}`} value={form[id] ?? ""} onChange={(e) => set(id, e.target.value || null)} className="mt-1.5" />
    </div>
  );
}

/** The days with a rule of their own (FIGURE_DATES) this road asks for; nothing while their switches are off. */
export const figureDatesOn = (route: string, basis: Basis) => figureDatesFor(route, basis, figureDates(DENIED_DATES_OPEN, I130_INTERVIEW_OPEN, CONSULATE_STEPS_OPEN, INTERVIEW_SCHEDULED_OPEN));

/** Their boxes, with what happens to them said under the first. */
export function FigureDates({ uid, form, set, route, basis, kind }: { uid: string; form: TimelineInput; set: Set; route: string; basis: Basis; kind?: "denial" | "interview" }) {
  const asked = figureDatesOn(route, basis).filter((f) => (kind === undefined ? f.kind !== "consulate" && f.kind !== "notice" : f.kind === kind));
  if (asked.length === 0) return null;
  const denial = asked.some((f) => f.kind === "denial");
  return (
    <>
      {asked.map((f) => (
        <Fragment key={f.id}>
          <div>
            <Label htmlFor={`${uid}-${f.id}`}>{keepWhole(f.label)}</Label>
            <DateInput id={`${uid}-${f.id}`} value={form[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value || null)} aria-describedby={`${uid}-figure-dates-hint`} className="mt-1.5" />
          </div>{" "}
        </Fragment>
      ))}
      <p id={`${uid}-figure-dates-hint`} className="text-sm text-muted-foreground sm:col-span-2">
        {denial ? DENIAL_HINT : I130_INTERVIEW_HINT}
      </p>
    </>
  );
}

/** Whether the interview's own answer has the day its author was told of it beside it: held, or dated. */
export const interviewAnswered = (form: TimelineInput): boolean => form.interview === "held" || Boolean(form.interviewOn);

/** The day the person was told their interview was scheduled, with what happens to it said under it. */
export function InterviewNotice({ uid, form, set, className }: { uid: string; form: TimelineInput; set: Set; className?: string }) {
  if (!INTERVIEW_SCHEDULED_OPEN) return null;
  const id = `${uid}-interviewScheduledOn`;
  return (
    <div className={className}>
      <Label htmlFor={id} className="text-base">
        {`The day ${form.route === "consular" ? "the consulate" : "USCIS"} told you it was scheduled`}
      </Label>
      <DateInput id={id} value={form.interviewScheduledOn ?? ""} onChange={(e) => set("interviewScheduledOn", e.target.value || null)} aria-describedby={`${id}-hint`} className="mt-1.5 max-w-xs" />{" "}
      <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted-foreground">
        {NOTICE_HINT}
      </p>
    </div>
  );
}

/** What a consulate does after its interview: the 221(g) with its reason and the documents sent, then the passport and the entry. */
export function ConsulateSteps({ uid, form, set, route, basis }: { uid: string; form: TimelineInput; set: Set; route: string; basis: Basis }) {
  const asked = figureDatesOn(route, basis).filter((f) => f.kind === "consulate");
  if (asked.length === 0) return null;
  return (
    <>
      {asked.map((f) => (
        <Fragment key={f.id}>
          <div>
            <Label htmlFor={`${uid}-${f.id}`}>{keepWhole(f.label)}</Label>
            <DateInput id={`${uid}-${f.id}`} value={form[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value || null)} className="mt-1.5" />
          </div>{" "}
          {f.id === "consularAdminProcessingOn" ? <HoldReasonPick uid={uid} form={form} set={set} /> : null}{" "}
        </Fragment>
      ))}
      <p className="text-sm text-muted-foreground sm:col-span-2">{CONSULATE_HINT}</p>
    </>
  );
}

const RFE_HINT = NOID_OPEN
  ? "These count in the figures, requests and notices apart. If your timeline is in the public lists, its row says which it was and shows the days too, as days from filing: never the dates."
  : "These count in the figures. If your timeline is in the public lists, its row shows the days too, as days from filing: never the dates.";
const NOTICE_HINT = "Optional. It counts in how much notice people get. If your timeline is in the public lists, its row shows this day too, as days from filing: never the date.";
export const NVC_HINT = "The National Visa Center's days count in the consular figures. If your timeline is in the public lists, its row shows them too, as days from filing: never the dates.";
const DENIAL_HINT = "A denial counts in the figures. If your timeline is in the public lists, its row shows the denial too, as days from filing: never the date.";
const I130_INTERVIEW_HINT = "This day counts in the figures. If your timeline is in the public lists, its row shows it too, as days from filing: never the date.";
export const CONSULATE_HINT = "These days count in the consulate figures. If your timeline is in the public lists, its row shows them too, as days from filing: never the dates or the reason.";

/** Why the consulate held the visa, asked beside the day of its 221(g). */
export function HoldReasonPick({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return <Pick id={`${uid}-holdReason`} label="Why the 221(g)" value={form.holdReason ?? ""} empty="Not saying" options={HOLD_REASONS} onChange={(v) => set("holdReason", v || null)} />;
}

/** How biometrics went: waived or reused ones have no appointment, so their day is cleared. */
function pickBiometrics(form: TimelineInput, set: Set, v: string): void {
  set("biometrics", v || null);
  if ((v === "waived" || v === "reused") && form.biometricsOn) set("biometricsOn", null);
}

/** Whether the interview was held: any other answer has nobody it was for, so that answer is cleared. */
export function pickInterview(form: TimelineInput, set: Set, v: string | null): void {
  set("interview", v || null);
  if (v !== "held" && form.interviewFor) set("interviewFor", null);
  if (v !== "held" && form.interviewCovered) set("interviewCovered", null);
  if (v === "waived" && form.interviewScheduledOn) set("interviewScheduledOn", null);
}

/** One interview for the I-130 and the I-485: a tick on a held interview of a family-based case finishing in the US. */
export function InterviewCoveredTick({ form, set, className }: { form: TimelineInput; set: Set; className?: string }) {
  if (!INTERVIEW_COVERED_OPEN || !takesInterviewCovered(form)) return null;
  const [both] = INTERVIEW_COVERED;
  return (
    <label className={cn("flex min-h-11 items-start gap-3 text-base", className)}>
      <input
        type="checkbox"
        className="mt-1 size-5 shrink-0 accent-primary"
        checked={form.interviewCovered === both.id}
        onChange={(e) => set("interviewCovered", e.target.checked ? both.id : null)}
      />{" "}
      <span>{keepWhole(both.label)}</span>
    </label>
  );
}

/** Who a held interview was for: one person, or a whole family at one appointment. */
export function InterviewForPick({ uid, form, set, className }: { uid: string; form: TimelineInput; set: Set; className?: string }) {
  if (!INTERVIEW_FOR_OPEN || form.interview !== "held") return null;
  return (
    <Pick
      id={`${uid}-interviewFor`}
      label="Who the interview was for"
      value={form.interviewFor ?? ""}
      empty="Not sure"
      options={INTERVIEW_FOR}
      onChange={(v) => set("interviewFor", v || null)}
      className={className}
    />
  );
}

export function BiometricsPick({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <Pick
      id={`${uid}-biometrics`}
      label="How biometrics went"
      value={form.biometrics ?? ""}
      empty="Not yet, or not sure"
      options={BIOMETRICS_OUTCOMES}
      onChange={(v) => pickBiometrics(form, set, v)}
    />
  );
}

/** The details that refine a step: the interview answer, the move to a field office, the card. */
function Details({ uid, form, set, route }: { uid: string; form: TimelineInput; set: Set; route: string }) {
  return (
    <>
      {BIOMETRICS_OUTCOME_OPEN && route === "adjustment" ? <BiometricsPick uid={uid} form={form} set={set} /> : null}{" "}
      <Pick
        id={`${uid}-interview`}
        label="The interview"
        value={form.interview ?? ""}
        empty="Not yet, or not sure"
        options={INTERVIEW_OUTCOMES}
        onChange={(v) => pickInterview(form, set, v)}
      />{" "}
      <InterviewForPick uid={uid} form={form} set={set} />{" "}
      <InterviewCoveredTick form={form} set={set} className="sm:col-span-2" />{" "}
      {interviewAnswered(form) || form.interviewScheduledOn ? <InterviewNotice uid={uid} form={form} set={set} className="sm:col-span-2" /> : null}{" "}
      {route === "adjustment" ? <DetailDate uid={uid} id="officeMovedOn" form={form} set={set} /> : null}{" "}
      {route === "adjustment" ? <DetailDate uid={uid} id="cardArrivedOn" form={form} set={set} /> : null}
    </>
  );
}

/** A spouse's H-4 papers: the extension of stay (I-539) and the H-4 work permit, each filed and approved. */
export function H4({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  return (
    <fieldset aria-describedby={`${uid}-h4-hint`}>
      <legend className={legendCls}><KeepWhole>{"A spouse's H-4 (optional)"}</KeepWhole></legend>{" "}
      <div className={gridCls}>
        <p id={`${uid}-h4-hint`} className="text-sm text-muted-foreground sm:col-span-2">
          <KeepWhole>
            {"USCIS times the work permit differently when it's filed with the I-539, so say how yours went in. " +
              "Left blank, the same filing day as the I-539 counts as filed with it."}
          </KeepWhole>
        </p>{" "}
        {H4_DATES.map((f) => (
          <Fragment key={f.id}>
            <div>
              <Label htmlFor={`${uid}-${f.id}`}>{keepWhole(f.label)}</Label>
              <DateInput id={`${uid}-${f.id}`} value={form[f.id] ?? ""} onChange={(e) => set(f.id, e.target.value || null)} className="mt-1.5" />
            </div>{" "}
          </Fragment>
        ))}{" "}
        <Pick
          id={`${uid}-h4EadRoute`}
          label="How the H-4 work permit was filed"
          value={form.h4EadRoute ?? ""}
          empty="Not sure, or no work permit"
          options={H4_EAD_ROUTES}
          onChange={(v) => set("h4EadRoute", v || null)}
        />
      </div>
    </fieldset>
  );
}

type PaperRow = { kind?: string | null; filedOn?: string | null; decidedOn?: string | null; cardOn?: string | null; premium?: boolean | null };

/** Papers beside the case, one of each: an OPT or STEM OPT work permit, an I-539, a Supplement J, a PERM request. */
export function Papers({ uid, form, set, family }: { uid: string; form: TimelineInput; set: Set; family: boolean }) {
  const list = (form.papers ?? []) as PaperRow[];
  const [ids, setIds] = useState<string[]>(() => list.map(rowId));
  const count = list.length;
  useEffect(() => {
    if (ids.length !== count) setIds(Array.from({ length: count }, rowId));
  }, [count, ids.length]);
  const write = (next: PaperRow[]) => set("papers", next.length > 0 ? next : null);
  const change = (i: number, patch: PaperRow) => write(list.map((p, j) => (j === i ? { ...p, ...patch } : p)));
  const kinds = paperKindsFor(family);
  // What a row may be: a kind no other row holds.
  const open = (i: number) => {
    const held = new Set(list.flatMap((p, j) => (j !== i && p?.kind ? [paperSlot(p.kind)] : [])));
    return kinds.filter((k) => !held.has(paperSlot(k.id)));
  };
  return (
    <fieldset className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
      <legend className={legendCls}>Other papers (optional)</legend>
      <p className="-mt-1 text-sm leading-relaxed text-muted-foreground">
        <KeepWhole>
          {`An OPT or STEM OPT work permit, an I-539${family ? "" : ", a Supplement J or DOL's request for information on the PERM"}${MORE_PAPERS_OPEN ? (family ? ", an I-129F, a request for evidence on the I-130, an I-751 or an N-400" : ", an O-1 petition or an N-400") : ""}${STATUS_PAPERS_OPEN ? ", a work permit from asylum, TPS or parole" : ""}, each with its days.`}
        </KeepWhole>
      </p>{" "}
      {list.map((p, i) => {
        const id = ids[i] ?? `${uid}-p${i}`;
        const kind = PAPER_KINDS.find((k) => k.id === p?.kind);
        const day = (field: "filedOn" | "decidedOn" | "cardOn", label: string) => (
          <div>
            <Label htmlFor={`${uid}-${id}-${field}`}>{label}</Label>
            <DateInput id={`${uid}-${id}-${field}`} value={p?.[field] ?? ""} onChange={(ev) => change(i, { [field]: ev.target.value || null })} className="mt-1.5" />
          </div>
        );
        return (
          <Fragment key={id}>
            <fieldset className="border-2 border-border p-3">
              <legend className="px-1 text-sm font-semibold">Paper {i + 1}</legend>
              <div className={gridCls}>
                <Pick
                  id={`${uid}-${id}-kind`}
                  label="Which paper"
                  value={p?.kind ?? ""}
                  empty="Pick one"
                  options={open(i)}
                  // Another kind has other days: only the filing day carries over.
                  onChange={(v) => change(i, { kind: v || null, decidedOn: null, cardOn: null, premium: null })}
                />{" "}
                {kind ? day("filedOn", kind.filed) : null}{" "}
                {kind?.decided ? day("decidedOn", kind.decided) : null}{" "}
                {kind?.card ? day("cardOn", kind.card) : null}{" "}
                {kind?.premium ? (
                  <Pick
                    id={`${uid}-${id}-premium`}
                    label="Premium processing"
                    value={p?.premium === true ? "yes" : p?.premium === false ? "no" : ""}
                    empty="Not saying"
                    options={PAPER_PREMIUM}
                    onChange={(v) => change(i, { premium: v === "" ? null : v === "yes" })}
                  />
                ) : null}
              </div>{" "}
              <button
                type="button"
                onClick={() => {
                  setIds(ids.filter((_, j) => j !== i));
                  write(list.filter((_, j) => j !== i));
                }}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-4" weight="bold" aria-hidden="true" /> Remove paper {i + 1}
              </button>
            </fieldset>{" "}
          </Fragment>
        );
      })}
      {open(-1).length > 0 ? (
        <button
          type="button"
          onClick={() => {
            setIds([...ids, rowId()]);
            write([...list, { kind: null }]);
          }}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {list.length === 0 ? "Add a paper" : "Add another"}
        </button>
      ) : null}
    </fieldset>
  );
}

const PAPER_PREMIUM = [
  { id: "yes", label: "Yes" },
  { id: "no", label: "No" },
] as const;

type ContactRow = { on?: string | null; kind?: string | null };

/** What the person did to move the case: a day and a kind each, up to MAX_CONTACTS. */
export function Contacts({ uid, form, set }: { uid: string; form: TimelineInput; set: Set }) {
  const list = (form.contacts ?? []) as ContactRow[];
  const [ids, setIds] = useState<string[]>(() => list.map(rowId));
  const count = list.length;
  useEffect(() => {
    if (ids.length !== count) setIds(Array.from({ length: count }, rowId));
  }, [count, ids.length]);
  const write = (next: ContactRow[]) => set("contacts", next.length > 0 ? next : null);
  const change = (i: number, patch: ContactRow) => write(list.map((c, j) => (j === i ? { ...c, ...patch } : c)));
  return (
    <fieldset className="grid grid-cols-1 gap-4 [&>*]:min-w-0">
      <legend className={legendCls}>What you did to move the case</legend>
      <p className="-mt-1 text-sm leading-relaxed text-muted-foreground">
        A service request, an Emma chat, a call, a congressional inquiry, the Ombudsman or an expedite request, each with
        its day. It shows how many people got a green card after each one.{" "}
        <IntentLink href="/guides/uscis-congressional-inquiry" className="link">
          When a congressional inquiry helps
        </IntentLink>
        .
      </p>{" "}
      {list.map((c, i) => {
        const id = ids[i] ?? `${uid}-c${i}`;
        return (
          <Fragment key={id}>
            <fieldset className="border-2 border-border p-3">
              <legend className="px-1 text-sm font-semibold">Contact {i + 1}</legend>
              <div className={gridCls}>
                <Pick
                  id={`${uid}-${id}-kind`}
                  label="What you did"
                  value={c?.kind ?? ""}
                  empty="Pick one"
                  options={CONTACT_KINDS}
                  onChange={(v) => change(i, { kind: v || null })}
                />{" "}
                <div>
                  <Label htmlFor={`${uid}-${id}-on`}>The day</Label>
                  <DateInput id={`${uid}-${id}-on`} value={c?.on ?? ""} onChange={(ev) => change(i, { on: ev.target.value || null })} className="mt-1.5" />
                </div>
              </div>{" "}
              <button
                type="button"
                onClick={() => {
                  setIds(ids.filter((_, j) => j !== i));
                  write(list.filter((_, j) => j !== i));
                }}
                className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <XIcon className="size-4" weight="bold" aria-hidden="true" /> Remove contact {i + 1}
              </button>
            </fieldset>{" "}
          </Fragment>
        );
      })}
      {list.length < MAX_CONTACTS ? (
        <button
          type="button"
          onClick={() => {
            setIds([...ids, rowId()]);
            write([...list, { on: null, kind: null }]);
          }}
          className="inline-flex min-h-11 w-fit items-center gap-1.5 border-2 border-foreground bg-card px-4 text-base font-semibold hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <PlusIcon className="size-4" weight="bold" aria-hidden="true" /> {list.length === 0 ? "Add something you did" : "Add another"}
        </button>
      ) : (
        <p className="text-sm text-muted-foreground">That&apos;s {MAX_CONTACTS}, the most a timeline keeps.</p>
      )}
    </fieldset>
  );
}

/**
 * What a listed row says beyond its steps, for what this form holds, said on the screen the person saves from: someone who
 * opens a saved timeline on its answers may never see the question that says it. A save tells the server the National Visa
 * Center's days, or an I-751's office, may join the row, and that the search may hold it, only while each line is in view (`data-row-says`, read by timelineClient's `rowSaid`).
 */
export function RowSays({ form }: { form: TimelineInput }) {
  const rfe = [form.rfeIssuedOn, form.rfeRespondedOn, ...((form.moreRfes ?? []) as RfeRow[]).flatMap((e) => [e.issuedOn, e.respondedOn])].some(Boolean);
  const days = [
    ...(RFE_DAYS_OPEN && rfe ? [NOID_OPEN ? "the days of a request for evidence or a notice of intent to deny" : "a request for evidence's days"] : []),
    ...(INTERVIEW_SCHEDULED_OPEN && form.interviewScheduledOn ? ["the day you were told of your interview"] : []),
  ];
  const listed = "If your timeline is in the public lists, its row";
  const line = "mt-2 text-sm leading-relaxed text-muted-foreground";
  return (
    <>
      {tellsNvcRow(form, NVC_ROW_OPEN) ? (
        <p data-row-says="nvc" className={line}>
          <KeepWhole>{NVC_HINT}</KeepWhole>
        </p>
      ) : null}{" "}
      {days.length > 0 ? <p className={line}>{`${listed} shows ${days.join(" and ")} too, as days from filing: never the dates.`}</p> : null}{" "}
      {CONSULATE_OPEN && form.route === "consular" && form.consulate ? (
        <p className={line}>{`${listed} names your consulate only once at least ${CONSULATE_NAMED_AT} listed timelines name it.`}</p>
      ) : null}{" "}
      {tellsFormOffice(form) ? (
        <p data-row-says="office" className={line}>{`${listed} names the office only once at least ${ROW_NAMES_AT} listed timelines name it.`}</p>
      ) : null}{" "}
      {formTimeline(form.category) && form.afterRound ? (
        <p className={line}>{`${listed} says whether it's a first request or a later one only once at least ${ROW_NAMES_AT} listed timelines say the same.`}</p>
      ) : null}
    </>
  );
}

/** `formName`: a form shared on its own, by its number, listed on that form's page with no month (the Privacy Policy's "Timelines You Share"). */
export function ShowOnBoard({ form, set, kept, formName }: { form: TimelineInput; set: Set; kept: string; formName?: string }) {
  return (
    <div className="border-2 border-border bg-background p-4">
      <label className="flex min-h-11 items-start gap-3 text-base">
        <input
          type="checkbox"
          className="mt-1 size-5 shrink-0 accent-primary"
          checked={form.public === true}
          onChange={(e) => set("public", e.target.checked)}
        />
        <span>
          <b className="font-semibold">Show my timeline in the public lists.</b> {formName
            ? "A row is how many days after filing each step came, never the dates."
            : "A case number or an employer never shows there. A row is the month you filed and how many days each step took."}{" "}
          {LISTED_SEARCH_TEXT_LIVE && !formName ? <span data-row-says="search">It can be found in our search too.</span> : null}
        </span>
      </label>{" "}
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Either way, once we&apos;ve checked it, your dates count toward the anonymous {formName ? "totals" : "medians"} on the{" "}
        <IntentLink href={formName ? `/uscis-processing-times/${formName.toLowerCase()}` : "/green-card-timelines"} className="link">
          {formName ? keepWhole(formName) : "green card timelines"}
        </IntentLink>{" "}
        page. {kept}
      </p>{" "}
      <RowSays form={form} />
    </div>
  );
}

/** What the browser keeps once a timeline is saved, as the box for the public lists says it. */
export const KEPT = "This browser keeps a key for it so you can edit or remove it later.";

/** The path a timeline takes after its petition. Leaving the consulate clears its steps, so no day the form no longer shows is sent. */
export function pickRoute(form: TimelineInput, set: Set, v: string): void {
  set("route", v);
  if (v === "consular" && form.biometrics) set("biometrics", null);
  if (NVC_TIMELINE_OPEN && v !== "consular") for (const f of NVC_DATES) if (form[f.id]) set(f.id, null);
  if (v === "consular" && form.i485DeniedOn) set("i485DeniedOn", null);
  if (v !== "consular") for (const f of FIGURE_DATES) if (f.kind === "consulate" && form[f.id]) set(f.id, null);
  if (v !== "consular" && form.holdReason) set("holdReason", null);
  if (v !== "consular" && form.consulate) set("consulate", null);
}

export function TimelineFormFields({
  uid,
  form,
  set,
  caseNumber,
  onCaseNumber,
  road = null,
}: {
  uid: string;
  form: TimelineInput;
  set: Set;
  /** The optional PERM case number, as typed. Without `onCaseNumber` (a case's own page) it isn't asked. */
  caseNumber?: string;
  onCaseNumber?: (v: string) => void;
  /**
   * The road the timeline follows, when known. Its basis sets the categories offered and the petition asked; its path,
   * once known, takes the place of the path question.
   */
  road?: TimelineRoad | null;
}) {
  const route = form.route === "consular" ? "consular" : "adjustment";
  // A family-based case asks for the I-130 and has no I-140, premium processing, PERM number or H-4 papers. A known
  // road's basis decides before any category is picked.
  const basis = road?.basis ?? basisOf(form.category);
  const family = basis === "family";
  // The path question stays while the case hasn't one, or the form holds another (a timeline saved before).
  const askRoute = !road?.route || road.route !== route;
  const categories = road?.perm
    ? CATEGORIES.filter((c) => c.perm)
    : road?.basis
      ? CATEGORIES.filter((c) => c.basis === road.basis)
      : CATEGORIES;
  const forRoute = stepsFor(route, basis).map((f) => f.id);
  // The National Visa Center's steps, asked abroad once the Privacy Policy names them.
  const nvc = NVC_TIMELINE_OPEN && route === "consular";
  const show = (about: ReactNode, dates: ReactNode, more: ReactNode, share: ReactNode) => (
    <>
      {about}{" "}
      {dates}{" "}
      {more}{" "}
      {share}
    </>
  );

  // A PERM case's page asks every date up front, its I-140 first; elsewhere the I-485's own come first.
  const permRoad = road?.perm === true;
  const first = permRoad ? forRoute : I485_FIRST.filter((id) => forRoute.includes(id));
  const rest = forRoute.filter((id) => !first.includes(id));
  const i140Center = (
    <Pick id={`${uid}-center`} label="Where the I-140 was decided" value={form.i140Center ?? ""} empty="Not sure" options={I140_CENTERS} onChange={(v) => set("i140Center", v || null)} />
  );
  return show(
    <fieldset>
        <legend className={legendCls}>About the case</legend>{" "}
        <div className={gridCls}>
          <Pick id={`${uid}-cat`} label="Category" value={form.category ?? ""} empty="Not saying" options={categories} onChange={(v) => set("category", v || null)} />{" "}
          <Pick id={`${uid}-country`} label="Country of chargeability" value={form.country ?? ""} empty="Not saying" options={COUNTRIES} onChange={(v) => set("country", v || null)} />{" "}
          <Pick id={`${uid}-applicant`} label="Whose case this is" value={form.applicant ?? ""} empty="Not saying" options={APPLICANTS} onChange={(v) => set("applicant", v || null)} />{" "}
          {askRoute ? <Pick id={`${uid}-route`} label={family ? "After the I-130" : "After the I-140"} value={route} options={ROUTES} onChange={(v) => pickRoute(form, set, v)} /> : null}{" "}
          {permRoad ? i140Center : null}{" "}
          {permRoad ? <Premium uid={uid} form={form} set={set} /> : null}
        </div>
      </fieldset>,
    <>
      <fieldset>
        <legend className={legendCls}>
          {keepWhole(
            permRoad
              ? "Dates, only the ones that have happened"
              : route === "adjustment"
                ? "Your I-485, only the dates that have happened"
                : nvc
                  ? "Your case abroad, only the dates that have happened"
                  : "Your interview abroad, only the dates that have happened",
          )}
        </legend>{" "}
        <div className={gridCls}>
          {route === "adjustment" ? <OfficePick uid={uid} form={form} set={set} /> : null}{" "}
          {route === "adjustment" ? <CenterPick uid={uid} form={form} set={set} /> : null}{" "}
          {/* Abroad, the National Visa Center's steps sit between the petition and the interview. */}
          <Dates uid={uid} ids={nvc ? first.filter((id) => !ABROAD_LAST.includes(id)) : first} form={form} set={set} />{" "}
          {nvc ? <NvcDates uid={uid} form={form} set={set} /> : null}{" "}
          {nvc ? <Dates uid={uid} ids={first.filter((id) => ABROAD_LAST.includes(id))} form={form} set={set} /> : null}{" "}
          <Details uid={uid} form={form} set={set} route={route} />{" "}
          <ConsulateSteps uid={uid} form={form} set={set} route={route} basis={basis} />{" "}
          {permRoad ? <FigureDates uid={uid} form={form} set={set} route={route} basis={basis} /> : null}
        </div>
      </fieldset>{" "}
      {permRoad ? null : (
      <details className="group/more border-2 border-border p-2">
        <summary className={foldCls}>
          <CaretDownIcon className="size-4 shrink-0 fold-caret" weight="bold" aria-hidden="true" />
          {/* The work permit and the travel document are an adjustment's alone: a case abroad is asked its petition only. */}
          <KeepWhole>{` More, if you have it: the ${family ? "I-130" : "I-140"}${route === "adjustment" ? ", the work permit, the travel document" : ""}`}</KeepWhole>
        </summary>
        <div className={`mt-3 ${gridCls}`}>
          {family ? null : i140Center}{" "}
          <Dates uid={uid} ids={rest} form={form} set={set} />{" "}
          <FigureDates uid={uid} form={form} set={set} route={route} basis={basis} />{" "}
          {family ? null : <Premium uid={uid} form={form} set={set} />}{" "}
          {family || !onCaseNumber ? null : (
          <div className="sm:col-span-2">
            <Label htmlFor={`${uid}-case`}>PERM case number, if the case has one</Label>
            <Input
              maxLength={CASE_NUMBER_TEXT_MAX}
              id={`${uid}-case`}
              value={caseNumber ?? ""}
              onChange={(e) => onCaseNumber?.(e.target.value)}
              placeholder="G-100-25324-425560"
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              className="mt-1.5"
              aria-describedby={`${uid}-case-hint`}
            />
            <p id={`${uid}-case-hint`} className="mt-1.5 text-sm text-muted-foreground">
              <KeepWhole>
                {"It lets us add DOL's own PERM dates. It never shows on any page. Leave it empty for EB-1 or a " +
                  "waiver."}
              </KeepWhole>
            </p>
          </div>
          )}
        </div>
      </details>
      )}
    </>,
    <>
      <AccountUpdates uid={uid} form={form} set={set} />{" "}
      <Contacts uid={uid} form={form} set={set} />{" "}
      {family ? null : <H4 uid={uid} form={form} set={set} />}{" "}
      {PAPERS_OPEN ? <Papers uid={uid} form={form} set={set} family={family} /> : null}{" "}
      <Rfe uid={uid} form={form} set={set} />
    </>,
    <>
      <Hints form={form} />{" "}
      <ShowOnBoard form={form} set={set} kept={KEPT} />
    </>,
  );
}
