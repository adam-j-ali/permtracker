/** The confirmation for "tell me when DOL's queue reaches my month": one email, on the day it happens. */
import { ConfirmEmail, Facts, Para } from "./components";

export interface QueueAlertConfirmProps {
  /** Filing month, formatted for display (e.g. "September 2024"). */
  filingMonth: string;
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
  /**
   * Which DOL queue this alert watches, in prose ("PERM analyst-review
   * queue", "prevailing-wage queue (OEWS)"). Defaults to the PERM wording so
   * every existing caller and stored link keeps reading exactly as before.
   */
  queueName?: string;
  /** "filing month" for PERM, "submission month" for PWD. */
  monthNoun?: string;
  /**
   * True when the subscriber also ticked the product-news box, so the same
   * confirm click opts them into that as well.
   *
   * A plain sentence, never a link and never a second button: this email has
   * one job and everything on it is subordinate to the confirm button. But the
   * sentence has to be here, because a click that confirms two things is only
   * consent for the second if the email said so.
   */
  includesNews?: boolean;
}

export function QueueAlertConfirm({
  filingMonth,
  confirmUrl,
  queueName = "PERM queue",
  monthNoun = "filing month",
  includesNews = false,
}: QueueAlertConfirmProps) {
  return (
    <ConfirmEmail
      previewText={`Confirm and we’ll email you once, on the day DOL reaches ${filingMonth}.`}
      footerText={`This address was entered to be told when the Department of Labor’s ${queueName} reaches a ${monthNoun}. It isn’t confirmed yet.`}
      title="Confirm your queue alert"
      line="One email, on the day DOL reaches your month."
      picture="queue"
      includesNews={includesNews}
      button="Confirm the alert"
      confirmUrl={confirmUrl}
    >
      <Facts rows={[{ label: `Your ${monthNoun}`, value: filingMonth }]} />
      <Para>
        {`You asked to be told when the Department of Labor’s ${queueName} reaches this month. Confirm the alert and we’ll email you once, on the day it happens.`}
      </Para>
    </ConfirmEmail>
  );
}

QueueAlertConfirm.PreviewProps = {
  filingMonth: "October 2025",
  confirmUrl: "https://permtracker.app/queue-alert/confirm?token=preview",
} satisfies QueueAlertConfirmProps;

export default QueueAlertConfirm;
