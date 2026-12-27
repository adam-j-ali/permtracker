/**
 * The confirmation for a case alert, for one DOL case or a pasted list. The number, and DOL's status as we hold it, are
 * the reader's check for a typo, so both stand above the button.
 */
import { Section } from "react-email";

import { ConfirmEmail, Facts, Para, Small } from "./components";
import { STATUS_BLOCK } from "./components/StatusRail";
import { caseStatusTint, prettyStatus } from "../lib/statusTone";

/** One case a confirmation for several names. */
export interface ConfirmCase {
  caseNumber: string;
  /** DOL's status as we hold it, or null when we don't hold the case, or couldn't check. */
  status: string | null;
}

/**
 * Up to this many cases, the list sits above the button, where it's read before the click. A longer list goes
 * under the button, which says so, because a button a hundred rows down isn't found.
 */
export const LIST_ABOVE_BUTTON_MAX = 10;

/** How many of the numbers we don't hold are named in the sentence. The rest are marked in the list. */
const NOT_HELD_NAMED = 6;

/**
 * The list's own, shorter font stacks. Every cell carries its styles inline, a list can run to 100 rows, and
 * Gmail cuts a message off past 102 KB, taking the footer's links with it: the full stacks cost 15 KB there.
 */
const LIST_MONO = "'JetBrains Mono', Menlo, Consolas, monospace";
const LIST_SANS = "'Space Grotesk', Arial, sans-serif";

export interface CaseAlertConfirmProps {
  /** DOL case number, normalised, as the reader typed it. */
  caseNumber: string;
  /** The case's current status, or null when the mirror does not hold it. */
  currentStatus?: string | null;
  /** The employer on the case, when the mirror carries one. */
  employerName?: string | null;
  /**
   * The day DOL's record was first seen showing the current status, formatted, or null when unknown. See the
   * note in `CaseStatusChanged`.
   */
  asOf?: string | null;
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
  /**
   * True when the subscriber also ticked the product-news box, so the same
   * confirm click opts them into that as well.
   *
   * A plain sentence, never a link and never a second button: this email
   * carries no onward links and everything on it is subordinate to the confirm
   * button. But the sentence has to be here, because a click that confirms two
   * things is only consent for the second if the email said so.
   */
  includesNews?: boolean;
  /** Optional, default off: links already in inboxes predate it. */
  includesNewsletter?: boolean;
  /**
   * True when DOL's record couldn't be read for this email. A failed read is never "no record": the email says
   * the check couldn't run, instead of calling a correct number what a typo looks like.
   */
  lookupFailed?: boolean;
  /**
   * What to call this filing, with its article: "a PERM case", "a prevailing
   * wage request", "an LCA". From `programNounWithArticle` at the call site.
   *
   * A prop rather than a constant because DOL's case-status endpoint serves
   * three programs and this email is sent for all of them. The subject line
   * and the text part were already program-correct; this footer was the one
   * string still saying "a PERM case" over a wage request, which is the kind
   * of wrong that makes a reader doubt the whole subscription.
   */
  nounWithArticle?: string;
  /**
   * Every case the click confirms, this one included, when there are several: a pasted list, or the cases typed
   * inside this address's ten minutes after an earlier confirmation. Each is named with DOL's status as we hold
   * it, because a click is consent only for what the email said, and the status is what catches a typo. With
   * several, the email is about the list: `caseNumber`, `currentStatus` and `employerName` aren't drawn.
   */
  cases?: readonly ConfirmCase[];
}

