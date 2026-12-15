"use client";

/**
 * The court clock on /immigration-judges and each court's page: the day a case began and its court, then how long it
 * has been open beside the court's median wait for a decision (src/lib/courtClock.ts holds the rule and its words).
 * The court's page passes its own court; /immigration-judges lets the reader pick one. Nothing typed here leaves the
 * reader's browser.
 */
import { useId, useMemo, useState } from "react";

import { BarRows } from "@/components/data/BarRows";
import { DateInput } from "@/components/forms/DateInput";
import { KeepWhole } from "@/components/ui/keep-whole";
import { Label } from "@/components/ui/label";
import { courtClock, courtClockWords } from "@/lib/courtClock";
import { formatInt } from "@/lib/format";
import { readerToday } from "@/lib/readerToday";

export interface ClockCourt {
  slug: string;
  title: string;
  /** The court's median days from a case's start to its decision; null under the loader's smallest count. */
  median: number | null;
}

const SELECT =
  "mt-1.5 block min-h-11 w-full min-w-0 border-2 border-input bg-background px-3 text-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary";

export function CourtClock({ courts, fy, fixed }: { courts: readonly ClockCourt[]; fy: number; fixed?: string }) {
  const ids = { start: useId(), hint: useId(), court: useId() };
  const [start, setStart] = useState("");
  const [slug, setSlug] = useState(fixed ?? "");
  const today = useMemo(() => readerToday(), []);
  const court = courts.find((c) => c.slug === (fixed ?? slug)) ?? null;
  const clock = court ? courtClock(/^\d{4}-\d{2}-\d{2}$/.test(start) ? start : null, today, court.median) : null;
  const words = clock ? courtClockWords(clock, fy) : null;
  const ahead = !!start && start > today;

  return (
    <div className="object p-5 sm:p-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <Label htmlFor={ids.start}>When the court received the case</Label>{" "}
          <DateInput id={ids.start} value={start} onChange={(e) => setStart(e.target.value)} aria-describedby={ids.hint} className="mt-1.5" />{" "}
          <p id={ids.hint} className="mt-1 text-sm text-muted-foreground">
            The date on the Notice to Appear works too. Nothing you type leaves this page.
          </p>
        </div>{" "}
        {fixed ? null : (
          <div>
            <Label htmlFor={ids.court}>Court</Label>{" "}
            <select id={ids.court} value={slug} onChange={(e) => setSlug(e.target.value)} className={SELECT}>
              <option value="">Pick the court</option>
              {courts.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>{" "}
      <div aria-live="polite" className="mt-5">
        {clock && words && court ? (
          <>
            <p className="font-heading text-xl font-bold leading-snug">
              <KeepWhole>{words.headline}</KeepWhole>
            </p>{" "}
            <BarRows
              className="mt-4"
              label="This case's days open beside the court's median"
              rows={[
                { key: "case", label: "This case", value: clock.days, text: `${formatInt(clock.days)} days`, tone: "primary" },
                { key: "median", label: `${court.title} median`, value: clock.median, text: `${formatInt(clock.median)} days`, tone: "blue" },
              ]}
            />{" "}
            <p className="mt-4 text-base leading-relaxed text-soft">
              <KeepWhole>{words.detail}</KeepWhole>
            </p>
          </>
        ) : court && court.median === null ? (
          <p className="text-base text-soft">{`This court decided too few cases in FY${fy} for a median.`}</p>
        ) : ahead ? (
          <p className="text-base text-soft">That day is still ahead. Enter the day the case began.</p>
        ) : null}
      </div>
    </div>
  );
}
