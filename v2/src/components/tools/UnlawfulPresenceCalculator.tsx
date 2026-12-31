"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { AnswerJump } from "@/components/tools/AnswerJump";
import { DateRuler } from "@/components/tools/DateRuler";
import { ExampleLine } from "@/components/tools/ExampleLine";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { readerToday } from "@/lib/readerToday";
import { PRESENCE_NOTES, PRESENCE_STOPS, presenceAnswer, unlawfulPresence, type PresenceInput, type PresenceResult, type PresenceStop } from "@/lib/unlawfulPresence";
import { lowerFirst } from "@convex/lib/format";
import { shortDayOf } from "@convex/lib/months";

/**
 * Whether the 3 or 10-year unlawful presence bar applies, from two dates. The rules, their sources and what gets no
 * date are in src/lib/unlawfulPresence.ts. The list of what stops or moves the count has to be answered, with "None of
 * these" as an answer, before any date shows. Nothing typed here leaves the reader's browser.
 */

const TICK_ROW =
  "flex min-h-11 cursor-pointer items-center gap-3 border-2 border-foreground bg-card px-3 py-2 text-base hover:bg-accent has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:hover:bg-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2";
const TICK = "size-5 shrink-0 accent-primary-foreground";

const CAME_IN = [
  { value: "dated", label: "With an I-94 that has an end date" },
  { value: "ds", label: "My I-94 says D/S, or I had none" },
  { value: "uninspected", label: "Without being inspected" },
] as const;
const LEFT = [
  { value: "no", label: "No" },
  { value: "yes", label: "Yes" },
] as const;

/** Where the answer sits: above the form, and a line under the list links back to it. */
const ANSWER_ID = "unlawful-presence-answer";

/**
 * The case the tool shows before anything is typed: one stay past an I-94, left the same year, nothing on the list.
 * Its days are fixed so the page reads the same tomorrow, and the same rules as the form work it out.
 */
const EXAMPLE: PresenceInput = { cameIn: "dated", from: "2025-03-31", left: "2025-12-15", stops: [], today: "2026-10-15" };

/** The ruler an answer draws: the years a bar runs, in red, or the days until the count passes 180. */
function rulerOf(r: PresenceResult | null, cameIn: PresenceInput["cameIn"], from: string, left: string | null) {
  if (r?.kind === "bar" && r.through !== null && left)
    return { from: left, to: r.through, fromLabel: "Left the US", toLabel: `The ${r.years} years end`, leftWord: "to go", leftFill: "var(--chart-red)", settled: r.over };
  if (r?.kind === "none" && left === null)
    return { from, to: r.passes180, fromLabel: cameIn === "dated" ? "I-94 ends" : "Came in", toLabel: "Passes 180 days", leftWord: "to go", settled: false };
  return null;
}

const exampleCase = () => {
  const result = unlawfulPresence(EXAMPLE)!;
  return { said: presenceAnswer(result, EXAMPLE.left)!, ruler: rulerOf(result, EXAMPLE.cameIn, EXAMPLE.from, EXAMPLE.left)! };
};

