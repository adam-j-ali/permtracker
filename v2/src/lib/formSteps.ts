/**
 * Which of the steps people report belong to each USCIS form: the form's page, a case's own card and the assistant all
 * read this one list, so "how long at this office for the I-485" is the same steps everywhere.
 */

import otherForms from "../../scripts/data/other_forms.json";
import { OTHER_FORM_TIMELINES_OPEN, STATUS_TIMELINES_OPEN } from "@convex/lib/formTimelineSwitches";

/** The steps people report for each form, from the hourly build's summary (scripts/lib_reported_summary.py). */
export const FORM_STEPS: Readonly<Record<string, readonly string[]>> = {
  "I-140": ["cert-to-i140", "i140-premium", "i140-regular", "i140-premium-niw", "i140-regular-niw", "i140-rfe"],
  "I-485": ["i485-bio", "i485-ead", "i485-ap", "i485-office", "i485-notice", "i485-interview", "notice-interview", "i485-gc", "office-gc", "interview-gc", "gc-card"],
  "I-765": ["i485-ead"],
  "I-131": ["i485-ap"],
  "I-129": ["lca-h1b", "h1b-premium", "h1b-regular"],
  // Family steps: read from the family summary, never set against employment-based people's reports.
  "I-130": ["i130", "i130-nvc"],
};

/** A day another form asks, as its figure's step is named (scripts/lib_reported_summary.py `_other_form_steps` names them the same). */
const DAY_FIGURES: Readonly<Record<string, { id: string }>> = otherForms.dayFigures;

/** One other form's figures: its approval (apart by visa class for an I-129 and an I-539), then each day it asks. */
function otherSteps(form: (typeof otherForms.forms)[number]): string[] {
  const own = `own-${form.id}`;
  const classes = "classes" in form ? otherForms.classes[form.classes as keyof typeof otherForms.classes] : null;
  const approved = classes
    ? classes.filter((c) => !("as" in c)).flatMap((c) => ("premiumApart" in form ? [`${own}-${c.id}-premium`, `${own}-${c.id}-regular`] : [`${own}-${c.id}`]))
    : "approvedStep" in form ? [] : [own];
  const days = form.dates.flatMap((d) => (d in DAY_FIGURES ? [`${own}-${DAY_FIGURES[d]!.id}`] : []));
  // An evidence request has an answer's day too (the I-129F's is a figure beside the case, FORM_SIDE).
  const answered = form.dates.includes("afterRfeOn") && form.id !== "i129f" ? [`${own}-rfe-answer`] : [];
  return [...approved, ...days, ...answered];
}

/** Each form's figures beside those listed by hand: the other forms', while they can be shared. */
const withOtherForms = (side: Readonly<Record<string, readonly string[]>>): Readonly<Partial<Record<string, readonly string[]>>> => ({
  ...side,
  ...Object.fromEntries((OTHER_FORM_TIMELINES_OPEN ? otherForms.forms : []).map((f) => [f.form, [...(side[f.form] ?? []), ...otherSteps(f)]])),
});

/** Figures beside the case (the summary's `side`) a form's page draws after its steps, once each has enough cases. */
export const FORM_SIDE = withOtherForms({
  // The filing window by category, then how long a denial took: every step above counts approvals alone.
  "I-140": ["cert-to-i140-eb2", "cert-to-i140-eb3", "i140-noid", "i140-denied-niw"],
  "I-485": ["i485j", "i485-noid", "i485-denied", "card-made", "card-made-mail"],
  "I-130": ["i130-rfe-answer", "i130-interview"],
  "I-129F": ["i129f", "i129f-rfe-answer"],
  "I-751": ["i751-bio", "i751-interview", "i751", "i751-denied"],
  "N-400": ["n400-bio", "n400-interview", "n400-approved", "n400", "n400-rfe-answer", "n400-denied"],
  "I-730": ["i730"],
  // Its work permit's wait is on the I-765's page too, and here once a TPS case shared on its own can give one.
  "I-821": ["i821-bio", "i821-rfe", "i821", "i821-first", "i821-renewal", "i821-denied", ...(STATUS_TIMELINES_OPEN ? ["ead-tps-first", "ead-tps-renewal"] : [])],
  "I-821D": ["i821d-bio", "i821d-rfe", "i821d", "i821d-first", "i821d-renewal", "i821d-ead", "i821d-denied"],
  "I-129": ["o1-premium", "o1-regular"],
  "I-765": ["i765-rfe-answer", "opt-premium", "opt-regular", "opt-card", "stem-premium", "stem-regular", "stem-card", "h4-ead-together", "h4-ead-alone",
    ...["asylum", "tps", "parole"].flatMap((k) => ["first", "renewal", "card"].map((t) => `ead-${k}-${t}`))],
  "I-539": ["i539-visitor", "i539-student-premium", "i539-student-regular", "i539-l2", "h4-i539"],
});

/** How much notice a consulate gives of its interview, and the figures after it, drawn apart from the ones beside the case (lib_reported_summary.py CONSULATE_STEPS). */
export const CONSULATE_SIDE: ReadonlySet<string> = new Set(["consular-notice", "hold-visa", "hold-documents-visa", "visa-passport"]);

/** Steps a form's page lists place by place beside those above: an I-140 kind of premium, and each form's evidence requests. */
export const FORM_PLACE_STEPS: Readonly<Partial<Record<string, readonly string[]>>> = {
  "I-140": [
    ...["perm", "niw"].flatMap((k) => ["with", "after", "yes", "none"].map((t) => `i140-${t}-${k}`)),
    "rfe-answer",
    "rfe-decision",
  ],
  "I-485": ["i485-rfe-answer", "i485-rfe-decision"],
};

/** The forms whose reported steps are family-based people's own (the build's "family" summary). */
export const FAMILY_FORMS: ReadonlySet<string> = new Set(["I-130"]);

/** Every step a form's own places can time: its steps, the figures beside them and its evidence requests. */
export const placeStepsOf = (form: string): string[] => [
  ...(FORM_STEPS[form] ?? []),
  ...(FORM_SIDE[form] ?? []),
  ...(FORM_PLACE_STEPS[form] ?? []),
];
