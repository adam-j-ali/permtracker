/**
 * The alert: DOL's status for one specific case has moved.
 *
 * ## The sentences this email is not allowed to get wrong
 *
 * It never predicts a decision, a date, or odds. Every number below is a count
 * over a population that is named next to it, with the date it was observed.
 * That constraint is what makes the email worth opening: a person who has
 * waited fourteen months has been told plenty of guesses already, and the only
 * thing we can offer that nobody else does is figures that are checkable.
 *
 * ## Whose record, and since when
 *
 * The status is DOL's, and the email says so. Its date is the day our sweep first saw DOL's record show the
 * status (`fetched_at`), worded "since at least": DOL's change can't be later than that day, and may be a little
 * earlier. Until Oct 24 2026 it printed a retired mirror's July stamp instead.
 *
 * `fromStatus` and `toStatus` both arrive as props and both are always present.
 * The sweep only sends when it has two known, different statuses, so this
 * template never has to render a half-transition, and it must never be given
 * one: a rail with an empty top stop would read as "your case started here".
 *
 * ## What it deliberately does not include
 *
 * A percentage anywhere near this reader's own case. The employer's record and
 * the RFIs that have resolved are counts, each named on its own bar.
 *
 * Any count at all once DOL has decided: the queue is behind this reader, and a
 * denial is no place for an employer's record. The RFI funnel appears on
 * exactly one status, which `showsRfiFunnel` in the vocabulary module decides.
 *
 * @module
 */

import {
  BAR_FILL,
  BarList,
  EmailLayout,
  EmailLinkList,
  FigureTable,
  MainButton,
  NextStep,
  NextStepsBlock,
  Para,
  Small,
  StatusRail,
  WhichCase,
} from "./components";
import type { FigureRow } from "./components/FigureTable";
import { OfferLine } from "./components/OfferLine";
import { RatingRow } from "./components/RatingRow";
import type { AlertUseOffer } from "../../convex/lib/alertUses";
import { formatInt } from "../../convex/lib/format";
import { SITE_URL } from "../../convex/lib/links";
import { isPermWageRequest, roadBox, type NextLink, type NextSteps } from "../../convex/lib/alertNextSteps";
import { caseHeadline } from "../lib/emailHeadlines";
import { roadAfter } from "../lib/emailRoad";
import { EMAIL_TERMS, termNotes } from "../lib/emailTerms";
import { programNoun, programOf } from "../lib/flagCaseNumber";
import { caseStatusTint, prettyStatus } from "../lib/statusTone";

export interface CaseStatusChangedProps {
  /** DOL case number, normalised, e.g. "P-100-26125-868956". */
  caseNumber: string;
  /** The employer on the case, when the mirror carries one. */
  employerName?: string | null;
  /** The job title on the case, when the mirror carries one. */
  jobTitle?: string | null;

  /** The status the case has left. */
  fromStatus: string;
  /** The status the case is in now. */
  toStatus: string;
  /** Whether the case can still move. The block's colour comes from the status's own words. */
  tone: "live" | "closed";
  /** One sourced sentence about the new status, or null when we cannot source one. */
  meaning?: string | null;
  /** True when this status is final, so the subscription retires itself. */
  isFinal: boolean;
  /**
   * The day DOL's record was first seen showing the new status, formatted, or null when unknown.
   *
   * A null renders its own sentence rather than being dropped: a missing date silently omitted reads as a fresh
   * observation.
   */
  observedAt?: string | null;

  /** Counts about where the case sits, already formatted. */
  contextRows: readonly FigureRow[];
  /** Provenance for `contextRows`. Names the source and the as-of date. */
  contextProvenance: string;

  /** How the RFIs that have resolved ended, on RFI alerts only. */
  rfi?: { resolved: number; certified: number; denied: number; withdrawn: number } | null;
  /** Provenance for `rfi`. */
  rfiProvenance?: string | null;

  /** The employer's own record in DOL's decided corpus, when we can match it. */
  employer?: { total: number; certified: number; denied: number; medianDays: number | null } | null;
  /** Provenance for `employer`. */
  employerProvenance?: string | null;
  /** Deep link to the employer's page, when one exists. */
  employerUrl?: string | null;

