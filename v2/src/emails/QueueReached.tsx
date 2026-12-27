/**
 * The one alert: DOL's queue has reached the subscriber's filing month.
 *
 * ## The sentence this email is not allowed to get wrong
 *
 * An earlier version said "DOL is now adjudicating cases filed then" in every
 * case. That is true only when the frontier has landed exactly on the
 * subscriber's month. When it has run PAST them, which is the ordinary case
 * (`alreadyReached` fires on `filingMonth <= frontier`, so anyone subscribing
 * to an already-passed month is alerted immediately), it is false: DOL is
 * working the later month. An anxious applicant reads it as "my case is being
 * decided right now", which is the exact false hope this product exists not to
 * create. `monthsPast` selects the sentence.
 *
 * The two months are drawn side by side ONLY when they differ. When DOL has
 * landed on the reader's own month, the headline already says it.
 *
 * Pace is a measurement and stays one. "The queue moved three months over the
 * last six" is arithmetic on two figures DOL published. Anything that turns
 * that into a date for this reader's case is banned, and `paceSentence` gives
 * the template nothing to build one from.
 *
 * Every figure arrives as a prop, so no literal in this file can drift away
 * from the data.
 *
 * @module
 */

import { EmailLayout, EmailLinkList, MainButton, Para, Small, StepStrip } from "./components";
import { SITE_URL } from "../../convex/lib/links";
import { termNotes } from "../lib/emailTerms";

/** DOL's own processing-times page. The month comes from here. */
export const DOL_PROCESSING_TIMES_URL = "https://flag.dol.gov/processingtimes";

export interface QueueReachedProps {
  /** The month DOL's analyst-review queue has reached, formatted for display. */
  frontierMonth: string;
  /** The month this subscriber asked about, formatted for display. */
  filingMonth: string;
  /** DOL's as-of date for the frontier figure, formatted for display. */
  asOf: string;
  /**
   * Whole months the frontier sits beyond the subscriber's filing month.
   *
   * 0 means DOL has landed exactly on their month. Anything above 0 means it
   * has moved past, and changes what this email is allowed to claim.
   */
  monthsPast: number;
  /** One measured sentence about how fast the queue moved, or null. */
  paceLine?: string | null;
  /** Absolute, purpose-scoped opt-out URL. Pairs with List-Unsubscribe. */
  unsubscribeUrl: string;
  /** The address's preference page, every alert it holds, as a magic link scoped by token. Optional for callers that predate it. */
  prefsUrl?: string;
  /**
   * Which DOL queue reached the month, in prose. Defaults to the PERM
   * wording so existing callers read exactly as before.
   */
  queueName?: string;
  /** "filing month" for PERM, "submission month" for PWD. */
  monthNoun?: string;
  /**
   * Whose month it is: DOL's processing-times page ("dol", the default), or our daily check of DOL's case
   * status ("check"), which PERM alerts use since DOL's page stopped printing a month on Oct 31 2026.
   */
  source?: "dol" | "check";
}

/** Where our daily check of DOL's case status draws the PERM line, month by month. */
export const PERM_QUEUE_URL = `${SITE_URL}/perm-queue`;

/** The case lookup: DOL's status for one case number (PERM or a wage request), and the case alert. */
export const CASE_LOOKUP_URL = `${SITE_URL}/perm-case-status`;

export function QueueReached({
  frontierMonth,
  filingMonth,
  asOf,
  monthsPast,
  paceLine = null,
  unsubscribeUrl,
  queueName = "PERM queue",
  monthNoun = "filing month",
  prefsUrl,
  source = "dol",
}: QueueReachedProps) {
  const hasMovedPast = monthsPast > 0;
  const isPwd = queueName.toLowerCase().includes("prevailing");
  const fromCheck = source === "check";
  const read = fromCheck ? `by our check of DOL’s case status, ${asOf}` : `as of ${asOf}`;

  return (
    <EmailLayout
      previewText={
        fromCheck
          ? `By our check of the Department of Labor’s case status, ${asOf}.`
          : `The Department of Labor’s published figure, as of ${asOf}.`
      }
      hero={{
        title: hasMovedPast ? `DOL is past ${filingMonth}` : `DOL has reached ${filingMonth}`,
        line: `${isPwd ? `${queueName.charAt(0).toUpperCase()}${queueName.slice(1)}` : "Analyst review"}, ${read}.`,
        tint: "blue",
      }}
      stopLink={{ href: unsubscribeUrl, label: "Remove this address" }}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={`You asked to be told when the Department of Labor’s ${queueName} reached ${filingMonth}. This alert doesn’t repeat.`}
    >
      {hasMovedPast ? (
        <StepStrip
          steps={[
            { name: filingMonth, state: "done", note: `Your ${monthNoun}` },
            { name: frontierMonth, state: "now", note: "DOL is here" },
          ]}
        />
      ) : null}

      <Para>
        {`${
          hasMovedPast
            ? `DOL has worked past ${filingMonth} and is now on ${frontierMonth}.`
            : isPwd
              ? `DOL is now working prevailing-wage requests submitted in ${filingMonth}.`
              : `DOL is now adjudicating cases filed in ${filingMonth}.`
        } It isn’t a decision on your case and it isn’t a prediction of one.`}
      </Para>
      {paceLine ? <Small>{paceLine}</Small> : null}

      {/* The reader's own case comes next: DOL reaching the month is when they most want it watched, and this is the
          only email a queue alert sends. The lookup shows DOL's status and offers the case alert. */}
      <Para>
        {isPwd
          ? "Look up your wage request’s number for DOL’s status today, and get an email when it changes."
          : "Look up your case number for DOL’s status today, and get an email when it changes."}
      </Para>
      <MainButton href={CASE_LOOKUP_URL}>Check my case</MainButton>
      {termNotes([queueName]).map((note) => (
        <Small key={note}>{note}</Small>
      ))}

      <EmailLinkList
        items={[
          { href: `${SITE_URL}/case-search`, text: "No case number? Find your case by employer" },
          fromCheck
            ? { href: PERM_QUEUE_URL, text: "DOL’s PERM queue, month by month" }
            : { href: DOL_PROCESSING_TIMES_URL, text: "DOL’s own processing times page" },
          { href: `${SITE_URL}/perm-queue#wait`, text: "PERM processing times: today's figures from DOL" },
          // The step after each queue: a wage request's is recruitment and the PERM filing, so its deadlines; a
          // PERM's is the decision, so the likely day. Each link's words name the tool it opens.
          isPwd
            ? { href: `${SITE_URL}/tools/perm-deadline-calculator`, text: "PERM deadlines: recruitment and the filing window, from your wage" }
            : { href: `${SITE_URL}/tools/perm-timeline-calculator`, text: "Timeline calculator: the likely decision day and its range" },
          { href: `${SITE_URL}/perm-cases`, text: "Every PERM decision DOL has published" },
        ]}
      />
    </EmailLayout>
  );
}

QueueReached.PreviewProps = {
  frontierMonth: "October 2025",
  filingMonth: "August 2025",
  asOf: "December 20, 2026",
  monthsPast: 2,
  unsubscribeUrl: "https://permtracker.app/queue-alert/unsubscribe?token=preview",
  prefsUrl: "https://permtracker.app/prefs?token=preview",
  source: "check",
} satisfies QueueReachedProps;

export default QueueReached;
