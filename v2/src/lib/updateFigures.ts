/**
 * The figures over account updates people posted or shared (silent updates and codes), as the hourly build stores them in
 * `reported_summary` (scripts/lib_reported_summary.py update_view): one for everyone and one for each group of them. Pure,
 * so the signed-in screens can use the types; pages read them with readUpdates (src/lib/db/reportedSummary.ts).
 * No key is stored for a group under 5 people, and any figure inside one can be missing for the same reason.
 */

/** The stages of a case an update can come in or be followed by (scripts/data/reported_steps.json "updateStages"). */
export type UpdateStage = "filed" | "biometrics" | "transfer" | "rfe" | "rfe-answered" | "interview" | "ead" | "approved";

/** One group of updates. `code: "silent"` is a silent update; `office` with `category` is that office's cases of it. */
export type UpdatesGroup =
  | "all"
  | { form: string }
  | { code: string }
  | { category: string }
  | { country: string }
  | { center: string }
  | { office: string; category?: string };

export function updatesKey(group: UpdatesGroup): string {
  if (group === "all") return "updates:all";
  if ("office" in group) return group.category ? `updates:office-category:${group.office}:${group.category}` : `updates:office:${group.office}`;
  const [name, value] = Object.entries(group)[0]!;
  return `updates:${name}:${value}`;
}

export interface Middle {
  n: number;
  p25: number;
  median: number;
  p75: number;
}

export interface NextCame {
  step: UpdateStage;
  n: number;
  /** Days from the update to that step. */
  median: number | null;
  /** The share of updates followed by it within 14 and 30 days, 0 to 1; null when too few can be followed that long. */
  in14: number | null;
  in30: number | null;
}

export interface UpdateFigures {
  asOf: string;
  floor: number;
  people: number;
  updates: number;
  silent: number;
  /** Updates each person noted. */
  perPerson: Middle | null;
  /** Updates each approved person noted from filing to the day before the approval. */
  untilApproval: Middle | null;
  /** Days from the form's filing to a person's first update. */
  first: Middle | null;
  /** Days between one update and the next. */
  gap: Middle | null;
  /** The last 60 days, oldest first. */
  days: { day: string; people: number }[];
  /** Of the people whose record reaches each month since filing, how many had had one. */
  byMonth: { month: number; of: number; had: number }[];
  next: NextCame[];
  stages: { stage: UpdateStage; updates: number }[];
  /** For each stage cases have gone through: of the people who did, how many noted an update while in it, and the middle count. */
  between: { stage: UpdateStage; of: number; had: number; median: number | null }[];
  /** Updates in each `days`-day span before an approval, oldest first; the last span ends the day before it. */
  before: { people: number; days: number; updates: number[] } | null;
  /** Of `of` updates, the share an approval came after within `days` days. */
  after: { days: number; of: number; share: number } | null;
}

const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const numberOrNull = (v: unknown): number | null => (isNumber(v) ? v : null);
type Raw = Record<string, unknown>;
const asRows = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter((r): r is Raw => typeof r === "object" && r !== null) : []);

function middle(v: unknown): Middle | null {
  const m = v as Partial<Middle> | null | undefined;
  return m && isNumber(m.n) && isNumber(m.p25) && isNumber(m.median) && isNumber(m.p75) ? { n: m.n, p25: m.p25, median: m.median, p75: m.p75 } : null;
}

