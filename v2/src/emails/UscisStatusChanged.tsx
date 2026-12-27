/**
 * The tracking beta's alert: USCIS changed the status of one or more receipts this address watches
 * (convex/uscisAlerts.ts). Receipts of one address that moved in the same check come in this one email.
 *
 * ## What each receipt says
 *
 * USCIS's own status titles, the one it left and the one it's in, on the same rail as the DOL case alert; then
 * the time the checker read it, always. The time is the email's honesty: a checker that stopped for a day makes
 * the next email's time a day later, never a claim that nothing changed in between.
 *
 * It never says what a status means, predicts a date, or adds a figure. USCIS is the authority, and the email
 * says so. Each receipt links its status on /uscis-case-status and its block on /uscis-receipt-blocks, and the
 * PERM case when one was given at sign-up.
 *
 * ## What comes next
 *
 * The step the new status leads to, from the form and the status group alone (`receiptNextSteps` in
 * convex/lib/alertNextSteps.ts): how long the form takes while it waits, the response deadline after a request
 * for evidence, and the visa bulletin after an approved I-140. A denial or a withdrawal gets none.
 *
 * @module
 */

import { Link } from "react-email";

import { RECEIPT_DATE_NOTE, receiptDateSentence } from "../../convex/lib/alertChangeWords";
import { formOf, receiptsBox, type NextSteps } from "../../convex/lib/alertNextSteps";
import type { AlertUseOffer } from "../../convex/lib/alertUses";
import { SITE_URL } from "../../convex/lib/links";
import { USCIS_STATUS_PAGE } from "../../convex/lib/uscisWatch";
import {
  EmailLayout,
  EmailLinkList,
  ItemList,
  MainButton,
  NextStep,
  NextStepsBlock,
  Para,
  STATUS_BLOCK,
  Small,
  StatusRail,
  WhichCase,
} from "./components";
import { OfferLine } from "./components/OfferLine";
import { RatingRow } from "./components/RatingRow";
import { receiptHeadline, uscisTint } from "../lib/emailHeadlines";
import { roadAfter } from "../lib/emailRoad";
import { EXAMPLE_ONLINE_RECEIPT } from "../lib/uscis/exampleReceipts";

export interface UscisChangedItem {
  receipt: string;
  /** The form USCIS names for the case, like I-485, or null. */
  form: string | null;
  fromStatus: string;
  toStatus: string;
  tone: "good" | "bad" | "neutral";
  /** True when the new status ends the filing: the watch carries on a year in case anything follows. */
  isFinal: boolean;
  /** When the checker read the new status, formatted in Eastern time. */
  checkedAt: string;
  statusUrl: string;
  blockUrl: string;
  dolCaseNumber: string | null;
  dolCaseUrl: string | null;
  /** The receipt's road in one line ("Received Nov 3, biometrics 24 days later, waiting 41 days since"), when kept. */
  road?: string | null;
  /** The status is the same and only its date is new: the day before and the new one, spelled out. */
  newDate?: { from: string; to: string } | null;
}

export interface UscisStatusChangedProps {
  items: readonly UscisChangedItem[];
  unsubscribeUrl: string;
  prefsUrl: string;
  /** What comes next (`receiptNextSteps`), or null when nothing honest follows. Optional for older callers. */
  next?: NextSteps | null;
  /** The five rating boxes' link (`receiptRatingLink`) when a receipt's status is final, or null for no row. */
  ratingUrl?: string | null;
  /** The question whether to tell them of new dates too, or null. */
  offer?: AlertUseOffer | null;
}

const YEAR = "We’ll keep watching it for a year in case anything follows, and email you only if it moves.";

const STATUSES = `${SITE_URL}/uscis-case-statuses`;

