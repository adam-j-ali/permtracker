import { cascadeFieldChange } from "@/hooks/useFormCalculations";
import { getFieldLabel, stripIncompleteRecruitmentEntries, type CaseFormData } from "./case-form-schema";
import { formatDateForDisplay } from "./date-constraints";
import { prepareUpdatePayload } from "./prepareUpdatePayload";

/** The stage, its progress and whether the person set them by hand: one choice, so they're sent together or not at all. */
const STAGE_FIELDS = ["caseStatus", "progressStatus"] as const;

/** A value written with its keys in order, so two lists are the same when they hold the same things. */
const written = (value: unknown): string =>
  JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  ) ?? "";

const payloadOf = (form: CaseFormData) => prepareUpdatePayload(stripIncompleteRecruitmentEntries(form) as Record<string, unknown>);

/** The fields of `after` whose value isn't `before`'s, in the shape cases.update takes. */
function changedFields(before: CaseFormData, after: CaseFormData): Record<string, unknown> {
  const was = payloadOf(before);
  return Object.fromEntries(Object.entries(payloadOf(after)).filter(([field, value]) => written(value) !== written(was[field])));
}

export interface CaseChange {
  /** What to send to `cases.update`. */
  payload: Record<string, unknown>;
  /** The fields changed elsewhere since the form opened whose value this save replaces, with the value they held. */
  replaced: { field: string; was: unknown }[];
}

/**
 * What the edit form sends: only what changed since it opened. A case can change while its form is open (a second tab,
 * the extension, the assistant, a status update), and a field the person never touched would put the older value back.
 *
 * `now` already holds the dates the form worked out from a changed one, so they're sent with it. The server works out a
 * stage nobody set by hand, so the form's own is sent only with the hand-set switch on. `latest` is the case as it now
 * stands: a field changed elsewhere that the person's change works out differently or can't stand beside (a denial
 * beside a new approval) follows the form's own rule, as it would with both changes made here.
 */
export function changedCasePayload(opened: CaseFormData, now: CaseFormData, latest: CaseFormData = opened): CaseChange {
  const mine = changedFields(opened, now);
  const stageChanged = [...STAGE_FIELDS, "progressStatusOverride"].some((f) => f in mine);
  for (const f of STAGE_FIELDS) delete mine[f];
  if (stageChanged && now.progressStatusOverride === true) {
    Object.assign(mine, { caseStatus: now.caseStatus, progressStatus: now.progressStatus, progressStatusOverride: true });
  }

  const theirs = changedFields(opened, latest);
  const together = { ...latest, ...Object.fromEntries(Object.keys(mine).map((f) => [f, now[f as keyof CaseFormData]])) } as CaseFormData;
  const follows: Partial<CaseFormData> = {};
  for (const field of Object.keys(mine) as (keyof CaseFormData)[]) {
    const { updates } = cascadeFieldChange(latest, together, field);
    for (const [f, value] of Object.entries(updates)) {
      if (f in theirs && !(f in mine)) Object.assign(follows, { [f]: value });
    }
  }
  const payload = { ...mine, ...changedFields(latest, { ...latest, ...follows }) };

  const replaced = Object.keys(payload)
    .filter((f) => f !== "progressStatusOverride" && f in theirs && written(theirs[f]) !== written(payload[f]))
    .map((field) => ({ field, was: theirs[field] }));
  return { payload, replaced };
}

/**
 * One line naming what a save replaced, or null. A date is said with the day it held, so it can be put back; any other
 * value is only named, since it can be a client's.
 */
export function replacedSentence(replaced: CaseChange["replaced"]): string | null {
  if (replaced.length === 0) return null;
  const said = replaced.map(({ field, was }) => {
    const day = typeof was === "string" && /^\d{4}-\d{2}-\d{2}$/.test(was) ? ` (the value was ${formatDateForDisplay(was)})` : "";
    return `${getFieldLabel(field)}${day}`;
  });
  const named = said.length > 3 ? [...said.slice(0, 3), `${said.length - 3} more`] : said;
  const list = named.length === 1 ? named[0] : `${named.slice(0, -1).join(", ")} and ${named[named.length - 1]}`;
  return `This case was also changed somewhere else while you had it open. Your save replaced: ${list}.`;
}