export function UnlawfulPresenceCalculator() {
  const ids = { from: useId(), fromHint: useId(), left: useId(), list: useId() };
  const [cameIn, setCameIn] = useState<PresenceInput["cameIn"]>("dated");
  const [from, setFrom] = useState("");
  const [gone, setGone] = useState<"no" | "yes">("no");
  const [leftOn, setLeftOn] = useState("");
  const [stops, setStops] = useState<PresenceStop[]>([]);
  const [none, setNone] = useState(false);
  const today = useMemo(() => readerToday(), []);

  const left = gone === "yes" ? leftOn : null;
  const checked = none || stops.length > 0 || cameIn === "ds";
  const worked = unlawfulPresence({ cameIn, from, left, stops, today });
  // A date's own mistake is said at once; an answer waits for the list.
  const r = worked?.kind === "error" || checked ? worked : null;
  const said = r ? presenceAnswer(r, left) : null;
  const ruler = rulerOf(r, cameIn, from, left);
  const example = useMemo(() => exampleCase(), []);
  const showExample = cameIn === "dated" && !from && !leftOn && !none && stops.length === 0;

  const toggle = (key: PresenceStop, on: boolean) => {
    setNone(false);
    setStops((was) => (on ? [...was, key] : was.filter((k) => k !== key)));
  };

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
      <div id={ANSWER_ID} tabIndex={-1} data-answer aria-live="polite" className="mb-6 empty:hidden">
        {showExample ? (
          <div className="space-y-2 text-base leading-relaxed">
            <ExampleLine>{`an I-94 that ended ${shortDayOf(EXAMPLE.from)}, and leaving on ${shortDayOf(EXAMPLE.left!)}. Enter your dates and this becomes yours.`}</ExampleLine>{" "}
            <p className="font-heading text-2xl font-bold leading-snug">{keepWhole(`In this example, ${lowerFirst(example.said.verdict)}`)}</p>{" "}
            <p>{keepWhole(example.said.more[0]!)}</p>{" "}
            <p>
              <KeepWhole>{"This holds only if none of the things in the list below is true."}</KeepWhole>
            </p>{" "}
            <DateRuler className="mt-2" {...example.ruler} emptyHint="" />
          </div>
        ) : r?.kind === "error" ? (
          <p className="flex items-start gap-2 border-2 border-border bg-tint p-3 text-base">
            <WarningIcon size={18} weight="bold" className="mt-1 shrink-0" aria-hidden="true" /> {r.message}
          </p>
        ) : (
          <>
            {said ? (
              <div className="space-y-2 text-base leading-relaxed">
                <p className="font-heading text-2xl font-bold leading-snug">{keepWhole(said.verdict)}</p>
                {said.more.map((line) => (
                  <Fragment key={line}>
                    {" "}
                    <p>{keepWhole(line)}</p>
                  </Fragment>
                ))}
              </div>
            ) : null}{" "}
            {ruler ? (
              <DateRuler className={said ? "mt-6" : undefined} {...ruler} today={today} emptyHint="" />
            ) : r ? null : (
              <DateRuler from={null} to={null} fromLabel="From" toLabel="Until" emptyHint={worked ? "Answer the list below" : "Enter your dates"} />
            )}
          </>
        )}
      </div>{" "}
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 [&>*]:min-w-0">
        <ChoiceRow
          label="How did you last come into the US?"
          labelClassName="block text-sm font-semibold leading-none"
          className="sm:col-span-2"
          options={CAME_IN}
          value={cameIn}
          onChange={(v) => {
            setCameIn(v);
            // An I-94's end date and a day of coming in aren't the same day.
            setFrom("");
          }}
        />{" "}
        {cameIn === "ds" ? null : (
          <div>
            <Label htmlFor={ids.from}>{keepWhole(cameIn === "dated" ? "I-94 end date" : "Day you came in")}</Label>{" "}
            <DateInput id={ids.from} value={from} onChange={(e) => setFrom(e.target.value)} aria-describedby={ids.fromHint} className="mt-1.5" />{" "}
            <p id={ids.fromHint} data-card-hide className="mt-1 text-sm text-muted-foreground">
              <KeepWhole>
                {cameIn === "dated"
                  ? "The latest one for this stay. An approved extension or change of status comes with a new I-94."
                  : "The first day of this stay."}
              </KeepWhole>
            </p>
          </div>
        )}{" "}
        <div>
          <ChoiceRow label="Have you left since?" labelClassName="block text-sm font-semibold leading-none" options={LEFT} value={gone} onChange={setGone} />{" "}
          {gone === "yes" ? (
            <div className="mt-4">
              <Label htmlFor={ids.left}>Day you left</Label>{" "}
              <DateInput id={ids.left} value={leftOn} onChange={(e) => setLeftOn(e.target.value)} className="mt-1.5" />
            </div>
          ) : null}
        </div>
      </div>{" "}
      <fieldset className="mt-6 min-w-0">
        <legend id={ids.list} className="text-sm font-semibold">
          Is any of this true for you?
        </legend>{" "}
        <div className="mt-1.5 grid grid-cols-1 gap-2 [&>*]:min-w-0 lg:grid-cols-2">
          <label className={TICK_ROW}>
            <input
              type="checkbox"
              checked={none}
              onChange={(e) => {
                setNone(e.target.checked);
                setStops([]);
              }}
              className={TICK}
            />{" "}
            <span className="font-semibold">None of these</span>
          </label>
          {PRESENCE_STOPS.map((s) => (
            <Fragment key={s.key}>
              {" "}
              <label className={TICK_ROW}>
                <input type="checkbox" checked={stops.includes(s.key)} onChange={(e) => toggle(s.key, e.target.checked)} className={TICK} />{" "}
                <span>{keepWhole(s.label)}</span>
              </label>
            </Fragment>
          ))}
        </div>
      </fieldset>{" "}
      {said ? (
        <AnswerJump to={ANSWER_ID} className="mt-3 bg-tint">{`${said.verdict} See how`}</AnswerJump>
      ) : null}{" "}
      <div className="mt-4">
        <RuleNotes items={[...PRESENCE_NOTES]} />
      </div>
    </div>
  );
}