export function UscisStatusChanged({ items, unsubscribeUrl, prefsUrl, next = null, ratingUrl = null, offer = null }: UscisStatusChangedProps) {
  const several = items.length > 1;
  const first = items[0];
  const anyDate = items.some((i) => i.newDate);
  const one = several ? undefined : first;
  const form = formOf(one?.form ?? null);
  const box = receiptsBox(items, next);
  return (
    <EmailLayout
      previewText={
        several
          ? `${items.length} of your receipts have ${anyDate ? "news" : "a new status"} at USCIS.`
          : first
            ? first.newDate
              ? `${first.receipt} is still: ${first.toStatus}. Its date is now ${first.newDate.to}.`
              : `${first.receipt} is now: ${first.toStatus}.`
            : "A receipt you watch has a new status at USCIS."
      }
      hero={
        one
          ? {
              title: one.newDate ? `A new date on your ${form ?? "receipt"}` : receiptHeadline(form, one.fromStatus, one.toStatus),
              line: <WhichCase number={one.receipt} />,
              tint: uscisTint(one.toStatus),
            }
          : { title: anyDate ? `USCIS updated ${items.length} of your receipts` : `${items.length} of your receipts moved`, tint: "blue" }
      }
      settingsUrl={prefsUrl}
      settingsLabel="Email preferences"
      stopLink={{ href: unsubscribeUrl, label: "Stop these alerts" }}
      footerText={`You asked to be told when USCIS changes the status of ${several ? "these receipts" : "this receipt"}. We'll email you when a status${anyDate ? " or its date" : ""} changes again.`}
    >
      {one ? (
        <>
          {one.newDate ? <Para>{`${receiptDateSentence(one.newDate.to)} The status is still: ${one.toStatus}.`}</Para> : null}
          <StatusRail
            fromStatus={one.newDate ? one.newDate.from : one.fromStatus}
            toStatus={one.newDate ? one.newDate.to : one.toStatus}
            tint={uscisTint(one.toStatus)}
          />
          {one.newDate ? <Para>{RECEIPT_DATE_NOTE}</Para> : null}
          {one.road ? <Para>{`So far: ${one.road}.`}</Para> : null}
          <Small>{`USCIS showed this when we checked, at ${one.checkedAt}.${one.isFinal && !one.newDate ? ` ${YEAR}` : ""}`}</Small>
          <MainButton href={one.statusUrl}>See this receipt</MainButton>
        </>
      ) : (
        <>
          <ItemList
            items={items.map((i) => ({
              mark: STATUS_BLOCK[uscisTint(i.toStatus)].fill,
              over: [i.receipt, formOf(i.form)].filter(Boolean).join(", "),
              title: i.newDate ? `Still: ${i.toStatus}` : i.toStatus,
              href: i.statusUrl,
              body: [
                i.newDate ? receiptDateSentence(i.newDate.to) : `Was: ${i.fromStatus}.`,
                i.road ? `So far: ${i.road}.` : "",
                `USCIS showed this when we checked, at ${i.checkedAt}.`,
              ]
                .filter(Boolean)
                .join(" "),
            }))}
          />
          {anyDate ? <Para>{RECEIPT_DATE_NOTE}</Para> : null}
          {items.some((i) => i.isFinal && !i.newDate) ? (
            <Small>We’ll keep watching a decided receipt for a year in case anything follows, and email you only if it moves.</Small>
          ) : null}
        </>
      )}

      {next ? (
        <NextStepsBlock next={next} road={one && form === "I-140" && one.isFinal && one.tone === "good" ? roadAfter("i140") : null} />
      ) : null}

      {box ? <NextStep {...box} /> : null}

      <Small>
        USCIS is the authority on every case, and{" "}
        <Link href={USCIS_STATUS_PAGE} className="em-link" style={{ color: "#3A3A3A", textDecorationLine: "underline" }}>
          its own case status page
        </Link>{" "}
        has today’s.
      </Small>

      <OfferLine offer={offer} />

      {ratingUrl ? <RatingRow question="How useful were these alerts?" baseUrl={ratingUrl} /> : null}

      <EmailLinkList
        items={[
          ...(one ? [{ href: one.blockUrl, text: "The cases near this receipt, and how they're moving" }] : []),
          ...items.flatMap((i) => (i.dolCaseUrl && i.dolCaseNumber ? [{ href: i.dolCaseUrl, text: `Your PERM case ${i.dolCaseNumber} at DOL` }] : [])),
          // A card's own step links the same page.
          ...(next?.steps.some((s) => s.link?.href.startsWith(STATUSES)) ? [] : [{ href: STATUSES, text: "What each USCIS case status means" }]),
        ]}
      />
    </EmailLayout>
  );
}

UscisStatusChanged.PreviewProps = {
  items: [
    {
      receipt: EXAMPLE_ONLINE_RECEIPT,
      form: "I-485",
      fromStatus: "Case Was Received",
      toStatus: "Fingerprint Fee Was Received",
      tone: "neutral",
      isFinal: false,
      checkedAt: "4:12 AM ET, Nov 24",
      statusUrl: "https://permtracker.app/uscis-case-status?receipt=IOE0000000000",
      blockUrl: "https://permtracker.app/uscis-receipt-blocks/IOE00000",
      dolCaseNumber: null,
      dolCaseUrl: null,
    },
  ],
  unsubscribeUrl: "https://permtracker.app/uscis-alert/unsubscribe?token=abc",
  prefsUrl: "https://permtracker.app/prefs?token=abc",
} satisfies UscisStatusChangedProps;

export default UscisStatusChanged;
