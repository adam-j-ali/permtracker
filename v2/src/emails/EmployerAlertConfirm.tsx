/**
 * The confirmation for following an employer, a law firm, an employer's H-1B filings or open jobs, or an immigration
 * court. What the follow sends, and how often at most, stands above the button in the follow's own words
 * (convex/lib/followKinds.ts).
 */
import { promiseOf, type FollowKind } from "../../convex/lib/followKinds";
import { lowerFirst } from "../../convex/lib/format";
import { jobsAsked, jobsLimit, jobsPicked, searchAsked, searchLimit, searchPicked, type UnreadFilter } from "../../convex/lib/jobsFollow";
import { ConfirmEmail, Facts, Para, Picked } from "./components";
import type { EmailPicture } from "./components";

export interface EmployerAlertConfirmProps {
  /** The employer as DOL prints it. */
  employerName: string;
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
  /** Which size of follow the click confirms: bulk moves, or every case. The email must say which. */
  scope?: "group" | "each";
  /** What the click follows: an employer's PERM cases, a law firm, an employer's H-1B filings or open jobs, a search of open jobs or a court. */
  kind?: FollowKind;
  /** For open jobs and a search of them: the state and sponsorship choice picked, and that a title was. Its words aren't here, because the address may be a stranger's. */
  jobs?: UnreadFilter;
  /**
   * Other employers the same click confirms, as they should read ("Acme Corp (every case)"): the ones asked for
   * inside this address's ten minutes after an earlier confirmation. Named above the button, because a click is
   * consent only for what the email said.
   */
  alsoEmployers?: readonly string[];
  /**
   * True when the subscriber also ticked the product-news box, so the same
   * confirm click opts them into that as well.
   *
   * A plain sentence, never a link and never a second button: like its two
   * siblings this email carries no onward links and everything on it is
   * subordinate to the confirm button. But the sentence has to be here,
   * because a click that confirms two things is only consent for the second if
   * the email said so.
   */
  includesNews?: boolean;
  /** Optional, default off: links already in inboxes predate it. */
  includesNewsletter?: boolean;
}

/** What each kind of follow is called here: its name, its button, its picture, and how we say what was asked. */
const KINDS: Record<FollowKind, { label: string; button: string; picture: EmailPicture; asked: string; line?: string }> = {
  employer: { label: "Employer to follow", button: "Follow this employer", picture: "employer", asked: "this employer’s PERM cases" },
  firm: { label: "Law firm to follow", button: "Follow this law firm", picture: "practice", asked: "this law firm", line: "Its results, four times a year at most." },
  h1b: { label: "Employer to follow", button: "Follow its H-1B filings", picture: "employer", asked: "this employer’s H-1B filings", line: "Once a week at most." },
  court: { label: "Court to follow", button: "Follow this court", picture: "gavel", asked: "this court", line: "Its figures, once a month at most." },
  jobs: { label: "Employer to follow", button: "Follow its new jobs", picture: "employer", asked: "this employer’s open jobs" },
  search: { label: "Search to follow", button: "Follow this search", picture: "employer", asked: "this search" },
};

function preview(kind: FollowKind, name: string, each: boolean): string {
  if (kind === "firm") return `Confirm to follow ${name}, and we’ll email you when DOL’s quarterly file adds PERM cases it filed.`;
  if (kind === "h1b") return `Confirm to follow H-1B filings by ${name}, and we’ll email you after a week it files new ones.`;
  if (kind === "jobs") return `Confirm to follow new jobs at ${name}, and we’ll email you ${each ? "once a day" : "once a week"} at most, when it posts some.`;
  if (kind === "search") return `Confirm to follow your search, and we’ll email you ${each ? "once a day" : "once a week"} at most, when there are new matches.`;
  if (kind === "court") return `Confirm to follow the ${name}, and we’ll email you when its cases waiting or its typical wait moves.`;
  return each
    ? `Confirm to follow ${name}, and we’ll email you each time the status of one of its PERM cases changes.`
    : `Confirm to follow ${name}, and we’ll email you when DOL moves its PERM cases as a group.`;
}

export function EmployerAlertConfirm({
  employerName,
  confirmUrl,
  scope = "group",
  kind = "employer",
  jobs,
  alsoEmployers = [],
  includesNews = false,
  includesNewsletter = false,
}: EmployerAlertConfirmProps) {
  const words = KINDS[kind];
  const each = scope === "each";
  return (
    <ConfirmEmail
      previewText={preview(kind, employerName, each)}
      footerText={`This address was entered to follow ${kind === "search" ? "a search of open jobs" : `${kind === "court" ? "the " : ""}${employerName}`} on PERM Tracker. It isn’t confirmed yet.`}
      title="Confirm your follow"
      line={kind === "employer" ? (each ? "Its PERM cases, case by case." : "Its PERM cases, when DOL moves them as a group.") : kind === "jobs" ? `Its new jobs, once a ${each ? "day" : "week"} at most.` : kind === "search" ? `New matching jobs, once a ${each ? "day" : "week"} at most.` : words.line}
      picture={words.picture}
      includesNews={includesNews}
      includesNewsletter={includesNewsletter}
      button={words.button}
      confirmUrl={confirmUrl}
    >
      {jobs ? null : <Facts rows={[{ label: words.label, value: employerName }]} />}
      {jobs ? (
        <Picked
          sentence={kind === "search" ? searchAsked(jobs) : jobsAsked(employerName, jobs)}
          picks={kind === "search" ? searchPicked(jobs) : jobsPicked(employerName, jobs)}
        />
      ) : null}
      <Para>
        {jobs
          ? kind === "search" ? searchLimit(scope) : jobsLimit(scope)
          : kind !== "employer"
          ? `You asked to follow ${words.asked}. ${promiseOf(kind, scope)}`
          : `Confirm and ${lowerFirst(promiseOf(kind, scope))}`}
      </Para>
      {alsoEmployers.length > 0 ? <Para>{`The same click also confirms your follow of ${alsoEmployers.join(", ")}.`}</Para> : null}
    </ConfirmEmail>
  );
}

EmployerAlertConfirm.PreviewProps = {
  employerName: "Example Systems, Inc.",
  confirmUrl: "https://permtracker.app/employer-alert/confirm?token=preview",
} satisfies EmployerAlertConfirmProps;

export default EmployerAlertConfirm;
