"use client";

import { Fragment, useEffect, useId, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { IntentLink } from "@/components/ui/intent-link";
import {
  ArrowCounterClockwiseIcon,
  ArrowLeftIcon,
  ArrowRightIcon,
  CheckIcon,
  CompassIcon,
  HourglassMediumIcon,
  InfoIcon,
  UserIcon,
} from "@phosphor-icons/react";

import { monthYear, shortDate } from "@convex/lib/months";
import { quizFromOf } from "@convex/lib/quizResults";
import { ProgressStrip } from "@/components/ui/progress-strip";
import { Button, buttonVariants } from "@/components/ui/button";
import { convexSiteUrl } from "@/lib/convexSite";
import { lineSlug } from "@/lib/bulletinLines";
import { PLAN_CATEGORIES } from "@/lib/planQuery";
import { NextTool } from "@/components/tools/NextTool";
import { planLineHref } from "@/components/tools/planner/planUrl";
import { LINE_COUNTRIES, LINE_COUNTRY_LABEL } from "@/lib/greenCardLine";
import { parseCutoff, type CountryKey } from "@/lib/perm";
import { cn } from "@/lib/utils";
import {
  chooseCategories,
  type Answers,
  type CategoryCode,
  type Fit,
  type JobRequirement,
  type Qualification,
  type Sponsor,
} from "@/lib/visaChooser";
import { keepWhole } from "@/components/ui/keep-whole";
import { analytics } from "@/lib/analytics";
import { placeInLineHref } from "@/lib/placeInLine";
import { SECTION_TITLE } from "@/lib/pageTitle";
import { FIELD_BOX } from "@/lib/fieldBox";

/** A category with its own page for how long USCIS takes with it. */
const TIME_PAGE: Partial<Record<CategoryCode, string>> = { EB2NIW: "/niw-processing-time" };

const SELECT_CLASS =
  `mt-2 block w-full ${FIELD_BOX}`;
// The picked option is solid lime with ink on it; the rest stay plain, at one weight so picking never moves a line.
const OPTION_CLASS =
  "flex min-h-[44px] cursor-pointer items-center gap-3 border-2 border-foreground bg-card px-3 py-2 text-base hover:bg-accent has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:checked]:hover:bg-primary has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2";
// A ticked box sits on the lime of its picked option, so it takes the ink that reads on lime in both themes.
const INPUT_CLASS = "h-5 w-5 shrink-0 accent-primary-foreground";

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

type StatementKey = keyof Pick<Answers, "acclaim" | "researcher" | "multinational" | "exceptional" | "nationalInterest">;

const STATEMENTS: Array<{ key: StatementKey; label: string }> = [
  { key: "acclaim", label: "I'm one of the top people in my field, with proof like a major award, or several things like prizes, press about my work, judging others' work and a high salary" },
  { key: "researcher", label: "I'm a researcher or professor known outside my country for strong work, with at least 3 years of research or teaching" },
  { key: "multinational", label: "In at least 1 of the last 3 years I worked abroad as a manager or executive for a company tied to the US employer" },
  { key: "exceptional", label: "My skill is well above most people's in my field, with proof like 10 years' experience, a license, a high salary or awards" },
  { key: "nationalInterest", label: "My work matters to the US as a whole, like health, science, technology or the economy, and I have a record of doing it" },
];

const NO_TICKS: Record<StatementKey, boolean> = {
  acclaim: false,
  researcher: false,
  multinational: false,
  exceptional: false,
  nationalInterest: false,
};

type Step = "sponsor" | "job" | "qualification" | "statements";
type Screen = Step | "result";

/** Each question's words, and the line under it that says what it's for. */
const QUESTION: Record<Step, { legend: string; hint: string }> = {
  sponsor: { legend: "Who would sponsor you?", hint: "The person or business that would file for you." },
  job: { legend: "What does the job require at minimum?", hint: "The employer sets this on the PERM, and on a PERM the job decides the category." },
  qualification: { legend: "What do you hold?", hint: "Your own highest, whatever the job asks for." },
  statements: { legend: "Do any of these sound like you?", hint: "Tick any that fit, or none. You don't need proof yet; it's a first look." },
};

/** The questions in order: the job's is asked only when an employer sponsors (and counted until the sponsor is picked). */
function stepsFor(sponsor: Sponsor | null): Step[] {
  return sponsor === null || sponsor === "employer" ? ["sponsor", "job", "qualification", "statements"] : ["sponsor", "qualification", "statements"];
}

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

/** Which question of how many, drawn as every flow draws its progress. */
function Progress({ at, of }: { at: number; of: number }) {
  const words = `Question ${at} of ${of}`;
  return <ProgressStrip label="Questions" share={at / of} done={(at - 1) / of} words={words} valueText={words} />;
}

function Radios<T extends string>({
  name,
  options,
  value,
  onChange,
}: {
  name: string;
  options: Array<{ value: T; label: string }>;
  value: T | null;
  onChange: (v: T) => void;
}) {
  return (
    <div className="mt-4 grid grid-cols-1 gap-2 [&>*]:min-w-0">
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
              className={INPUT_CLASS}
            />{" "}
            <span>{keepWhole(o.label)}</span>
          </label>
        </Fragment>
      ))}
    </div>
  );
}

