"use client";

import { useId } from "react";

import { Button } from "@/components/ui/button";
import { usePickedLine } from "@/components/bulletin/PickedLine";
import { type FigureTrend, TrendChip } from "@/components/data/FigureRow";
import { CATEGORY_LABEL, COUNTRY_LABEL } from "@/lib/bulletinNext";
import type { CountryKey } from "@/lib/perm";
import { FIELD_BOX } from "@/lib/fieldBox";

export interface PickCutoffRow {
  category: string;
  country: CountryKey;
  /** The newest bulletin's cutoffs, already in words. */
  finalAction: string;
  datesForFiling: string;
  /** The final action date's move from the month before; null when it stayed where it was or either month lacks the line. */
  trend: FigureTrend | null;
  held: boolean;
}

/** What the cutoff means for a priority date, by what the bulletin prints in the cell. */
function explain(cutoff: string | undefined): string {
  if (!cutoff || cutoff === "not listed") return "";
  if (cutoff === "Current") return "Every priority date qualifies this month. ";
  if (cutoff === "Unavailable") return "No visa numbers are being issued in this line this month. ";
  return "A green card can be approved for priority dates before this one. ";
}

const CONTROL =
  `mt-1 block w-full ${FIELD_BOX}`;

/**
 * The bulletin's answer for one reader: pick a category and a country of birth, and the newest final action cutoff is
 * the biggest thing on the screen. The first choice (EB-2, everyone else) is in the served page.
 */
export function PickCutoff({ rows, month }: { rows: readonly PickCutoffRow[]; month: string }) {
  const id = useId();
  const categories = [...new Set(rows.map((r) => r.category))];
  const countries = [...new Set(rows.map((r) => r.country))];
  const picked = usePickedLine();
  const category = categories.includes(picked.category) ? picked.category : categories[0]!;
  const country = countries.includes(picked.country) ? picked.country : countries[0]!;
  const { setCategory, setCountry } = picked;
  const row = rows.find((r) => r.category === category && r.country === country);
  const countryName = (c: CountryKey) => (c === "worldwide" ? "All other countries" : COUNTRY_LABEL[c]);

  return (
    <div className="object mt-6 max-w-3xl p-4 sm:p-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
        <div>
          <label htmlFor={`${id}-category`} className="text-sm font-semibold">
            Your category
          </label>{" "}
          <select id={`${id}-category`} value={category} onChange={(e) => setCategory(e.target.value)} className={CONTROL}>
            {categories.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABEL[c] ?? c}
              </option>
            ))}
          </select>
        </div>{" "}
        <div>
          <label htmlFor={`${id}-country`} className="text-sm font-semibold">
            Your country of birth
          </label>{" "}
          <select id={`${id}-country`} value={country} onChange={(e) => setCountry(e.target.value as CountryKey)} className={CONTROL}>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c)}
              </option>
            ))}
          </select>
        </div>
      </div>{" "}
      <div aria-live="polite" className="mt-4">
        <p className="text-sm font-bold text-muted-foreground">Final action date, {month} bulletin</p>{" "}
        <p className="mt-1 font-mono text-4xl font-bold leading-tight tabular-nums sm:text-5xl">{row?.finalAction ?? "not listed"}</p>{" "}
        {row?.trend ? (
          <p className="mt-2 text-base">
            <TrendChip trend={row.trend} className="mr-1" />{" "}
            since last month
          </p>
        ) : row?.held ? (
          <p className="mt-2 text-base">The same as last month</p>
        ) : null}{" "}
        <p className="mt-2 text-base leading-relaxed text-soft">
          {explain(row?.finalAction)}
        </p>{" "}
        <p className="mt-1 text-base leading-relaxed text-soft">
          {`Dates for filing: ${row?.datesForFiling ?? "not listed"}. From the State Department's ${month} visa bulletin.`}
        </p>
      </div>
      {/* The next step sits under the answer, so the alert isn't a screenful of history away. */}
      <div className="mt-4 flex flex-wrap items-center gap-x-6">
        <Button asChild className="h-auto min-h-11 whitespace-normal py-2">
          <a href="#bulletin-alert">Email me when the cutoff moves</a>
        </Button>{" "}
        <a href="#compare" className="link inline-flex min-h-11 items-center">
          Compare countries over time
        </a>
      </div>
    </div>
  );
}
