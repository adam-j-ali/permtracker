/**
 * The alert itself: a series' cutoff moved, on the chart it follows, in a new bulletin.
 *
 * Before/now, from the State Department's own table, and nothing else. "C"
 * and "U" are expanded because they are opposites that read alike, and a
 * subscriber getting "C -> U" deserves to be told the category shut, in
 * words, not initials.
 *
 * Then what comes next (`bulletinNextSteps` in convex/lib/alertNextSteps.ts):
 * the reader's own date against the new cutoff, and the step that follows
 * once the bulletin reaches it. The plain-text part reads the same steps.
 */
import { Link, Section, Text } from "react-email";
import { EmailLayout, NextStepsBlock } from "./components";
import { SANS_STACK } from "./components/QueueStamp";
import { bulletinNextSteps } from "../../convex/lib/alertNextSteps";
import { chartName, cutoffName, type AlertChart } from "../../convex/lib/bulletinChartWords";
import { TermNotes } from "./components/TermNotes";
import { stepTexts } from "../lib/emailTerms";

export interface BulletinMovedProps {
  /** "EB2 India". */
  seriesLabel: string;
  /** The line's row as the archive names it ("EB2", "F2A"): a family line gets the family road's next steps. */
  category?: string;
  /** The chart followed; left out is final action. */
  chart?: AlertChart;
  /** Bulletin month that changed it, "YYYY-MM". */
  bulletinMonth: string;
  /** Previous cutoff, already expanded to words where C/U. */
  fromCutoff: string;
  /** New cutoff, already expanded to words where C/U. */
  toCutoff: string;
  /** One sentence on the reader's own priority date, when they gave one (convex/lib/bulletinDate.ts). */
  ownDate?: string;
  /** Which chart USCIS accepts for an I-485, when its notice was read (`uscisChartSentence`). */
  acceptedChart?: string;
  /** Absolute, purpose-scoped opt-out URL. Pairs with List-Unsubscribe. */
  unsubscribeUrl: string;
  /** The address's preference page, every alert it holds, as a magic link scoped by token. Optional for callers that predate it. */
  prefsUrl?: string;
}

export function BulletinMoved({
  seriesLabel,
  category,
  chart,
  bulletinMonth,
  fromCutoff,
  toCutoff,
  ownDate,
  acceptedChart,
  unsubscribeUrl,
  prefsUrl,
}: BulletinMovedProps) {
  return (
    <EmailLayout
      previewText={`${seriesLabel}: ${fromCutoff} to ${toCutoff}.`}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={`You asked to be told when the ${cutoffName(chart)} for ${seriesLabel} moves. These alerts repeat whenever it does.`}
      footerExtra={
        <Text className="em-text-secondary" style={styles.footerExtra}>
          <Link href={unsubscribeUrl} className="em-link" style={styles.footerLink}>
            Stop these alerts
          </Link>
        </Text>
      }
    >
      <Section style={styles.stamp}>
        <Text className="em-text-secondary" style={styles.stampEyebrow}>{seriesLabel} moved</Text>
        <Text className="em-text" style={styles.stampValue}>{toCutoff}</Text>
        <Text className="em-text-secondary" style={styles.provenance}>
          {bulletinMonth} visa bulletin, {chartName(chart)}
        </Text>
      </Section>

      <Section className="em-card" style={styles.changeCard}>
        <Text className="em-text-body" style={styles.changeRow}>
          <span className="em-text-secondary" style={styles.changeLabel}>Before&nbsp;&nbsp;</span>
          {fromCutoff}
        </Text>
        <Text className="em-text-body" style={styles.changeRowLast}>
          <span className="em-text-secondary" style={styles.changeLabel}>Now&nbsp;&nbsp;</span>
          {toCutoff}
        </Text>
      </Section>

      {ownDate ? (
        <Text className="em-text" style={{ ...styles.body, fontWeight: 600 }}>
          {ownDate}
        </Text>
      ) : null}

      {acceptedChart ? (
        <Text className="em-text-body" style={styles.body}>
          {acceptedChart}
        </Text>
      ) : null}

      <Text className="em-text-body" style={styles.body}>
        This is the State Department&rsquo;s own published figure. It
        isn&rsquo;t advice and it isn&rsquo;t a prediction of your case.
      </Text>

      <TermNotes texts={[ownDate, acceptedChart, ...stepTexts(bulletinNextSteps(category))]} />
      <NextStepsBlock next={bulletinNextSteps(category)} />
    </EmailLayout>
  );
}

const styles = {
  stamp: {
    marginBottom: "20px",
  },
  stampEyebrow: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    margin: "0 0 4px 0",
  },
  stampValue: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "28px",
    fontWeight: 700,
    lineHeight: "34px",
    margin: 0,
  },
  provenance: {
    fontFamily: SANS_STACK,
    color: "#5A5A5A",
    fontSize: "14px",
    lineHeight: "20px",
    margin: "6px 0 0 0",
  },
  changeCard: {
    padding: "14px 18px",
    marginBottom: "20px",
  },
  changeRow: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 4px 0",
  },
  changeRowLast: {
    fontFamily: SANS_STACK,
    color: "#1A1A1A",
    fontSize: "15px",
    fontWeight: 600,
    lineHeight: "24px",
    margin: 0,
  },
  changeLabel: {
    color: "#5A5A5A",
    fontSize: "14px",
  },
  body: {
    fontFamily: SANS_STACK,
    color: "#2A2A2A",
    fontSize: "15px",
    lineHeight: "24px",
    margin: "0 0 16px 0",
  },
  footerExtra: {
    fontSize: "14px",
    margin: "8px 0 0 0",
  },
  footerLink: {
    color: "#5A5A5A",
    textDecorationLine: "underline" as const,
  },
} as const;
