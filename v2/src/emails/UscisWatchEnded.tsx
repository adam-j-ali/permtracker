/**
 * The last receipt alert: a receipt reached a final status a year ago and nothing has moved since, so its watch ends
 * (convex/uscisAlerts.ts retireReceipt). Said once, plainly, with the way to watch it again. Before Nov 26 2026 the
 * watch just went, and the person never knew they'd stopped hearing.
 */

import { EmailLayout, MainButton, Para, WhichCase } from "./components";
import { EXAMPLE_ONLINE_RECEIPT } from "../lib/uscis/exampleReceipts";

export interface UscisWatchEndedProps {
  receipts: string[];
  /** The receipt lookup, where a receipt can be signed up again. */
  lookupUrl: string;
  prefsUrl: string;
}

export function UscisWatchEnded({ receipts, lookupUrl, prefsUrl }: UscisWatchEndedProps) {
  const several = receipts.length > 1;
  const which = several ? `${receipts.length} receipts` : (receipts[0] ?? "your receipt");
  return (
    <EmailLayout
      previewText={`We've stopped watching ${which}, a year after its final status.`}
      hero={{
        title: `We’ve stopped watching ${several ? `${receipts.length} receipts` : "a receipt"}`,
        line: several ? receipts.join(", ") : <WhichCase number={receipts[0]} />,
      }}
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      footerText={`This is the last email about ${several ? "these receipts" : "this receipt"}.`}
    >
      <Para>
        {`${several ? "Each" : "It"} reached a final status a year ago. You can sign a receipt up again at any time, and we’ll email you when its status changes.`}
      </Para>
      <MainButton href={lookupUrl}>Watch a receipt again</MainButton>
    </EmailLayout>
  );
}

UscisWatchEnded.PreviewProps = {
  receipts: [EXAMPLE_ONLINE_RECEIPT],
  lookupUrl: "https://permtracker.app/uscis-case-status",
  prefsUrl: "https://permtracker.app/email-preferences?token=preview",
} satisfies UscisWatchEndedProps;

export default UscisWatchEnded;

