/**
 * The code for setting a new password (convex/ResendPasswordReset.ts): the code, a button that opens the reset page
 * with it typed in (convex/lib/codeLink.ts), how long it lasts, and what to do if they didn't ask. Nothing else belongs
 * in it.
 */
import { Link } from "react-email";

import { codeLink } from "../../convex/lib/codeLink";
import { CodeBox, EmailLayout, MainButton, Para, Small } from "./components";

export interface PasswordResetCodeProps {
  /** The one-time code. */
  code: string;
}

export function PasswordResetCode({ code }: PasswordResetCodeProps) {
  return (
    <EmailLayout
      previewText={`${code} is your reset code. It lasts 10 minutes.`}
      hero={{ title: "Your password reset code" }}
      footerText="You're receiving this email because a password reset was requested for this email address."
      hideSettingsLink
    >
      <CodeBox code={code} />
      <Para>Enter it on the reset page to set a new password. The button fills it in for you. It expires in 10 minutes.</Para>
      <MainButton href={codeLink("reset-code", code)}>Reset password</MainButton>
      <Small>
        If you didn&rsquo;t ask to reset your password, ignore this email and your password stays the same. If you&rsquo;re
        worried someone else is trying to get in, write to{" "}
        <Link href="mailto:support@permtracker.app" className="em-link" style={{ color: "#3A3A3A", textDecorationLine: "underline" }}>
          support@permtracker.app
        </Link>
        .
      </Small>
    </EmailLayout>
  );
}

PasswordResetCode.PreviewProps = { code: "ABCDEFGHJKLM" } satisfies PasswordResetCodeProps;

export default PasswordResetCode;