  /** Absolute link to this case on the public lookup page. */
  caseUrl: string;
  /** Absolute, purpose-scoped opt-out URL. Pairs with List-Unsubscribe. */
  unsubscribeUrl: string;
  /** The address's preference page, every alert it holds, as a magic link scoped by token. Optional for callers that predate it. */
  prefsUrl?: string;
  /**
   * The feedback page with its token, for the "how useful were these alerts"
   * row. Shown on the final email only, when the sender passes it; the page it
   * opens is what records the score, never the link itself.
   */
  ratingUrl?: string | null;
  /** The question whether to tell them of the application that may follow this filing, or null. */
  offer?: AlertUseOffer | null;
  /** What comes next, on a final status (`stepsForEmail(nextStepsFor(...))`), or null with nothing honest to add. */
  next?: NextSteps | null;
  /** The onward links after everything else (`alsoLinksFor`). */
  alsoLinks?: readonly NextLink[];
}

export function CaseStatusChanged({
  caseNumber,
  employerName = null,
  jobTitle = null,
  fromStatus,
  toStatus,
  meaning = null,
  isFinal,
  observedAt = null,
  contextRows,
  contextProvenance,
  rfi = null,
  rfiProvenance = null,
  employer = null,
  employerProvenance = null,
  employerUrl = null,
  caseUrl,
  unsubscribeUrl,
  prefsUrl,
  ratingUrl = null,
  offer = null,
  next = null,
  alsoLinks = [],
}: CaseStatusChangedProps) {
  const program = programOf(caseNumber);
  const tint = caseStatusTint(toStatus);
  // The queue, the employer's record and the RFIs before it are for a case still waiting on DOL.
  const showRfi = !isFinal && rfi !== null;
  const showEmployer = !isFinal && employer !== null && !showRfi;
  const road = roadBox(caseNumber, { isFinal, bad: tint === "bad" });
  const drawn =
    tint !== "good" || !next ? null : program === "perm" ? roadAfter("perm") : isPermWageRequest(caseNumber) ? roadAfter("wage") : null;
  return (
    <EmailLayout
      previewText={
        // "Example Systems, Inc." already ends the sentence; a second period read "Inc..".
        `${caseNumber}${employerName ? ` at ${employerName}` : ""}`.replace(/\.?$/, ".") +
        (observedAt ? ` DOL\u2019s record has shown it since at least ${observedAt}.` : "")
      }
      hero={{
        title: caseHeadline(program === "seasonal" ? "filing" : programNoun(program), toStatus),
        line: <WhichCase what={jobTitle && employerName ? `${jobTitle} at ${employerName}` : employerName} number={caseNumber} />,
        tint,
      }}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      stopLink={{ href: unsubscribeUrl, label: "Stop these alerts" }}
      footerText={
        isFinal
          ? `You asked to be told when DOL's status for ${caseNumber} changed. DOL has decided it. We'll keep watching for a year in case it's appealed or reopened, and we'll email you only if it moves.`
          : `You asked to be told when DOL's status for ${caseNumber} changed. We'll email you again if it moves again.`
      }
    >
      <StatusRail fromStatus={prettyStatus(fromStatus)} toStatus={prettyStatus(toStatus)} tint={tint} />

      {/* With "What comes next" below, the reader has the step that follows, so no line says we can't explain the status. */}
      {meaning ? (
        <Para>{meaning}</Para>
      ) : next ? null : (
        <Para>DOL hasn’t published what this status means, so ask your attorney or employer what it means for you.</Para>
      )}

      {/* At RFI ISSUED the sentence above already says what an RFI is. */}
      {termNotes([fromStatus, toStatus, meaning])
        .filter((note) => !(toStatus === "RFI ISSUED" && meaning && note === EMAIL_TERMS.rfi.note))
        .map((note) => (
          <Small key={note}>{note}</Small>
        ))}

      <Small>
        {(observedAt
          ? `DOL\u2019s record has shown this status since at least ${observedAt}.`
          : "We don\u2019t have a date for when DOL\u2019s record first showed this status.") +
          // A final status IS DOL's decision, so the disclaimer is for the statuses before one.
          (isFinal ? "" : " It isn\u2019t a decision on your case and it isn\u2019t a prediction of one.")}
      </Small>

      <MainButton href={caseUrl}>Open this case</MainButton>

      {next ? <NextStepsBlock next={next} road={drawn} /> : null}

      {showRfi && rfi ? (
        <>
          <BarList
            title={`How ${formatInt(rfi.resolved)} earlier RFIs ended`}
            rows={[
              { label: `${formatInt(rfi.certified)} certified`, share: (100 * rfi.certified) / rfi.resolved, fill: BAR_FILL.good },
              { label: `${formatInt(rfi.denied)} denied`, share: (100 * rfi.denied) / rfi.resolved, fill: BAR_FILL.bad },
              { label: `${formatInt(rfi.withdrawn)} withdrawn`, share: (100 * rfi.withdrawn) / rfi.resolved, fill: BAR_FILL.withdrawn },
            ]}
          />
          <Small>{`${rfiProvenance ?? ""} That’s a count of other cases. It says nothing about how yours resolves.`.trim()}</Small>
        </>
      ) : null}

      {showEmployer && employer ? (
        <>
          <BarList
            title={`How DOL decided ${formatInt(employer.total)} ${employer.total === 1 ? "case" : "cases"} at this employer`}
            rows={[
              { label: `${formatInt(employer.certified)} certified`, share: (100 * employer.certified) / employer.total, fill: BAR_FILL.good },
              { label: `${formatInt(employer.denied)} denied`, share: (100 * employer.denied) / employer.total, fill: BAR_FILL.bad },
            ]}
          />
          <Small>
            {[employer.medianDays !== null ? `Half were decided within ${formatInt(employer.medianDays)} days.` : "", employerProvenance ?? ""]
              .filter(Boolean)
              .join(" ")}
          </Small>
        </>
      ) : null}

      {isFinal ? null : <FigureTable heading="Where this sits" rows={contextRows} provenance={contextProvenance} />}

      {road ? <NextStep {...road} /> : null}

      <OfferLine offer={offer} />

      {isFinal && ratingUrl ? <RatingRow question="How useful were these alerts?" baseUrl={ratingUrl} /> : null}

      <EmailLinkList
        items={[
          ...(showEmployer && employerUrl
            ? [{ href: employerUrl, text: "Every PERM decision DOL has published for this employer" }]
            : []),
          ...alsoLinks,
        ]}
      />
    </EmailLayout>
  );
}

