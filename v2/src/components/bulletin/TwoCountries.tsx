"use client";

import { useId, useState } from "react";

import { FinePrint } from "@/components/data/FinePrint";
import { CATEGORY_LABEL, COUNTRY_LABEL } from "@/lib/bulletinNext";
import type { CountryKey, Cutoff } from "@/lib/perm";
import { gapWords } from "@/lib/placeInLine";
import { daysBetween } from "@/lib/time";

/** State's rules of chargeability, 22 CFR 42.12, read Dec 23 2026. The two exceptions are quoted word for word. A
 * parent not using a child's country is USCIS's Policy Manual, volume 7, part A, chapter 6, read the same day. */
const RULE_URL = "https://www.ecfr.gov/current/title-22/chapter-I/subchapter-E/part-42/subpart-B/section-42.12";
const USCIS_URL = "https://www.uscis.gov/policy-manual/volume-7-part-a-chapter-6";
const SPOUSE_RULE =
  "If necessary to prevent the separation of husband and wife, an immigrant spouse, including a spouse born in a dependent area, may be charged to a foreign state to which a spouse is chargeable if accompanying or following to join the spouse, in accordance with INA 202(b)(2).";
const CHILD_RULE =
  "If necessary to prevent the separation of a child from the alien parent or parents, an immigrant child, including a child born in a dependent area, may be charged to the same foreign state to which a parent is chargeable if the child is accompanying or following to join the parent, in accordance with INA 202(b)(1).";

export interface TwoCountriesRow {
  category: string;
  country: CountryKey;
  /** The newest bulletin's cutoffs, already in words. */
  finalAction: string;
  datesForFiling: string;
  /** The final action cutoff itself, for the sentence that compares two. */
  cutoff: Cutoff | null;
}

/** Which country's final action cutoff is further along, and by how much; null when a line is closed or unlisted. */
export function compareWords(mine: { country: CountryKey; cutoff: Cutoff | null }, theirs: { country: CountryKey; cutoff: Cutoff | null }): string | null {
  const [a, b] = [mine.cutoff, theirs.cutoff];
  if (mine.country === theirs.country || !a || !b || a.kind === "unavailable" || b.kind === "unavailable") return null;
  const name = (c: CountryKey) => (c === "worldwide" ? "all other countries" : COUNTRY_LABEL[c]);
  if (a.kind === "current" && b.kind === "current") return "This month the line is current for both, so neither has a cutoff to wait for.";
  if (a.kind === "current" || b.kind === "current") return `This month the line is current for ${name(a.kind === "current" ? mine.country : theirs.country)}: every priority date in it is.`;
  const days = daysBetween(a.iso, b.iso);
  if (days === 0) return "This month both have the same final action cutoff.";
  const [later, earlier] = days > 0 ? [theirs, mine] : [mine, theirs];
  return `The final action cutoff for ${name(later.country)} is ${Math.abs(days) < 31 ? "" : "about "}${gapWords(Math.abs(days))} later than for ${name(earlier.country)}, so it reaches newer priority dates.`;
}

const CONTROL =
  "mt-1 block min-h-11 w-full min-w-0 border-2 border-input bg-card px-3 text-base focus-visible:ring-2 focus-visible:ring-primary";

/**
 * One category's cutoffs for two countries of birth side by side, for a couple or a family who may be able to use
 * either. It prints what the bulletin prints and says which cutoff is later; whether a family may use it is the rule below.
 */
