/**
 * Double opt-in confirmation for following a USCIS receipt block (convex/blockAlerts.ts), or for the daily email of
 * the blocks that moved. One job, one click, like every confirmation in the set: it names what the click confirms
 * and what will come, and nothing else.
 *
 * @module
 */

import { Section, Text } from "react-email";
import { EmailButton, EmailLayout, QueueStamp } from "./components";
import { SANS_STACK } from "./components/QueueStamp";

export interface BlockFollowConfirmProps {
  /** The block's name as its page heads it ("IOE98260"), or null for the daily email of the blocks that moved. */
  block: string | null;
  /** "its I-485 cases" or "its cases". */
  what: string;
  /** What the daily email promises, when `block` is null. */
  dailyPromise: string;
  /** Other follows the same click confirms, named. */
  also: readonly string[];
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
}

export function BlockFollowConfirm({ block, what, dailyPromise, also, confirmUrl }: BlockFollowConfirmProps) {
  const daily = block === null;
  return (
    <EmailLayout
      previewText={daily ? `Confirm and we'll email you ${dailyPromise}.` : `Confirm and we'll email you when receipt block ${block} moves.`}
      hideSettingsLink
      footerText="This address was entered to follow USCIS receipt blocks on PERM Tracker. It isn’t confirmed yet."
    >
      <QueueStamp eyebrow={daily ? "Every block that moved" : "Your receipt block"} month={daily ? "Daily" : block} />
      <Text className="em-text-body" style={styles.body}>
        {daily
          ? `Confirm and we’ll email you ${dailyPromise}.`
          : `Confirm and we’ll email you about ${what.replace(/^its /, "the ")} in block ${block}: when every number in it has been checked, when the share approved passes a quarter, a half and three quarters, and each Monday with what moved.`}
      </Text>
      {also.length > 0 ? (
        <Text className="em-text-secondary" style={styles.note}>
          The same click also confirms {also.join(", ")}.
        </Text>
      ) : null}
      <Section style={styles.cta}>
        <EmailButton href={confirmUrl} variant="primary">
          Confirm this follow
        </EmailButton>
      </Section>
      <Text className="em-text-secondary" style={styles.note}>
        If you didn&rsquo;t ask for this, ignore it. One reminder comes tomorrow, and nothing after that.
      </Text>
    </EmailLayout>
  );
}

const styles = {
  body: { fontFamily: SANS_STACK, color: "#2A2A2A", fontSize: "16px", lineHeight: "26px", margin: "0 0 24px 0" },
  cta: { marginBottom: "20px" },
  note: { fontFamily: SANS_STACK, color: "#5A5A5A", fontSize: "14px", lineHeight: "22px", margin: "0 0 16px 0" },
};

/** Preview props for the React Email dev server. */
BlockFollowConfirm.PreviewProps = {
  block: "IOE98260",
  what: "its cases",
  dailyPromise: "",
  also: [],
  confirmUrl: "https://permtracker.app/block-alert/confirm?token=abc",
} satisfies BlockFollowConfirmProps;

export default BlockFollowConfirm;
