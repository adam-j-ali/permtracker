"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRightIcon, CheckIcon, CompassIcon, HourglassMediumIcon, InfoIcon, UserIcon } from "@phosphor-icons/react";

import { monthYear, shortDate } from "@convex/lib/months";
import { buttonVariants } from "@/components/ui/button";
import { lineSlug } from "@/lib/bulletinLines";
import { LINE_COUNTRIES, LINE_COUNTRY_LABEL } from "@/lib/greenCardLine";
import { parseCutoff, type CountryKey } from "@/lib/perm";
import { cn } from "@/lib/utils";
import {
  chooseCategories,
  type Answers,
  type CategoryCode,
  type JobRequirement,
  type Qualification,
  type Sponsor,
} from "@/lib/visaChooser";
import { keepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";
import { placeInLineHref } from "@/lib/placeInLine";

/** A category with its own page for how long USCIS takes with it. */
const TIME_PAGE: Partial<Record<CategoryCode, string>> = { EB2NIW: "/niw-processing-time" };

const SELECT_CLASS =
  "mt-2 block min-h-[44px] w-full min-w-0 border-2 border-input bg-background px-3 py-2 text-base font-bold focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2";
const OPTION_CLASS =
  "flex min-h-[44px] cursor-pointer items-center gap-3 border-2 border-input bg-background px-3 py-2 text-base has-[:checked]:bg-tint has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary";

const SPONSORS: Array<{ value: Sponsor; label: string }> = [
  { value: "employer", label: "A US employer offering me a job" },
  { value: "self", label: "Nobody, I'd file for myself" },
  { value: "family", label: "A US citizen or green card holder in my family" },
  { value: "investment", label: "My own investment in a US business" },
];

const JOBS: Array<{ value: JobRequirement; label: string }> = [
  { value: "advanced", label: "A master's or higher, or a bachelor's plus five years' progressive experience" },
  { value: "bachelors", label: "A bachelor's degree" },
  { value: "two-years", label: "At least two years of training or experience, no degree" },
  { value: "under-two", label: "Less than two years of training or experience" },
];

const QUALS: Array<{ value: Qualification; label: string }> = [
  { value: "advanced", label: "A master's degree or doctorate" },
  { value: "bachelors5", label: "A bachelor's plus five years' progressive experience in the field" },
  { value: "bachelors", label: "A bachelor's degree" },
  { value: "two-years", label: "Two or more years of training or experience" },
  { value: "under-two", label: "Less than that" },
];

const STATEMENTS: Array<{ key: keyof Pick<Answers, "acclaim" | "researcher" | "multinational" | "exceptional" | "nationalInterest">; label: string }> = [
  { key: "acclaim", label: "I have sustained national or international acclaim in my field, such as a major award or several of the regulation's criteria" },
  { key: "researcher", label: "I'm internationally recognized as outstanding in an academic field, with at least three years of teaching or research" },
  { key: "multinational", label: "I worked at least one of the last three years abroad as a manager or executive for this employer's affiliate" },
  { key: "exceptional", label: "My expertise is significantly above what's ordinarily encountered in my field" },
  { key: "nationalInterest", label: "My work has substantial merit and national importance, and I'm well positioned to advance it" },
];

function Radios<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
}: {
  legend: string;
  name: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-heading text-lg font-bold">{legend}</legend>{" "}
      <div className="mt-3 grid grid-cols-1 gap-2 [&>*]:min-w-0">
        {options.map((o) => (
          <Fragment key={o.value}>
            {" "}
            <label className={OPTION_CLASS}>
              <input
                type="radio"
                name={name}
                value={o.value}
                checked={value === o.value}
                onChange={() => onChange(o.value)}
                className="h-5 w-5 shrink-0 accent-primary"
              />{" "}
              <span>{keepWhole(o.label)}</span>
            </label>
          </Fragment>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * `sponsor` sets who the chooser starts with: the self-petition page opens it on "self" (no employer), the same
 * chooser and the same rules as /tools/which-green-card.
 */
/** The newest bulletin's final action dates, for each fit's line (the page reads it; null when it couldn't). */
export interface ChooserBulletin {
  month: string;
  finalAction: Record<string, Partial<Record<CountryKey, string>>>;
}

/** What a category spares you, green, or what it still needs, yellow: colour by meaning. */
function FactChip({ ok, yes, no }: { ok: boolean; yes: string; no: string }) {
  return (
    <li
      className={cn(
        // Ink on the chip's light fill by value: the theme's text colour turns light in dark mode (axe, Dec 9 2026).
        "inline-flex items-center gap-1.5 border-2 border-[#141414] px-2 py-0.5 text-sm font-semibold text-[#141414]",
        ok ? "bg-[#8FD694]" : "bg-[#F5D76E]",
      )}
    >
      {ok ? <CheckIcon aria-hidden="true" weight="bold" className="size-4" /> : <HourglassMediumIcon aria-hidden="true" weight="bold" className="size-4" />}
      {ok ? yes : no}
    </li>
  );
}

export function VisaChooser({
  className,
  sponsor = "employer",
  bulletin = null,
}: {
  className?: string;
  sponsor?: Answers["sponsor"];
  bulletin?: ChooserBulletin | null;
}) {
  const uid = useId();
  const [a, setA] = useState<Answers>({
    sponsor,
    job: "bachelors",
    qualification: "bachelors",
    acclaim: false,
    researcher: false,
    multinational: false,
    exceptional: false,
    nationalInterest: false,
  });
  const [country, setCountry] = useState<CountryKey>("worldwide");
  const [touched, setTouched] = useState(false);
  const counted = useRef(false);
  const set = <K extends keyof Answers>(k: K, v: Answers[K]) => {
    setTouched(true);
    setA((prev) => ({ ...prev, [k]: v }));
  };
  const result = useMemo(() => chooseCategories(a), [a]);
  // Once a visit, after the visitor has answered and settled: whether any fit skips PERM, and the page that sent
  // them (SkipTheWait's ?from=), so how many the skip-the-wait doors would serve is counted before anything more.
  useEffect(() => {
    if (!touched || counted.current) return;
    const t = window.setTimeout(() => {
      counted.current = true;
      const from = new URLSearchParams(window.location.search).get("from") || "direct";
      const skips = result.fits.filter((f) => !f.needsPerm).map((f) => f.code);
      analytics.capture("skip_check_result", { from, skip: skips.length > 0, fits: skips });
    }, 2000);
    return () => window.clearTimeout(t);
  }, [touched, result]);

  return (
    <div className={cn("object", className)}>
      <div className="flex items-start gap-3 border-b-2 border-border bg-muted/40 p-4 sm:px-8">
        <InfoIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{" "}
        <p className="text-base leading-relaxed">
          This matches your answers against the regulation&apos;s definitions. It isn&apos;t legal advice: whether a case
          meets a definition is USCIS&apos;s decision on the evidence, and an immigration attorney reads that evidence.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-8 p-6 [&>*]:min-w-0 sm:p-8">
        <Radios legend="Who would sponsor you?" name={`${uid}-sponsor`} options={SPONSORS} value={a.sponsor} onChange={(v) => set("sponsor", v)} />{" "}
        {a.sponsor === "employer" ? (
          <Radios legend="What does the job require at minimum?" name={`${uid}-job`} options={JOBS} value={a.job} onChange={(v) => set("job", v)} />
        ) : null}{" "}
        <Radios legend="What do you hold?" name={`${uid}-qual`} options={QUALS} value={a.qualification} onChange={(v) => set("qualification", v)} />{" "}
        <fieldset className="min-w-0">
          <legend className="font-heading text-lg font-bold">Tick any that are true</legend>{" "}
          <div className="mt-3 grid grid-cols-1 gap-2 [&>*]:min-w-0">
            {STATEMENTS.map((s) => (
              <Fragment key={s.key}>
                {" "}
                <label className={OPTION_CLASS}>
                  <input
                    type="checkbox"
                    checked={a[s.key]}
                    onChange={(e) => set(s.key, e.target.checked)}
                    className="h-5 w-5 shrink-0 accent-primary"
                  />{" "}
                  <span>{keepWhole(s.label)}</span>
                </label>
              </Fragment>
            ))}
          </div>
        </fieldset>{" "}
        <div className="max-w-sm">
          <label htmlFor={`${uid}-country`} className="font-heading text-lg font-bold">
            Country of chargeability
          </label>
          <select id={`${uid}-country`} value={country} onChange={(e) => setCountry(e.target.value as CountryKey)} className={SELECT_CLASS}>
            {LINE_COUNTRIES.map((c) => (
              <option key={c} value={c}>
                {LINE_COUNTRY_LABEL[c]}
              </option>
            ))}
          </select>{" "}
          <p className="mt-1 text-sm text-muted-foreground">Usually your country of birth. It only changes the links below.</p>
        </div>
      </div>

      <section className="border-t-2 border-border p-6 sm:p-8" aria-live="polite" aria-labelledby={`${uid}-result`}>
        {/* The verdict first, large: how many fit, and what they spare you. */}
        <div className="flex items-start gap-4">
          <span
            aria-hidden="true"
            className={cn(
              "flex size-12 shrink-0 items-center justify-center border-2 border-foreground",
              result.fits.length ? "bg-primary text-primary-foreground shadow-hard-sm" : "bg-card",
            )}
          >
            {result.fits.length ? <CheckIcon weight="bold" className="size-7" /> : <CompassIcon weight="bold" className="size-7" />}
          </span>{" "}
          <div className="min-w-0">
            <h2 id={`${uid}-result`} className="font-heading text-2xl font-bold leading-tight sm:text-3xl">
              {result.fits.length === 0
                ? "No employment category matches these answers"
                : result.fits.length === 1
                  ? "One category could fit you"
                  : `${result.fits.length} categories could fit you`}
            </h2>{" "}
            {result.fits.length && result.fits.every((f) => !f.needsPerm) ? (
              <p className="mt-1 text-lg leading-snug">
                {result.fits.length === 1 ? "It skips PERM" : "Each one skips PERM"}
                {result.fits.every((f) => !f.needsJobOffer) ? ": no employer, no labor market test, you can file yourself." : "."}
              </p>
            ) : null}
          </div>
        </div>{" "}
        {result.fits.length ? (
          <ul className="mt-6 grid grid-cols-1 items-start gap-5 [&>*]:min-w-0 md:grid-cols-2">
            {result.fits.map((f) => {
              const cell = bulletin ? parseCutoff(bulletin.finalAction[f.bulletin]?.[country]) : null;
              return (
                <li key={f.code} className="flex flex-col border-2 border-foreground bg-card shadow-hard-sm">
                  <div className="border-b-2 border-foreground bg-tint px-5 py-4">
                    <h3 className="font-heading text-xl font-bold leading-snug sm:text-2xl" translate="no">
                      {f.name}
                    </h3>{" "}
                    <ul className="mt-3 flex flex-wrap gap-2" aria-label="What it needs">
                      <FactChip ok={!f.needsPerm} yes="No PERM" no="PERM first" />{" "}
                      <FactChip ok={!f.needsJobOffer} yes="No job offer" no="Job offer needed" />{" "}
                      <li className="inline-flex items-center gap-1.5 border-2 border-foreground bg-card px-2 py-0.5 text-sm font-semibold">
                        <UserIcon aria-hidden="true" weight="bold" className="size-4" />
                        {f.whoFiles.startsWith("You") ? "You can file" : "Your employer files"}
                      </li>
                    </ul>
                  </div>{" "}
                  <div className="flex flex-1 flex-col p-5">
                    <p className="border-l-4 border-primary pl-3 text-base leading-relaxed">{keepWhole(f.why)}</p>{" "}
                    {cell ? (
                      <div className="mt-4 border-2 border-foreground bg-foreground px-4 py-3 text-background">
                        <p className="text-sm opacity-90">{`Its line for ${LINE_COUNTRY_LABEL[country]}, ${monthYear(bulletin!.month) ?? bulletin!.month} bulletin`}</p>{" "}
                        <p className="mt-1 font-mono text-2xl font-bold leading-tight">
                          {cell.kind === "current" ? "Current" : cell.kind === "unavailable" ? "Unavailable" : (shortDate(cell.iso) ?? cell.iso)}
                        </p>{" "}
                        <p className="mt-1 text-sm opacity-90">
                          {cell.kind === "current"
                            ? "No wait for a visa number: anyone can file."
                            : cell.kind === "unavailable"
                              ? "No visa numbers this month, for anyone."
                              : "Final action date: a priority date before it is current."}
                        </p>
                      </div>
                    ) : null}{" "}
                    <div className="flex flex-wrap gap-2 pt-5">
                      <Link
                        href={`/visa-bulletin/categories/${lineSlug(f.bulletin, country)}`}
                        className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}
                      >
                        This line in the bulletin <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                      </Link>{" "}
                      {f.bulletin !== "EB1" ? (
                        <Link
                          href={placeInLineHref({ category: f.bulletin, country })}
                          className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}
                        >
                          People ahead in it <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : null}{" "}
                      {TIME_PAGE[f.code] ? (
                        <Link href={TIME_PAGE[f.code]!} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}>
                          How long USCIS takes <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                        </Link>
                      ) : null}
                    </div>{" "}
                    <p className="mt-4 text-sm text-soft">{`The rule: ${f.rule}`}</p>
                  </div>{" "}
                </li>
              );
            })}
          </ul>
        ) : null}{" "}
        {result.notes.length ? (
          <ul className="mt-5 list-disc space-y-2 pl-5 text-base leading-relaxed text-soft">
            {result.notes.map((n) => (
              <Fragment key={n}>
                {" "}
                <li>{keepWhole(n)}</li>
              </Fragment>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