/** A stored body as figures, or null when there's none or it isn't one. */
export function parseUpdateFigures(body: string | null): UpdateFigures | null {
  if (!body) return null;
  const d = JSON.parse(body) as Raw;
  const { asOf, floor, people, updates, silent } = d;
  if (typeof asOf !== "string" || !isNumber(floor) || !isNumber(people) || !isNumber(updates) || !isNumber(silent)) return null;
  const before = d.before as Raw | null | undefined;
  const after = d.after as Raw | null | undefined;
  return {
    asOf,
    floor,
    people,
    updates,
    silent,
    perPerson: middle(d.perPerson),
    untilApproval: middle(d.untilApproval),
    first: middle(d.first),
    gap: middle(d.gap),
    days: asRows(d.days).flatMap((r) => (typeof r.day === "string" && isNumber(r.people) ? [{ day: r.day, people: r.people }] : [])),
    byMonth: asRows(d.byMonth).flatMap((r) =>
      isNumber(r.month) && isNumber(r.of) && isNumber(r.had) ? [{ month: r.month, of: r.of, had: r.had }] : [],
    ),
    next: asRows(d.next).flatMap((r) =>
      typeof r.step === "string" && isNumber(r.n)
        ? [{ step: r.step as UpdateStage, n: r.n, median: numberOrNull(r.median), in14: numberOrNull(r.in14), in30: numberOrNull(r.in30) }]
        : [],
    ),
    stages: asRows(d.stages).flatMap((r) =>
      typeof r.stage === "string" && isNumber(r.updates) ? [{ stage: r.stage as UpdateStage, updates: r.updates }] : [],
    ),
    between: asRows(d.between).flatMap((r) =>
      typeof r.stage === "string" && isNumber(r.of) && isNumber(r.had) && r.of > 0
        ? [{ stage: r.stage as UpdateStage, of: r.of, had: r.had, median: numberOrNull(r.median) }]
        : [],
    ),
    before:
      before && isNumber(before.people) && isNumber(before.days) && Array.isArray(before.updates) && before.updates.every(isNumber)
        ? { people: before.people, days: before.days, updates: before.updates }
        : null,
    after: after && isNumber(after.days) && isNumber(after.of) && isNumber(after.share) ? { days: after.days, of: after.of, share: after.share } : null,
  };
}

/** The address a pick is written in: `/uscis-silent-updates?office=SFV&category=eb2`, and the same for /api/updates. */
export const UPDATES_PATH = "/uscis-silent-updates";

