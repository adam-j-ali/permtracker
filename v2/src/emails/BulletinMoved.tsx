/**
 * The alert itself: a series' cutoff moved, on the chart it follows, in a new bulletin.
 *
 * It opens on which way the line went, or on the reader's own date the month it turns current. Then before and now,
 * from the State Department's own table. "C" and "U" are expanded because they are opposites that read alike, and a
 * subscriber getting "C -> U" deserves to be told the category shut, in words, not initials.
 *
 * Then what comes next (`bulletinNextSteps` in convex/lib/alertNextSteps.ts): the reader's own date against the new
 * cutoff, and the step that follows once the bulletin reaches it. The plain-text part reads the same steps.
 */
import { EmailLayout, MainButton, NextStepsBlock, Para, Small, StatusRail } from "./components";
import { bulletinNextSteps } from "../../convex/lib/alertNextSteps";
import type { CutoffWay } from "../../convex/lib/alertChangeWords";
import { chartName, cutoffName, FILING_CHART, type AlertChart } from "../../convex/lib/bulletinChartWords";
import type { CaseStatusTint } from "../lib/statusTone";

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
  /** Which way the cutoff went (`cutoffWay`). */
  way: CutoffWay;
  /** The line's own page. */
  lineUrl: string;
  /** The reader's own date is current (or open for filing) at this bulletin's cutoff. */
  ownCurrent?: boolean;
  /** One sentence on the reader's own priority date, when they gave one (convex/lib/bulletinDate.ts). */
  ownDate?: string;
  /** Which chart USCIS accepts for an I-485, when its notice was read (`uscisChartSentence`). */
  acceptedChart?: string;
  /** Absolute, purpose-scoped opt-out URL. Pairs with List-Unsubscribe. */
  unsubscribeUrl: string;
  /** The address's preference page, every alert it holds, as a magic link scoped by token. Optional for callers that predate it. */
  prefsUrl?: string;
}

/** What each way is called after the line's name, and its colour: a move forward is good news, a move back isn't. */
const WAYS: Record<CutoffWay, { words: string; tint: CaseStatusTint }> = {
  forward: { words: "moved forward", tint: "good" },
  back: { words: "moved back", tint: "aside" },
  current: { words: "is current", tint: "good" },
  limited: { words: "has a cutoff date now", tint: "aside" },
  closed: { words: "is unavailable", tint: "bad" },
  open: { words: "has a cutoff date again", tint: "good" },
  moved: { words: "moved", tint: "flat" },
};

export function BulletinMoved({
  seriesLabel,
  category,
  chart,
  bulletinMonth,
  fromCutoff,
  toCutoff,
  way,
  lineUrl,
  ownCurrent = false,
  ownDate,
  acceptedChart,
  unsubscribeUrl,
  prefsUrl,
}: BulletinMovedProps) {
  const { words, tint } = WAYS[way];
  const title = ownCurrent ? `Your date is ${chart === FILING_CHART ? "open for filing" : "current"}` : `${seriesLabel} ${words}`;
  return (
    <EmailLayout
      previewText={`${seriesLabel}: ${fromCutoff} to ${toCutoff}.`}
      hero={{
        title,
        line: `${ownCurrent ? `${seriesLabel}, ` : ""}${bulletinMonth} visa bulletin, ${chartName(chart)}`,
        tint: ownCurrent ? "good" : tint,
      }}
      stopLink={{ href: unsubscribeUrl, label: "Stop these alerts" }}
      hideSettingsLink={!prefsUrl}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={`You asked to be told when the ${cutoffName(chart)} for ${seriesLabel} moves. These alerts repeat whenever it does.`}
    >
      <StatusRail fromStatus={fromCutoff} toStatus={toCutoff} tint={tint} wasLabel="Before" />
      {ownDate ? <Para>{ownDate}</Para> : null}
      {acceptedChart ? <Para>{acceptedChart}</Para> : null}
      <Small>This is the State Department’s own published figure. It isn’t advice and it isn’t a prediction of your case.</Small>
      <MainButton href={lineUrl}>{`See ${seriesLabel} month by month`}</MainButton>
      <NextStepsBlock next={bulletinNextSteps(category, ownCurrent)} />
    </EmailLayout>
  );
}

BulletinMoved.PreviewProps = {
  seriesLabel: "EB-2 India",
  category: "EB2",
  bulletinMonth: "January 2027",
  fromCutoff: "January 1, 2013",
  toCutoff: "February 1, 2013",
  way: "forward",
  lineUrl: "https://permtracker.app/visa-bulletin/eb-2-india",
  unsubscribeUrl: "https://permtracker.app/bulletin-alert/unsubscribe?token=preview",
  prefsUrl: "https://permtracker.app/prefs?token=preview",
} satisfies BulletinMovedProps;

export default BulletinMoved;
