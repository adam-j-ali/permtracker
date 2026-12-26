/**
 * The code for signing in, or for moving an account to this address (convex/ResendOTP.ts, convex/emailMove.ts): the
 * code, how long it lasts, and what to do if they didn't ask. Nothing else belongs in it.
 */
import { CodeBox, EmailLayout, Para, Small } from "./components";

export interface VerificationCodeProps {
  /** The one-time code. */
  code: string;
  /** What the code is for: signing in, or moving an account to this address. */
  use?: "sign-in" | "email-change";
}

export function VerificationCode({ code, use = "sign-in" }: VerificationCodeProps) {
  const moving = use === "email-change";
  return (
    <EmailLayout
      previewText={`${code} is your code. It lasts 10 minutes.`}
      hero={{ title: moving ? "Your code to confirm this email" : "Your sign-in code" }}
      footerText="You're receiving this email because someone requested a verification code for this email address."
      hideSettingsLink
    >
      <CodeBox code={code} />
      <Para>
        {moving
          ? "Enter it in Settings to move your PERM Tracker account to this address."
          : "Enter it on the PERM Tracker page you have open."}{" "}
        It expires in 10 minutes.
      </Para>
      <Small>
        If you didn&rsquo;t ask for this code, ignore this email. Someone may have typed your address by mistake, and
        nothing happens unless the code is used.
      </Small>
    </EmailLayout>
  );
}

VerificationCode.PreviewProps = { code: "ABCDEFGHJKLM" } satisfies VerificationCodeProps;

export default VerificationCode;