export function TwoCountries({ rows, month }: { rows: readonly TwoCountriesRow[]; month: string }) {
  const id = useId();
  const categories = [...new Set(rows.map((r) => r.category))];
  const countries = [...new Set(rows.map((r) => r.country))];
  const [category, setCategory] = useState(categories.includes("EB2") ? "EB2" : categories[0]!);
  const [mine, setMine] = useState<CountryKey>("india");
  const [theirs, setTheirs] = useState<CountryKey>("worldwide");
  const cell = (country: CountryKey) => rows.find((r) => r.category === category && r.country === country);

  const select = (label: string, key: string, value: string, set: (v: string) => void, options: readonly string[], name: (v: string) => string) => (
    <div>
      <label htmlFor={`${id}-${key}`} className="text-sm font-semibold">
        {label}
      </label>{" "}
      <select id={`${id}-${key}`} value={value} onChange={(e) => set(e.target.value)} className={CONTROL}>
        {options.map((o) => (
          <option key={o} value={o}>
            {name(o)}
          </option>
        ))}
      </select>
    </div>
  );
  const compared = compareWords({ country: mine, cutoff: cell(mine)?.cutoff ?? null }, { country: theirs, cutoff: cell(theirs)?.cutoff ?? null });
  const countryName = (c: string) => COUNTRY_LABEL[c as CountryKey];

  return (
    <div className="max-w-3xl">
      {/* The category takes its own row: its longest name is cut in a third of the width. */}
      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0 sm:[&>*:first-child]:col-span-2">
        {select("Category", "category", category, setCategory, categories, (c) => CATEGORY_LABEL[c] ?? c)}{" "}
        {select("Your country of birth", "mine", mine, (v) => setMine(v as CountryKey), countries, countryName)}{" "}
        {select("Spouse's or parent's birth country", "theirs", theirs, (v) => setTheirs(v as CountryKey), countries, countryName)}
      </div>{" "}
      <p className="mt-4 text-lg font-semibold leading-relaxed empty:hidden" aria-live="polite">
        {compared}
      </p>{" "}
      <table className="mt-4 w-full table-fixed border-t-2 border-[var(--object-border)] text-left text-sm">
        <caption className="sr-only">{`${CATEGORY_LABEL[category] ?? category} cutoffs for two countries, ${month} visa bulletin`}</caption>
        <thead>
          <tr className="border-b-2 border-border">
            <th scope="col" className="py-2 pr-3 font-bold">
              {month}{" "}
            </th>
            <th scope="col" className="py-2 pr-3 font-bold">
              {countryName(mine)}{" "}
            </th>
            <th scope="col" className="py-2 font-bold">
              {countryName(theirs)}{" "}
            </th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["finalAction", "Final action"],
              ["datesForFiling", "Dates for filing"],
            ] as const
          ).map(([chart, label]) => (
            <tr key={chart} className="border-b border-border">
              <th scope="row" className="py-3 pr-3 font-semibold">
                {label}{" "}
              </th>
              <td className="py-3 pr-3 font-mono">{cell(mine)?.[chart] ?? "not listed"} </td>
              <td className="py-3 font-mono">{cell(theirs)?.[chart] ?? "not listed"} </td>
            </tr>
          ))}
        </tbody>
      </table>{" "}
      <p className="mt-4 text-base leading-relaxed">
        A husband or wife may use the other&apos;s country of birth when they immigrate together or one follows the other.
      </p>{" "}
      <p className="mt-2 text-base leading-relaxed">
        A child may use a parent&apos;s country of birth, but a parent can&apos;t use a child&apos;s (
        <a href={USCIS_URL} target="_blank" rel="noopener noreferrer" className="link">
          USCIS Policy Manual, opens in a new tab
        </a>
        ).
      </p>{" "}
      <p className="mt-2 text-base leading-relaxed text-soft">
        Other exceptions exist.{" "}
        <a href={RULE_URL} target="_blank" rel="noopener noreferrer" className="link">
          22 CFR 42.12, all the rules (opens in a new tab)
        </a>
      </p>{" "}
      <FinePrint summary="The rule in State's words" className="mt-2">
        <blockquote>{SPOUSE_RULE}</blockquote>{" "}
        <blockquote className="mt-3">{CHILD_RULE}</blockquote>{" "}
        <p className="mt-3">
          <a href={RULE_URL} target="_blank" rel="noopener noreferrer" className="link inline-flex min-h-11 items-center">
            22 CFR 42.12, rules of chargeability (opens in a new tab)
          </a>
        </p>
      </FinePrint>
    </div>
  );
}
