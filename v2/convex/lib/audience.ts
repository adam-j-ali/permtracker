/**
 * Who an account is for, read from the role it picked at onboarding (stored
 * as `userProfiles.jobTitle`, which Settings also lets a person type freely).
 *
 * The app is built for people who manage PERM cases: attorneys, paralegals,
 * HR and employers. People waiting on their own case sign up too, and they
 * belong in the account counts as themselves, not as practice users, or every
 * "how many attorneys use this" figure is inflated by people the app was not
 * built for. Nobody is turned away by this: it only labels and counts.
 *
 * "Other" stays its own bucket. Several "Other" accounts track their own
 * case, but the role alone can't say which, and a guess would move people
 * between buckets on no evidence.
 */

export type Audience = "practice" | "own-case" | "other" | "unstated";

/** The onboarding role for the person a case is about. */
export const OWN_CASE_ROLE = "Waiting on my own case";

/** The role sign-up saves for someone who manages cases, until setup asks which job (attorney, paralegal, HR, employer). */
export const MANAGING_ROLE = "Managing cases";

/** The onboarding roles for people who file or manage cases. */
const PRACTICE_ROLES = new Set([
  MANAGING_ROLE,
  "Immigration Attorney",
  "Paralegal",
  "HR Professional",
  "Employer/Petitioner",
]);

/** A role typed in Settings that names the work rather than one of the buttons. */
const PRACTICE_WORDS =
  /\b(attorney|lawyer|paralegal|counsel|legal|law firm|immigration specialist|human resources|hr|recruit(?:er|ing)?)\b/i;

export function audienceOf(role: string | null | undefined): Audience {
  const r = role?.trim();
  if (!r) return "unstated";
  if (r === OWN_CASE_ROLE) return "own-case";
  if (r === "Other") return "other";
  if (PRACTICE_ROLES.has(r) || PRACTICE_WORDS.test(r)) return "practice";
  return "other";
}

/** Setup has asked who an account is for since Oct 6 2026; a newer account without a role skipped the question. */
export const ROLE_ASKED_FROM = Date.parse("2026-10-06T00:00:00-04:00");

/**
 * The two sides of the signed-in app: the person waiting on their own green card ("Your green card" first, its own
 * tour), and the person managing cases (the deadlines first, the case manager's tour).
 */
export type Side = "waiting" | "managing";

/** The parts of a profile that say which side it's on. */
export interface SideProfile {
  jobTitle?: string | null;
  createdAt?: number;
  _creationTime: number;
}

/**
 * Which side an account opens on. The profile's `userType` can't say: it is "individual" on every account, firms
 * included. The role picked at setup says it: the roles that file cases are the managing side, and everyone else is
 * waiting on a case of their own or someone close to them. An account with no role skipped the question: since setup
 * began asking it, that has been someone waiting on their own case (it's also the account the Chrome Web Store reviewer
 * opened), and before, mostly firms, whose dashboard stays as it always was.
 */
export function sideOf(profile: SideProfile | null | undefined): Side {
  if (!profile) return "managing";
  const audience = audienceOf(profile.jobTitle);
  if (audience === "practice") return "managing";
  if (audience !== "unstated") return "waiting";
  return (profile.createdAt ?? profile._creationTime) >= ROLE_ASKED_FROM ? "waiting" : "managing";
}

/**
 * The side an account opens on, counting the answer given on the sign-up page before setup saved it as the role: a
 * saved role always wins, and the answer only fills a role not saved yet (the moments between sign-up and setup).
 */
export function sideWithPick(profile: SideProfile | null | undefined, picked: Side | null): Side {
  if (profile && picked && audienceOf(profile.jobTitle) === "unstated") return picked;
  return sideOf(profile);
}

/**
 * Whether a side has the assistant: the managing side alone, for now. Everything that shows it or answers for it asks
 * here (its button, the checklist step, /api/chat), so opening it to the waiting side again is this line.
 */
export const hasAssistant = (side: Side | null | undefined): boolean => side === "managing";

export const AUDIENCE_LABEL: Record<Audience, string> = {
  practice: "In practice",
  "own-case": "Own case",
  other: "Other",
  unstated: "No role",
};

export type AudienceCounts = Record<Audience, number>;

export function countAudiences(roles: Iterable<string | null | undefined>): AudienceCounts {
  const counts: AudienceCounts = { practice: 0, "own-case": 0, other: 0, unstated: 0 };
  for (const role of roles) counts[audienceOf(role)]++;
  return counts;
}

/** "2 in practice, 1 own case" in a fixed order, leaving out the empty buckets. */
export function audienceLine(counts: AudienceCounts): string {
  return (["practice", "own-case", "other", "unstated"] as const)
    .filter((a) => counts[a] > 0)
    .map((a) => `${counts[a]} ${AUDIENCE_LABEL[a].toLowerCase()}`)
    .join(", ");
}
