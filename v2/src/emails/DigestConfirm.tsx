/** The confirmation for the weekly digest (convex/digestSignup.ts). */
import { ConfirmEmail, Para } from "./components";

export interface DigestConfirmProps {
  /** Absolute, purpose-scoped confirmation URL. */
  confirmUrl: string;
}

export function DigestConfirm({ confirmUrl }: DigestConfirmProps) {
  return (
    <ConfirmEmail
      previewText="Confirm and the weekly digest comes to this address on Tuesdays."
      footerText="This address was entered for PERM Tracker’s weekly digest. It isn’t confirmed yet."
      title="Confirm the weekly digest"
      line="One email, every Tuesday."
      picture="news"
      button="Confirm the digest"
      confirmUrl={confirmUrl}
    >
      <Para>
        Where DOL’s queue stands, what the visa bulletin moved, USCIS’s processing times and the rules on their way. Confirm
        and the next issue comes to this address.
      </Para>
    </ConfirmEmail>
  );
}

DigestConfirm.PreviewProps = {
  confirmUrl: "https://permtracker.app/digest/confirm?token=preview",
} satisfies DigestConfirmProps;

export default DigestConfirm;
