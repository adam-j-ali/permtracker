/** The confirmation for following a USCIS receipt block, or the daily email of the blocks that moved. */
import { ConfirmEmail, Facts, Para } from "./components";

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
    <ConfirmEmail
      previewText={daily ? `Confirm and we'll email you ${dailyPromise}.` : `Confirm and we'll email you when receipt block ${block} moves.`}
      footerText="This address was entered to follow USCIS receipt blocks on PERM Tracker. It isn’t confirmed yet."
      title={daily ? "Confirm your daily email" : "Confirm your follow"}
      line={daily ? "Every receipt block that moved." : "What USCIS does with the cases around yours."}
      picture="bars"
      button="Confirm this follow"
      confirmUrl={confirmUrl}
    >
      {daily ? null : <Facts rows={[{ label: "Your receipt block", value: block, mono: true }]} />}
      <Para>
        {daily
          ? `Confirm and we’ll email you ${dailyPromise}.`
          : `Confirm and we’ll email you about ${what.replace(/^its /, "the ")} in block ${block}: when every number in it has been checked, when the share approved passes a quarter, a half and three quarters, and each Monday with what moved.`}
      </Para>
      {also.length > 0 ? <Para>{`The same click also confirms ${also.join(", ")}.`}</Para> : null}
    </ConfirmEmail>
  );
}

BlockFollowConfirm.PreviewProps = {
  block: "IOE00000",
  what: "its cases",
  dailyPromise: "",
  also: [],
  confirmUrl: "https://permtracker.app/block-alert/confirm?token=preview",
} satisfies BlockFollowConfirmProps;

export default BlockFollowConfirm;