const ASKED: Record<string, RegExp> = {
  kind: /^(?:silent|[A-Z][A-Z0-9]{1,5})$/,
  form: /^I-\d{3}[A-Z]?$/,
  category: /^[a-z0-9-]{2,30}$/,
  country: /^[A-Za-z0-9 .,'()-]{2,60}$/,
  center: /^[A-Z]{3}$/,
  office: /^[A-Z]{3}$/,
};

/**
 * The group an address asks for: an office (alone or with a category), else one of the others. Only one is counted, so
 * the first of these that's set wins. Null when a value isn't one this can be.
 */
export function parseUpdatesAsk(params: { get: (name: string) => string | null }): UpdatesGroup | null {
  const got: Record<string, string> = {};
  for (const [name, shape] of Object.entries(ASKED)) {
    const value = params.get(name);
    if (!value) continue;
    if (!shape.test(value)) return null;
    got[name] = value;
  }
  const { office, category, country, center, form, kind } = got;
  if (office) return category ? { office, category } : { office };
  if (category) return { category };
  if (country) return { country };
  if (center) return { center };
  if (form) return { form };
  return kind ? { code: kind } : "all";
}

/** A group of fewer people than this says too little about one person's own case. */
export const NEAREST_PEOPLE = 20;

/** Where somebody's own case sits: its field office, its category and the form the updates are on. */
export interface UpdatesAt {
  office?: string;
  category?: string;
  form?: string;
}

/** A case's category as the stored groups spell it; an NIW and an EB-3 other worker have groups of their own. */
export function updateCategory(ebCategory: string | null | undefined): string | undefined {
  if (!ebCategory) return undefined;
  const special: Record<string, string> = { "EB-2-NIW": "eb2-niw", "EB-3-other": "eb3-ew", "EB-3-professional": "eb3", "EB-3-skilled": "eb3" };
  return special[ebCategory] ?? (/^EB-\d[A-C]?$/.test(ebCategory) ? ebCategory.replace("-", "").toLowerCase() : undefined);
}

/** The groups a case belongs to, the closest first: its office with its category, its office, its category, its form, everyone. */
export function nearestGroups({ office, category, form }: UpdatesAt): UpdatesGroup[] {
  return [
    ...(office && category ? [{ office, category }] : []),
    ...(office ? [{ office }] : []),
    ...(category ? [{ category }] : []),
    ...(form ? [{ form }] : []),
    "all" as const,
  ];
}

export interface NearestUpdates {
  group: UpdatesGroup;
  figures: UpdateFigures;
}

/** The closest group with NEAREST_PEOPLE or more, read one at a time and stopping there; null when none has. */
export async function nearestUpdates(at: UpdatesAt, read: (group: UpdatesGroup) => Promise<UpdateFigures | null>): Promise<NearestUpdates | null> {
  for (const group of nearestGroups(at)) {
    const figures = await read(group);
    if (figures && figures.people >= NEAREST_PEOPLE) return { group, figures };
  }
  return null;
}

/** The case an address describes (`?nearest=1&office=&category=&form=`), or null when a value isn't one this can be. */
export function parseNearestAsk(params: { get: (name: string) => string | null }): UpdatesAt | null {
  const at: UpdatesAt = {};
  for (const name of ["office", "category", "form"] as const) {
    const value = params.get(name);
    if (!value) continue;
    if (!ASKED[name]!.test(value)) return null;
    at[name] = value;
  }
  return at;
}

export const nearestQuery = (at: UpdatesAt): string => new URLSearchParams({ nearest: "1", ...at }).toString();

/** The newest month-since-filing row a case `days` days in has reached, as the build counts months. */
export function monthReached(byMonth: UpdateFigures["byMonth"], days: number): UpdateFigures["byMonth"][number] | null {
  return byMonth.filter((r) => Math.round((r.month * 365) / 12) <= days).at(-1) ?? null;
}

/** The words that open a sentence about the stretch after each stage; an approval ends the case, so it has none. */
const AFTER_STAGE: Record<Exclude<UpdateStage, "approved">, string> = {
  filed: "After filing",
  biometrics: "After biometrics",
  transfer: "After the move to a field office",
  rfe: "After an RFE",
  "rfe-answered": "After an RFE answer",
  interview: "After the interview",
  ead: "After the work permit",
};

/** What people saw between one step and the next, for the stages a case has reached, in the order a case goes. */
export function betweenWords(between: UpdateFigures["between"], reached: ReadonlySet<UpdateStage>): { stage: UpdateStage; words: string }[] {
  return (Object.keys(AFTER_STAGE) as (keyof typeof AFTER_STAGE)[]).flatMap((stage) => {
    const got = reached.has(stage) ? between.find((b) => b.stage === stage) : undefined;
    if (!got) return [];
    const each = got.median === null ? "" : `, typically ${got.median} each`;
    return [{ stage, words: `${AFTER_STAGE[stage]} and before the next step, ${Math.round((got.had / got.of) * 10)} in 10 noted an update${each}.` }];
  });
}

/** A group's pick as address words; "" for everyone. */
export function updatesQuery(group: UpdatesGroup): string {
  if (group === "all") return "";
  return new URLSearchParams("code" in group ? { kind: group.code } : (group as Record<string, string>)).toString();
}

export const updatesHref = (group: UpdatesGroup): string => (group === "all" ? UPDATES_PATH : `${UPDATES_PATH}?${updatesQuery(group)}`);

/** A share as "N in 100"; one that happened but rounds to none never reads as never. */
export const inHundred = (share: number): string => {
  const few = share > 0 && share < 0.005;
  const nearlyAll = share < 1 && share >= 0.995;
  return `${few ? "fewer than 1" : nearlyAll ? "more than 99" : Math.round(share * 100)} in 100`;
};

/** What happened after an update, each share over the updates that can be followed that long. */
export function nextWords(row: NextCame): string {
  const days = row.median === null ? [] : [`Typical wait ${row.median} days`];
  const within = [
    [14, row.in14],
    [30, row.in30],
  ].flatMap(([day, share]) => (share === null ? [] : [`${inHundred(share!)} within ${day} days`]));
  return [...days, ...within].join(" · ");
}

/** The approval the other way round: how many of the updates an approval came after, whatever came between. The "what
 *  came next" rows count one only as the very next step, so the two shares differ and this says why. */
export const afterWords = (after: NonNullable<UpdateFigures["after"]>): string =>
  `About ${inHundred(after.share)} updates were followed by an approval within ${after.days} days, straight away or after another step.`;

/** Whether the last span before an approval holds more updates than every earlier one: only then is that said. */
export const moreJustBefore = (before: NonNullable<UpdateFigures["before"]>): boolean =>
  before.updates.length > 1 && before.updates.at(-1)! > Math.max(...before.updates.slice(0, -1));

/** A span's days before the approval, the last one ending the day before it: "15 to 28 days before". */
export const spanWords = (at: number, spans: number, days: number): string =>
  `${(spans - at - 1) * days + 1} to ${(spans - at) * days} days before`;
