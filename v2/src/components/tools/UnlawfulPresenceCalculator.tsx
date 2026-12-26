"use client";

import { Fragment, useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { DateInput } from "@/components/forms/DateInput";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { ChoiceRow } from "@/components/ui/choice-row";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { formatInt } from "@/lib/format";
import { readerToday } from "@/lib/readerToday";
import { PRESENCE_STOPS, unlawfulPresence, type PresenceInput, type PresenceResult, type PresenceStop } from "@/lib/unlawfulPresence";
import { longDate, weekdayName } from "@convex/lib/months";

/**
 * Whether the 3 or 10-year unlawful presence bar applies, from two dates. The rules, their sources and what gets no
 * date are in src/lib/unlawfulPresence.ts. The list of what stops or moves the count has to be answered, with "None of
 * these" as an answer, before any date shows. Nothing typed here leaves the reader's browser.
 */

const dated = (iso: string) => `${weekdayName(iso)}, ${longDate(iso)}`;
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

const days = (n: number) => `${formatInt(n)} ${n === 1 ? "day" : "days"}`;

/** The verdict in one line, then what it means. */
function answer(r: PresenceResult, left: string | null): { verdict: string; more: string[] } | null {
  if (r.kind === "error") return null;
  if (r.kind === "attorney") return { verdict: "Ask an immigration attorney. We can't give you a date.", more: r.why };
  if (r.kind === "close")
    return {
      verdict: `Too close to ${r.line} to call. Ask an immigration attorney.`,
      more: [`We count ${days(r.days)}. The rules don't say whether your last day counts, and USCIS's own examples differ by a day or two.`],
    };
  if (r.kind === "none")
    return left
      ? { verdict: "From these dates, neither bar applies.", more: [`We count ${days(r.days)} of unlawful presence. The 3-year bar takes more than 180.`] }
      : {
          verdict: r.days === 0 ? "You have no unlawful presence yet, from these dates." : `You have ${days(r.days)} of unlawful presence so far.`,
          more: [
            `It passes 180 days on ${dated(r.passes180)}. Leaving after that brings the 3-year bar.`,
            "Don't plan to the last day: USCIS's own examples count a day or two differently.",
          ],
        };
  if (r.through === null)
    return {
      verdict: `Leaving the US now would bring the ${r.years}-year bar.`,
      more: [
        `We count ${days(r.days)} of unlawful presence so far. The ${r.years} years start the day you leave, even on advance parole.`,
        ...(r.years === 3 ? [`From about ${longDate(r.oneYear)}, it would be 10 years.`] : []),
        "Talk to an immigration attorney before you leave. Some people can ask for a waiver first, on Form I-601A.",
      ],
    };
  return r.over
    ? {
        verdict: `The ${r.years}-year bar ended on ${longDate(r.through)}.`,
        more: [`We count ${days(r.days)} of unlawful presence. This stay no longer bars you, unless you applied before that day.`],
      }
    : {
        verdict: `The ${r.years}-year bar applies through ${longDate(r.through)}.`,
        more: [
          `We count ${days(r.days)} of unlawful presence. Until then, you'd need a waiver for a visa, for entry or for a green card.`,
          "The years keep running wherever you are. An application you file before they end stays barred, even if it's decided later.",
        ],
      };
}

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
  const said = r ? answer(r, left) : null;

  const ruler =
    r?.kind === "bar" && r.through !== null && left
      ? { from: left, to: r.through, fromLabel: "Left the US", toLabel: `The ${r.years} years end`, leftWord: "to go", settled: r.over }
      : r?.kind === "none" && left === null
        ? { from, to: r.passes180, fromLabel: cameIn === "dated" ? "I-94 ends" : "Came in", toLabel: "Passes 180 days", leftWord: "to go", settled: false }
        : null;

  const toggle = (key: PresenceStop, on: boolean) => {
    setNone(false);
    setStops((was) => (on ? [...was, key] : was.filter((k) => k !== key)));
  };

  return (
    <div className="ph-no-capture object p-5 sm:p-8" data-ph-no-capture>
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
      <div aria-live="polite" className="mt-6">
        {r?.kind === "error" ? (
          <p className="flex items-start gap-2 border-2 border-border bg-tint p-3 text-base">
            <WarningIcon size={18} weight="bold" className="mt-1 shrink-0" aria-hidden="true" /> {r.message}
          </p>
        ) : said ? (
          <div className="space-y-2 text-base leading-relaxed">
            <p className="font-heading text-2xl font-bold leading-snug">{keepWhole(said.verdict)}</p>
            {said.more.map((line) => (
              <Fragment key={line}>
                {" "}
                <p>{keepWhole(line)}</p>
              </Fragment>
            ))}
          </div>
        ) : null}
      </div>{" "}
      {ruler ? (
        <DateRuler className="mt-6" {...ruler} today={today} emptyHint="" />
      ) : r ? null : (
        <DateRuler className="mt-6" from={null} to={null} fromLabel="From" toLabel="Until" emptyHint={worked ? "Answer the list above" : "Enter your dates"} />
      )}{" "}
      <div className="mt-4">
        <RuleNotes
          items={[
            "INA 212(a)(9)(B)(i)(I): more than 180 days but less than 1 year of unlawful presence, then leaving, bars a person for 3 years from the day they left.",
            "INA 212(a)(9)(B)(i)(II): one year or more bars a person for 10 years from the day they left.",
            "INA 212(a)(9)(C): more than 1 year in all, over any number of stays, then coming back or trying to without being admitted, is a permanent bar. After 10 years outside the US, a person can ask permission to apply again.",
            "USCIS Policy Manual, volume 8, part O, chapter 5: the 3 and 10-year bars count one stay at a time, from April 1, 1997 on.",
            "USCIS Policy Manual, volume 8, part O, chapter 6: the 3 or 10 years start the day a person leaves and run without a break, in or out of the US.",
            "Adjudicator's Field Manual, chapter 40.9.2(b)(1)(E): after an I-94 with an end date, the count starts the next day.",
          ]}
        />
      </div>
    </div>
  );
}