/**
 * Counts a quiz left before its result: only the screen it was left on (convex/quizResults.ts recordLeft), so the
 * admin page shows where people stop. Sent as the page goes away, so it never waits; a count that can't be sent is lost.
 */
function countLeft(screen: Step) {
  const url = convexSiteUrl("/quiz/left");
  if (!url) return;
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ screen }),
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * Counts a finished quiz, once a run: the analytics event (whether any fit skips PERM, and the page that sent the
 * visitor, SkipTheWait's ?from=), and the anonymous count by result and opening page (convex/quizResults.ts). A count
 * that can't be sent is lost; the quiz never waits on it.
 */
function countFinish(fits: Fit[], a: Answers) {
  const raw = new URLSearchParams(window.location.search).get("from");
  const skips = fits.filter((f) => !f.needsPerm).map((f) => f.code);
  analytics.capture("skip_check_result", { from: raw || "direct", skip: skips.length > 0, fits: skips });
  const url = convexSiteUrl("/quiz/result");
  if (!url) return;
  void fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // Each answer is counted on its own on the server (convex/lib/quizResults.ts quizAnswerRows), never together.
    body: JSON.stringify({
      fits: fits.map((f) => f.code),
      from: quizFromOf(raw),
      answers: {
        sponsor: a.sponsor,
        job: a.sponsor === "employer" ? a.job : null,
        qualification: a.qualification,
        statements: (Object.keys(NO_TICKS) as StatementKey[]).filter((k) => a[k]),
      },
    }),
    keepalive: true,
  }).catch(() => undefined);
}

/**
 * Which employment green card categories could fit: one question a screen under a light progress line, Back on every
 * screen after the first, then the answer with its links and "Start again". The rules are `lib/visaChooser.ts`.
 *
 * The first question renders on the server. Each screen is a fieldset whose legend takes focus when Next or Back
 * moves to it; the answer's heading takes it when the answer opens. `sponsor` starts the first question with that
 * answer picked: the self-petition page opens it on "self", the same quiz and rules as /tools/which-green-card.
 */
