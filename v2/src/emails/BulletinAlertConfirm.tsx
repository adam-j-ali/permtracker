/** The confirmation for "email me when my cutoff moves". */
import { chartName, cutoffName, type AlertChart } from "../../convex/lib/bulletinChartWords";
import { upperFirst } from "../../convex/lib/format";
import { ConfirmEmail, Facts, Para } from "./components";

export interface BulletinAlertConfirmProps {
  /** "EB2 India", "EB3 all countries". */
  seriesLabel: string;
  /** The chart asked for; left out is final action. */
  chart?: AlertChart;
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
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
  /** The priority date the click will save with the alert, "January 11, 2024": named so its owner sees it first. */
  ownDate?: string | null;
}

export function BulletinAlertConfirm({
  seriesLabel,
  chart,
  confirmUrl,
  includesNews = false,
  includesNewsletter = false,
  ownDate = null,
}: BulletinAlertConfirmProps) {
  return (
    <ConfirmEmail
      previewText={`Confirm and we’ll email you when the cutoff for ${seriesLabel} moves.`}
      footerText={`This address was entered to be told when the State Department’s ${cutoffName(chart)} for ${seriesLabel} moves. It isn’t confirmed yet.`}
      title="Confirm your visa bulletin alert"
      line="An email when your cutoff date moves."
      picture="month"
      includesNews={includesNews}
      includesNewsletter={includesNewsletter}
      button="Confirm the alert"
      confirmUrl={confirmUrl}
    >
      <Facts
        rows={[
          { label: "Your line", value: seriesLabel },
          { label: "Chart", value: upperFirst(chartName(chart)) },
          ...(ownDate ? [{ label: "Your priority date", value: ownDate }] : []),
        ]}
      />
      <Para>
        {`Confirm and we’ll email you when the State Department’s ${cutoffName(chart)} for this line moves in a new visa bulletin.`}
        {ownDate ? ` We’ll compare each new cutoff with the priority date entered: ${ownDate}.` : ""}
      </Para>
    </ConfirmEmail>
  );
}

BulletinAlertConfirm.PreviewProps = {
  seriesLabel: "EB-2 India",
  confirmUrl: "https://permtracker.app/bulletin-alert/confirm?token=preview",
} satisfies BulletinAlertConfirmProps;

export default BulletinAlertConfirm;
