"use client";

import { useId, useMemo, useState } from "react";
import { WarningIcon } from "@phosphor-icons/react";

import { longDate } from "@convex/lib/months";
import { DateInput } from "@/components/forms/DateInput";
import { Label } from "@/components/ui/label";
import { DateRuler } from "@/components/tools/DateRuler";
import { RuleNotes } from "@/components/tools/RuleNotes";
import { DAYS_OUTSIDE_MAX, h1bSixYear, permVerdict, type H1bSixYear } from "@/lib/h1bSixYear";
import { formatInt } from "@/lib/format";
import { KeepWhole } from "@/components/ui/keep-whole";
import { readerToday } from "@/lib/readerToday";

/**
 * The H-1B six-year limit against the PERM 365-day rule.
 *
 * Three inputs, all optional past the first: the day H-1B status began, days
 * spent outside the country (recapturable), and the PERM's filing date or
 * the date it is planned for. The answer is two dates and a verdict on the
 * third input, with the citations under it. Warnings sit above the dates:
 * a date computed from a doubtful input must not read as more certain than
 * the doubt about the input.
 */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** "June 30, 2026", with no time zone arithmetic, so every reader sees the same day. */
const long = (iso: string) => longDate(iso) ?? iso;

export function H1bMaxOutCalculator() {
  const startId = useId();
  const outsideId = useId();
  const permId = useId();
  const [start, setStart] = useState("");
  const [outside, setOutside] = useState("");
  const [perm, setPerm] = useState("");
  const today = useMemo(() => readerToday(), []);

  const result = useMemo((): H1bSixYear | null => {
    if (!DATE_RE.test(start)) return null;
    // A year still being typed is 0002 for a moment: nothing to answer yet.
    if (start < "1000") return null;
    return h1bSixYear({ start, daysOutside: outside.trim() === "" ? 0 : Number(outside), ...(DATE_RE.test(perm) && perm >= "1000" ? { permFiled: perm } : {}) }, today);
  }, [start, outside, perm, today]);

  return (
    <div className="object p-5 sm:p-8">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 [&>*]:min-w-0">
        <div>
          <Label htmlFor={startId}><KeepWhole>{"First day of H-1B status"}</KeepWhole></Label>{" "}
          <DateInput id={startId} value={start} onChange={(e) => setStart(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground"><KeepWhole>{"Or the earliest H-1B or L-1 start if the six years combine."}</KeepWhole></p>
        </div>{" "}
        <div>
          <Label htmlFor={outsideId}>Days outside the U.S. (optional)</Label>{" "}
          <input
            id={outsideId}
            type="number"
            inputMode="numeric"
            min={0}
            max={DAYS_OUTSIDE_MAX}
            value={outside}
            onChange={(e) => setOutside(e.target.value)}
            placeholder="0"
            className="mt-1.5 min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          />{" "}
          <p className="mt-1 text-sm text-muted-foreground"><KeepWhole>{"Time abroad during H-1B status can be recaptured."}</KeepWhole></p>
        </div>{" "}
        <div>
          <Label htmlFor={permId}>PERM filing date (optional)</Label>{" "}
          <DateInput id={permId} value={perm} onChange={(e) => setPerm(e.target.value)} className="mt-1.5" />{" "}
          <p className="mt-1 text-sm text-muted-foreground">Filed, or the date it&apos;s planned for.</p>
        </div>
      </div>{" "}

      <DateRuler
        className="mt-6"
        remind="H-1B limit"
        from={result?.ok ? start : null}
        to={result?.ok ? result.r.maxOutDate : null}
        fromLabel="H-1B status began"
        toLabel={Number(outside) > 0 ? "Six years end, with days recaptured" : "Six years end"}
        today={today}
        marks={
          result?.ok
            ? [
                { at: result.r.permFileBy, label: "File the PERM by", tone: "warn" as const },
                ...(result.r.perm
                  ? [{ at: result.r.perm.filed, label: "PERM filed", tone: result.r.perm.qualifies ? ("good" as const) : ("warn" as const) }]
                  : []),
              ]
            : []
        }
        emptyHint="Enter the first day of H-1B status"
      />{" "}

      {result && !result.ok ? (
        <p className="mt-5 flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
          <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {result.error}
        </p>
      ) : null}{" "}

      {result?.ok ? (
        <div className="mt-4">
          {result.warnings.length > 0 ? (
            <ul className="mb-4 space-y-2">
              {result.warnings.map((w) => (
                <li key={w} className="flex items-start gap-2 bg-tint p-3 text-sm border-2 border-border">
                  <WarningIcon size={18} weight="bold" className="mt-0.5 shrink-0" aria-hidden="true" /> {w}
                </li>
              ))}
            </ul>
          ) : null}{" "}
          {result.r.perm ? (
            <dl className="mb-2 border-y-2 border-border">
              <div className="grid grid-cols-1 gap-y-1 border-b-2 border-border [&>*]:min-w-0 py-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-baseline sm:gap-x-4">
                <dt className="text-base">
                  A PERM filed {long(result.r.perm.filed)} is {formatInt(result.r.perm.daysBeforeMaxOut)} days before the limit
                </dt>{" "}
                <dd className={`font-heading text-xl font-bold ${result.r.perm.qualifies ? "" : "text-muted-foreground"}`}>
                  {permVerdict(result.r.perm)}
                </dd>
              </div>
            </dl>
          ) : null}{" "}
          <RuleNotes items={result.r.citations} />
        </div>
      ) : null}
    </div>
  );
}