/** Made-up figures and numbers, for the React Email dev server. */
CaseStatusChanged.PreviewProps = {
  caseNumber: "G-100-26070-123456",
  employerName: "Example Systems, Inc.",
  jobTitle: "Software Engineer",
  fromStatus: "ANALYST REVIEW",
  toStatus: "RFI ISSUED",
  tone: "live",
  meaning:
    "DOL has asked the employer for more documentation. The deadline is the one printed on the RFI letter, because DOL doesn't publish a standard response window for these.",
  isFinal: false,
  observedAt: "August 5, 2026",
  contextRows: [
    { label: "Cases now at this status", value: "906" },
    { label: "Filed the same month as yours", value: "8,172" },
    { label: "Of those, still pending", value: "7,899" },
    { label: "Pending cases filed earlier", value: "63,603" },
  ],
  contextProvenance: "Counted from DOL's own case status, as of August 26, 2026.",
  rfi: { resolved: 2151, certified: 1799, denied: 210, withdrawn: 142 },
  rfiProvenance: "Observed across 211,719 tracked cases, from DOL's case status on flag.dol.gov, as of August 26, 2026.",
  caseUrl: `${SITE_URL}/perm-case-status?case=G-100-26070-123456`,
  unsubscribeUrl: `${SITE_URL}/case-alert/unsubscribe?token=abc`,
} satisfies CaseStatusChangedProps;

export default CaseStatusChanged;