export function CaseAlertConfirm({
  caseNumber,
  currentStatus = null,
  employerName = null,
  asOf = null,
  confirmUrl,
  includesNews = false,
  includesNewsletter = false,
  nounWithArticle = "a PERM case",
  lookupFailed = false,
  cases = [],
}: CaseAlertConfirmProps) {
  const shared = { picture: "bell" as const, includesNews, includesNewsletter, button: "Confirm these alerts", confirmUrl };

  if (cases.length > 1) {
    const notHeld = cases.filter((c) => c.status === null).map((c) => c.caseNumber);
    const listFirst = cases.length <= LIST_ABOVE_BUTTON_MAX;
    const list = <CaseList cases={cases} lookupFailed={lookupFailed} />;
    return (
      <ConfirmEmail
        {...shared}
        previewText={`Confirm and we'll email you when DOL's status for any of these ${cases.length} cases changes.`}
        footerText={`This address was entered to be told when the status of ${cases.length} DOL cases changes. It isn’t confirmed yet.`}
        title={`Confirm alerts for ${cases.length} cases`}
        line={
          lookupFailed
            ? "Couldn’t check DOL’s record just now"
            : notHeld.length === 0
              ? `All ${cases.length} are in our records`
              : `${cases.length - notHeld.length} of them are in our records`
        }
        after={listFirst ? null : list}
      >
        <Para>{`If these are your cases, confirm below. ${promise("any of them", "each one")}`}</Para>
        {lookupFailed ? (
          <Para>
            We couldn’t check these case numbers just now. Check them against your receipts before you confirm. If you
            confirm, we’ll start watching them and email you the first time a status moves after that.
          </Para>
        ) : notHeld.length > 0 ? (
          <Para>
            {`We don’t hold ${notHeld.length} of them yet: `}
            {notHeld.slice(0, NOT_HELD_NAMED).map((number, i) => (
              <span key={number}>
                {i > 0 ? ", " : ""}
                <span style={{ whiteSpace: "nowrap" }}>{number}</span>
              </span>
            ))}
            {notHeld.length > NOT_HELD_NAMED ? ` and ${notHeld.length - NOT_HELD_NAMED} more, marked in the list` : ""}
            {`. That’s normal for a recent filing, and it’s also what a typo looks like, so check ${notHeld.length === 1 ? "it against your receipt" : "them against your receipts"} first.`}
          </Para>
        ) : null}
        {listFirst ? list : <Para>{`All ${cases.length} are listed under the button.`}</Para>}
      </ConfirmEmail>
    );
  }

  const known = currentStatus !== null;
  return (
    <ConfirmEmail
      {...shared}
      previewText={
        known
          ? `Confirm and we'll email you when DOL's status for this case changes.`
          : lookupFailed
            ? `We couldn't check this case number just now. Check it before you confirm.`
            : `We don't hold this case number yet. Check it before you confirm.`
      }
      footerText={`This address was entered to be told when ${nounWithArticle}’s status changes. It isn’t confirmed yet.`}
      title="Confirm your case alert"
      line="An email each time DOL’s status changes."
    >
      <Facts
        rows={[
          { label: "Your case number", value: caseNumber, mono: true },
          {
            label: "DOL’s status",
            value: known ? prettyStatus(currentStatus) : lookupFailed ? "Couldn’t check DOL’s record just now" : "Not in our records yet",
          },
          ...(known && employerName ? [{ label: "Employer", value: employerName }] : []),
        ]}
      />
      {known ? (
        <>
          <Para>{`If that’s your case, confirm below. ${promise("it", "it")}`}</Para>
          <Small>
            {asOf ? `DOL’s record has shown the status since at least ${asOf}. ` : ""}
            If it isn’t your case, ignore this and enter the number again.
          </Small>
        </>
      ) : lookupFailed ? (
        <Para>
          We couldn’t check this case number just now. Check it against your receipt before you confirm. If you confirm, we’ll
          start watching it and email you the first time its status moves after that.
        </Para>
      ) : (
        <Para>
          We don’t hold this case number yet. That’s normal for a recent filing, and it’s also what a typo looks like, so
          check it against your receipt first. If you confirm, we’ll start watching it and email you the first time its
          status moves after that.
        </Para>
      )}
    </ConfirmEmail>
  );
}

/** What the click turns on: how soon a change is emailed, and how long the watch runs (caseAlerts.ts WATCH_AFTER_DECISION_MS). */
function promise(whose: string, each: string): string {
  return `We’ll email you every time DOL’s status for ${whose} changes, usually within minutes on weekdays, and we’ll keep watching ${each === "it" ? "for a year after it’s decided" : "each one for a year after it’s decided"}, in case it’s appealed or reopened.`;
}

function CaseList({ cases, lookupFailed }: { cases: readonly ConfirmCase[]; lookupFailed: boolean }) {
  return (
    <Section style={styles.listWrap}>
      <table width="100%" cellPadding={0} cellSpacing={0} border={0} style={styles.list}>
        <caption className="em-text-secondary" style={styles.listCaption}>
          The cases this confirms
        </caption>
        <thead>
          <tr>
            <th scope="col" align="left" className="em-text-secondary" style={styles.listHead}>
              Case number
            </th>
            <th scope="col" align="left" className="em-text-secondary" style={styles.listHead}>
              DOL’s status
            </th>
          </tr>
        </thead>
        <tbody>
          {cases.map((c) => (
            <tr key={c.caseNumber}>
              <td className="em-text em-divider" style={{ ...styles.listNumber, borderLeft: `6px solid ${STATUS_BLOCK[caseStatusTint(c.status)].fill}` }}>
                {c.caseNumber}
              </td>
              <td className={c.status ? "em-text-body em-divider" : "em-text-secondary em-divider"} style={c.status ? styles.listStatus : styles.listStatusNone}>
                {c.status ? prettyStatus(c.status) : lookupFailed ? "Couldn’t check" : "Not in our records yet"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

const listCell = { fontSize: "14px", lineHeight: "20px", padding: "8px 6px", borderTop: "1px solid #D9D9D9" } as const;
const styles = {
  listWrap: { margin: "0 0 20px 0" },
  list: { borderCollapse: "collapse" as const },
  listCaption: { fontFamily: LIST_SANS, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", textAlign: "left" as const, paddingBottom: "6px" },
  listHead: { fontFamily: LIST_SANS, color: "#5A5A5A", fontSize: "14px", lineHeight: "20px", fontWeight: 600 as const, padding: "6px" },
  listNumber: { ...listCell, fontFamily: LIST_MONO, color: "#000001", paddingLeft: "10px" },
  listStatus: { ...listCell, fontFamily: LIST_SANS, color: "#2A2A2A" },
  listStatusNone: { ...listCell, fontFamily: LIST_SANS, color: "#5A5A5A" },
} as const;

/** Preview props for the React Email dev server. */
CaseAlertConfirm.PreviewProps = {
  caseNumber: "G-100-26070-123456",
  currentStatus: "ANALYST REVIEW",
  employerName: "Example Systems, Inc.",
  asOf: "December 21, 2026",
  confirmUrl: "https://permtracker.app/case-alert/confirm?token=preview",
} satisfies CaseAlertConfirmProps;

export default CaseAlertConfirm;
