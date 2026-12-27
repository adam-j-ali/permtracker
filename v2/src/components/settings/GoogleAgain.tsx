"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { markGoogleStarted } from "@/lib/auth/googleAttempt";
import { handleOperationError } from "@/lib/errors";

/**
 * For an account with no password: a new Google sign-in shows it's them (convex/lib/provenNow.ts), then comes back to
 * `back`. Google lets them pick any account, and another one comes back to that one's settings, so the line names this
 * account's address. `children` sit beside the button.
 */
export function GoogleAgain({
  message,
  email,
  back,
  children,
}: {
  message: string;
  email: string | undefined;
  back: string;
  children?: ReactNode;
}) {
  const { signIn } = useAuthActions();
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      markGoogleStarted();
      await signIn("google", { redirectTo: back });
    } catch (error) {
      setBusy(false);
      handleOperationError(error, { userMessage: "Couldn’t open Google. Try again." });
    }
  };
  return (
    <div className="space-y-3">
      <p className="text-sm" role="alert">
        {message}
        {email && (
          <>
            {" "}
            This account is{" "}
            <span className="font-semibold break-words" data-private>
              {email}
            </span>
            . Another Google account opens a different one.
          </>
        )}
      </p>{" "}
      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={press} loading={busy} loadingText="Opening Google...">
          Sign in with Google again
        </Button>{" "}
        {children}
      </div>
    </div>
  );
}