export function VisaChooser({
  className,
  sponsor: startSponsor,
  bulletin = null,
}: {
  className?: string;
  sponsor?: Sponsor;
  bulletin?: ChooserBulletin | null;
}) {
  const uid = useId();
  const [sponsor, setSponsor] = useState<Sponsor | null>(startSponsor ?? null);
  const [job, setJob] = useState<JobRequirement | null>(null);
  const [qualification, setQualification] = useState<Qualification | null>(null);
  const [ticks, setTicks] = useState<Record<StatementKey, boolean>>(NO_TICKS);
  const [screen, setScreen] = useState<Screen>("sponsor");
  const [nudge, setNudge] = useState(false);
  const [country, setCountry] = useState<CountryKey>("worldwide");
  const counted = useRef(false);
  const moved = useRef(false);
  // Leaving is counted once a run, after the visitor picked an answer, and never once the quiz finished: a page
  // passed by without an answer isn't a quiz left, and a finish already counts itself.
  const engaged = useRef(false);
  const leftSent = useRef(false);
  const onScreen = useRef<Screen>("sponsor");
  useEffect(() => {
    onScreen.current = screen;
  }, [screen]);
  useEffect(() => {
    const leave = () => {
      const at = onScreen.current;
      if (!engaged.current || counted.current || leftSent.current || at === "result") return;
      leftSent.current = true;
      countLeft(at);
    };
    window.addEventListener("pagehide", leave);
    return () => {
      window.removeEventListener("pagehide", leave);
      // Going to another page inside the site unmounts the quiz without a pagehide.
      leave();
    };
  }, []);
  const focusTarget = useRef<HTMLElement | null>(null);
  const setFocusTarget = (el: HTMLElement | null) => {
    focusTarget.current = el;
  };

  // Focus follows Next, Back and Start again to the new screen's legend (or the answer's heading), never on first load.
  useEffect(() => {
    if (!moved.current) return;
    moved.current = false;
    focusTarget.current?.focus();
  }, [screen]);

  const steps = stepsFor(sponsor);
  const at = screen === "result" ? steps.length : steps.indexOf(screen);
  // The job's answer is read only when an employer sponsors; any other sponsor leaves it unasked.
  const answers: Answers | null =
    sponsor && qualification && (sponsor !== "employer" || job)
      ? { sponsor, job: job ?? "bachelors", qualification, ...ticks }
      : null;
  const result = screen === "result" && answers ? chooseCategories(answers) : null;
  // The planner dates the two lines it knows, so the next step is offered for the first of them that fits.
  const planned = PLAN_CATEGORIES.find((c) => result?.fits.some((f) => f.bulletin === c));
  // The question on screen; the answer always has its answers, so the last question stands in only as a guard.
  const step: Step = screen === "result" ? "statements" : screen;
  const q = QUESTION[step];

  const answered = (step: Step) =>
    step === "sponsor" ? sponsor !== null : step === "job" ? job !== null : step === "qualification" ? qualification !== null : true;

  const go = (to: Screen) => {
    setNudge(false);
    moved.current = true;
    setScreen(to);
  };

  const next = (e: FormEvent) => {
    e.preventDefault();
    if (screen === "result") return;
    if (!answered(screen)) {
      setNudge(true);
      return;
    }
    const following = steps[at + 1];
    if (following) return go(following);
    go("result");
    if (!counted.current && answers) {
      counted.current = true;
      countFinish(chooseCategories(answers).fits, answers);
    }
  };

  const startAgain = () => {
    setSponsor(startSponsor ?? null);
    setJob(null);
    setQualification(null);
    setTicks(NO_TICKS);
    counted.current = false;
    leftSent.current = false;
    engaged.current = false;
    go("sponsor");
  };

  const pick =
    <T,>(set: (v: T) => void) =>
    (v: T) => {
      setNudge(false);
      engaged.current = true;
      set(v);
    };

  return (
    <div className={cn("object", className)}>
      {!result ? (
        <form className="p-6 sm:p-8" onSubmit={next} noValidate>
          <Progress at={Math.min(Math.max(0, at), steps.length - 1) + 1} of={steps.length} />{" "}
          <fieldset key={step} className="mt-6 min-w-0" aria-describedby={`${uid}-hint ${uid}-nudge`}>
            <legend ref={setFocusTarget} tabIndex={-1} className="font-heading text-xl font-bold leading-snug sm:text-2xl">
              {q.legend}
            </legend>{" "}
            <p id={`${uid}-hint`} className="mt-1 text-base text-muted-foreground">
              {q.hint}
            </p>{" "}
            {step === "sponsor" ? (
              <Radios name={`${uid}-sponsor`} options={SPONSORS} value={sponsor} onChange={pick(setSponsor)} />
            ) : step === "job" ? (
              <Radios name={`${uid}-job`} options={JOBS} value={job} onChange={pick(setJob)} />
            ) : step === "qualification" ? (
              <Radios name={`${uid}-qual`} options={QUALS} value={qualification} onChange={pick(setQualification)} />
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-2 [&>*]:min-w-0">
                {STATEMENTS.map((s) => (
                  <Fragment key={s.key}>
                    {" "}
                    <label className={OPTION_CLASS}>
                      <input
                        type="checkbox"
                        checked={ticks[s.key]}
                        onChange={(e) => {
                          engaged.current = true;
                          setTicks((prev) => ({ ...prev, [s.key]: e.target.checked }));
                        }}
                        className={INPUT_CLASS}
                      />{" "}
                      <span>{keepWhole(s.label)}</span>
                    </label>
                  </Fragment>
                ))}
              </div>
            )}
          </fieldset>{" "}
          <p id={`${uid}-nudge`} role="status" className={cn("text-base font-semibold text-destructive-text", nudge ? "mt-3" : "sr-only")}>
            {nudge ? "Pick one to go on." : ""}
          </p>{" "}
          <div className="mt-6 flex flex-wrap items-center gap-3">
            {at > 0 ? (
              <Button type="button" variant="outline" size="lg" onClick={() => go(steps[at - 1] ?? "sponsor")}>
                <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" /> Back
              </Button>
            ) : null}{" "}
            <Button type="submit" size="lg">
              {screen === "statements" ? "See the answer" : "Next"} <ArrowRightIcon aria-hidden="true" weight="bold" className="size-4" />
            </Button>
          </div>
        </form>
      ) : (
        <section className="p-6 sm:p-8" aria-labelledby={`${uid}-result`}>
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
              <h2 id={`${uid}-result`} ref={setFocusTarget} tabIndex={-1} className={SECTION_TITLE}>
                {result.fits.length === 0
                  ? keepWhole(result.road?.title ?? "No employment category matches these answers")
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
            <div className="mt-6 max-w-sm">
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
          ) : null}{" "}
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
                                : "Final action date: a priority date before it's current."}
                          </p>
                        </div>
                      ) : null}{" "}
                      <div className="flex flex-wrap gap-2 pt-5">
                        <IntentLink
                          href={`/visa-bulletin/categories/${lineSlug(f.bulletin, country)}`}
                          className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}
                        >
                          This line in the bulletin <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                        </IntentLink>{" "}
                        {f.bulletin !== "EB1" ? (
                          <IntentLink
                            href={placeInLineHref({ category: f.bulletin, country })}
                            className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}
                          >
                            People ahead in it <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                          </IntentLink>
                        ) : null}{" "}
                        {TIME_PAGE[f.code] ? (
                          <IntentLink href={TIME_PAGE[f.code]!} className={cn(buttonVariants({ variant: "outline" }), "h-auto min-h-11 whitespace-normal py-2")}>
                            How long USCIS takes <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
                          </IntentLink>
                        ) : null}
                      </div>{" "}
                      <p className="mt-4 text-sm text-soft">{`The rule: ${f.rule}`}</p>
                    </div>{" "}
                  </li>
                );
              })}
            </ul>
          ) : null}{" "}
          {planned ? <NextTool href={planLineHref(planned, country)}>{`Plan your ${planned.replace("EB", "EB-")} dates`}</NextTool> : null}{" "}
          {result.workVisa ? (
            <div className="mt-8 max-w-2xl border-t-2 border-border pt-6">
              <h3 className="font-heading text-xl font-bold">{keepWhole(result.workVisa.title)}</h3>{" "}
              <p className="mt-2 text-base leading-relaxed">{keepWhole(result.workVisa.note)}</p>{" "}
              <Link href={result.workVisa.next.href} className={cn(buttonVariants({ variant: "outline" }), "mt-4 h-auto min-h-11 whitespace-normal py-2")}>
                {keepWhole(result.workVisa.next.label)} <ArrowRightIcon className="size-4 shrink-0" aria-hidden="true" />
              </Link>
            </div>
          ) : null}{" "}
          {result.road ? (
            <div className={cn("max-w-2xl", result.fits.length ? "mt-8 border-t-2 border-border pt-6" : "mt-5")}>
              {result.fits.length ? <h3 className="font-heading text-xl font-bold">{keepWhole(result.road.title)}</h3> : null}{" "}
              <p className={cn("text-base leading-relaxed", result.fits.length && "mt-2")}>{keepWhole(result.road.note)}</p>{" "}
              <NextTool href={result.road.next.href}>{keepWhole(result.road.next.label)}</NextTool>
            </div>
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
          ) : null}{" "}
          {/* The caveat comes with the answer it qualifies, so the first question leads the card on a phone. */}
          <div className="mt-6 flex items-start gap-3 border-2 border-border bg-muted/40 p-4">
            <InfoIcon className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />{" "}
            <p className="text-base leading-relaxed">
              This matches your answers against the regulation&apos;s definitions. It isn&apos;t legal advice: whether a
              case meets a definition is USCIS&apos;s decision on the evidence, and an immigration attorney reads that
              evidence.
            </p>
          </div>{" "}
          <div className="mt-8 flex flex-wrap items-center gap-3 border-t-2 border-border pt-6">
            <Button type="button" variant="outline" size="lg" onClick={() => go(steps[steps.length - 1] ?? "statements")}>
              <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" /> Back
            </Button>{" "}
            <Button type="button" variant="outline" size="lg" onClick={startAgain}>
              <ArrowCounterClockwiseIcon aria-hidden="true" weight="bold" className="size-4" /> Start again
            </Button>
          </div>
        </section>
      )}
    </div>
  );
}
