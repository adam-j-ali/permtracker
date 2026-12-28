"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { useAction } from "convex/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { askWaitingTab } from "@/lib/auth/codeTabs";
import { takeEmailedCode } from "@/lib/auth/emailedCode";
import { afterSignIn, authPageHref } from "@/lib/auth/returnTo";
import { useAuthPageHref } from "@/hooks/useAuthPageHref";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { handleStaleDeployment } from "@/components/error/auth-error";
import { api } from "@convex/_generated/api";
import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";
import { AfterReset } from "@/components/auth/AfterReset";
import { AuthField } from "@/components/auth/AuthField";
import { AuthTurnstile } from "@/components/auth/AuthTurnstile";
import {
  validateEmailValue,
  validatePasswordValue,
  validateConfirmPassword,
  fieldMessage,
  CODE_BOX_LENGTH,
  CODE_LENGTH,
} from "@/lib/auth/signup-validation";
import {
  isAccountLockedError,
  isNetworkError,
  isRateLimitError,
  isInvalidCodeError,
  isExpiredError,
  isBlockedResponseError,
  isMaskedServerError,
  isSecurityCheckExpired,
  blockedResponseMessage,
} from "@/lib/auth/auth-errors";
import {
  trackTurnstileFail,
  trackPasswordResetRequested,
  trackPasswordResetCompleted,
  trackSubmitBlocked,
  captureTurnstileServiceError,
  authBreadcrumb,
} from "@/lib/auth/auth-telemetry";
import { authRateLimitText } from "@/lib/auth/rateLimitText";
import { AnotherCode } from "@/components/auth/AnotherCode";
import { useCodeStepHistory } from "@/hooks/useCodeStepHistory";
import { useWaitingForCode } from "@/hooks/useWaitingForCode";
import { useFormDomSync } from "@/hooks/useFormDomSync";
import { pushWithProgress } from "@/lib/navigationProgress";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { dropOldAsk } from "@/lib/auth/keepSignedIn";
import { EMAIL_MAX } from "@convex/lib/emailShape";

type ResetStep = "email" | "reset";

/** What a press says is still missing, in the order the form asks for it; an email's own field says its part. */
const CHECK_UNFINISHED = "The security check above isn't finished. Give it a moment, then press again.";
const RESET_MISSING = {
  email: "Enter the email address of your account.",
  code: "Enter the whole code from the email.",
  password: "Choose a new password that meets the rules above.",
  confirm: "Type the new password again, the same way.",
} as const;

function StillMissing({ text }: { text: string | null }) {
  return text ? (
    <p role="alert" className="text-sm font-semibold text-data-bad-ink">
      {text}
    </p>
  ) : null;
}

export function ResetPasswordPageClient() {
  useEffect(() => dropOldAsk(), []);
  const { signIn } = useAuthActions();
  const router = useRouter();
  const verifyTurnstile = useAction(api.turnstile.verifyTurnstileToken);

  const [step, setStep] = useState<ResetStep>("email");
  // Back from the email with a code in hand, on a page that doesn't know the address: the code step asks for it too, so
  // nobody asks again (a new request voids the code they already have).
  const [codeFirst, setCodeFirst] = useState(false);
  const [finished, setFinished] = useState(false);
  const loginHref = useAuthPageHref("/login");
  const [isLoading, setIsLoading] = useState(false);

  // Email step
  const [email, setEmail] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // Each value is one run of the widget: Cloudflare takes a token once, so a send starts the next run.
  const [turnstileRun, setTurnstileRun] = useState(0);
  const [turnstileError, setTurnstileError] = useState(false);

  // Reset step
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [newPasswordTouched, setNewPasswordTouched] = useState(false);
  // An autofilled field must enable the button: see useFormDomSync.
  const emailFormRef = useFormDomSync({ email: setEmail });
  const resetFormRef = useFormDomSync({ resetEmail: setEmail, code: setCode, newPassword: setNewPassword, confirmPassword: setConfirmPassword });
  const [confirmTouched, setConfirmTouched] = useState(false);

  // Opened by the button in the code's email (src/lib/auth/emailedCode.ts): the code is here, and the address comes from
  // the tab that asked for it, or from the person.
  const [codeFilled, setCodeFilled] = useState(false);
  useEffect(() => {
    const linked = takeEmailedCode("reset-code");
    if (!linked) return;
    setCode(linked);
    setCodeFilled(true);
    setCodeFirst(true);
    setStep("reset");
  }, []);
  useEffect(() => {
    if (codeFilled) return askWaitingTab("reset-code", (tab) => setEmail((now) => now || tab.email));
  }, [codeFilled]);
  useWaitingForCode(step === "reset" && !codeFirst && !finished, "reset-code", () => ({
    email,
    page: "reset",
    onward: afterSignIn("login"),
  }));

  const emailValidation = validateEmailValue(email, emailTouched);
  const newPasswordValidation = validatePasswordValue(newPassword, newPasswordTouched);
  const confirmValidation = validateConfirmPassword(confirmPassword, newPassword, confirmTouched);

  const emailFirstMissing = useMemo<null | "email" | "turnstile">(() => {
    if (emailValidation.state !== "valid") return "email";
    if (!turnstileToken) return "turnstile";
    return null;
  }, [emailValidation.state, turnstileToken]);

  // Each step's button keeps its label and stays pressable, as on sign-up and sign-in: a press says what's still missing.
  const [emailStepPressed, setEmailStepPressed] = useState(false);
  const [resetStepPressed, setResetStepPressed] = useState(false);

  const resetFirstMissing = useMemo<null | "email" | "code" | "password" | "confirm">(() => {
    if (codeFirst && validateEmailValue(email, true).state !== "valid") return "email";
    if (code.replace(/\s+/g, "").length < CODE_LENGTH) return "code";
    if (newPasswordValidation.state !== "valid") return "password";
    if (confirmValidation.state !== "valid") return "confirm";
    return null;
  }, [codeFirst, email, code, newPasswordValidation.state, confirmValidation.state]);


  const codeAsked = () => {
    trackPasswordResetRequested();
    setTurnstileToken(null); // its widget goes with this step
    codeWentTo.current = email;
    setCodeFirst(false);
    setStep("reset");
    toast.success("If an account exists with this email, a reset code is on its way.");
  };
  /** Back through sign-in, which sends a signed-in visitor on to the page they first asked for. */
  const onward = () => pushWithProgress(router, authPageHref("/login", window.location.search, window.location.hash));
  const codeWentTo = useRef("");
  const backToEmail = useCodeStepHistory(
    step === "reset",
    // The reset is done and its last screen is up: Back leaves the page, as from any other.
    () => (finished ? window.history.back() : setStep("email")),
    () => {
      if (!codeFirst) setEmail(codeWentTo.current);
      setStep("reset");
    },
  );

  const handleEmailSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    authBreadcrumb("reset_email_submit_attempt");

    if (emailFirstMissing) {
      setEmailStepPressed(true);
      setEmailTouched(true);
      trackSubmitBlocked("reset_password", emailFirstMissing);
      return;
    }

    setIsLoading(true);

    try {
      // Pre-flight Turnstile — same pattern as signup. A passing check returns a one-time pass, and the reset
      // request has to carry it: the server refuses to send a code without one (convex/lib/turnstilePass.ts).
      let turnstilePass: string | undefined;
      // firstMissing guarded that there's a token. It's spent by this send, whatever comes back, so the widget runs
      // again at once and the next try has one of its own.
      const token = turnstileToken!;
      setTurnstileToken(null);
      setTurnstileRun((n) => n + 1);
      try {
        const verifyResult = await verifyTurnstile({ token });
        if (!verifyResult.success) {
          trackTurnstileFail("reset_password", "siteverify_rejected");
          toast.error(verifyResult.error || "Security check failed. Please try again.");
          setIsLoading(false);
          return;
        }
        turnstilePass = verifyResult.pass;
      } catch (verifyError) {
        captureTurnstileServiceError(verifyError, "reset_password");
        trackTurnstileFail("reset_password", "service_error");
        toast.error("Couldn’t verify the security check. Please try again.");
        setIsLoading(false);
        return;
      }

      authBreadcrumb("reset_turnstile_verified");

      const formData = new FormData();
      formData.set("email", email);
      formData.set("flow", "reset");
      if (turnstilePass) formData.set("turnstilePass", turnstilePass);

      await signIn("password", formData);
      codeAsked();
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);

      // Checked before everything else: the fall-through below says a code
      // was sent, which is false when the request never reached the proxy.
      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
      } else if (isSecurityCheckExpired(message)) {
        // The pass was missing, used or expired.
        trackTurnstileFail("reset_password", "expired");
        toast.error("The security check expired. Please try again.");
      } else if (isRateLimitError(message)) {
        captureError(error, { operation: "resetPasswordRequest" });
        toast.error(authRateLimitText(message));
      } else if (isNetworkError(message)) {
        captureError(error, { operation: "resetPasswordRequest" });
        toast.error("Network error. Please check your connection and try again.");
      } else {
        // The server answers every address the same (users.codeAsked). An answer that differs anyway reads the same
        // here, so the page never says whether an address has an account; the code step says what to do with no code.
        codeAsked();
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleResetSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    authBreadcrumb("reset_code_submit_attempt");

    if (resetFirstMissing) {
      setResetStepPressed(true);
      if (resetFirstMissing === "email") setEmailTouched(true);
      setNewPasswordTouched(true);
      setConfirmTouched(true);
      trackSubmitBlocked("reset_password", `code_step_${resetFirstMissing}`);
      return;
    }

    setIsLoading(true);

    try {
      const formData = new FormData();
      formData.set("email", email);
      formData.set("code", code);
      formData.set("newPassword", newPassword);
      formData.set("flow", "reset-verification");

      const result = await signIn("password", formData);
      trackPasswordResetCompleted();
      // The code proved the address, so finishing a reset signs this browser in and signs every other one out.
      if (result?.signingIn) {
        setFinished(true);
        return;
      }
      toast.success("Your password is changed. Sign in with the new one.");
      onward();
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);
      const lower = message.toLowerCase();

      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
      } else if (isAccountLockedError(message)) {
        toast.error(ACCOUNT_LOCKED_TEXT);
      } else if (isExpiredError(message)) {
        toast.error("Reset code expired. Please request a new one.");
      } else if (lower.includes("invalid password") || lower.includes("at least 8 characters")) {
        toast.error("Password doesn’t meet requirements. Must be at least 8 characters.");
      } else if (isInvalidCodeError(message) || isMaskedServerError(message)) {
        // Convex masks "Could not verify code" as a bare "Server Error".
        toast.error("That reset code didn’t work. Check it, or request a new one.");
      } else if (isRateLimitError(message)) {
        toast.error(authRateLimitText(message));
      } else if (isNetworkError(message)) {
        toast.error("Network error. Please check your connection and try again.");
      } else {
        captureError(error, { operation: "resetPassword" });
        console.warn("[Reset Password] Unhandled error type:", message);
        toast.error("Couldn’t reset your password. Try again, or contact support.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  if (finished) return <AfterReset onward={onward} />;
  if (step === "reset") {
    return (
      <Card >
        <CardHeader>
          <h1 className={APP_PAGE_TITLE}>
            Reset your password
          </h1>
        </CardHeader>
        <CardContent className="space-y-6">
          {codeFirst ? (
            <p className="text-base leading-relaxed text-muted-foreground">
              {codeFilled
                ? "Your code is filled in. It needs the email address it was sent to, and a new password."
                : "Enter the email you asked with, the code from our email, and a new password."}
            </p>
          ) : (
            <p id="code-sent" className="text-base leading-relaxed text-muted-foreground">
              Enter the code sent to{" "}
              <span className="font-semibold text-foreground">{email}</span> and
              choose a new password.
            </p>
          )}

          {/* Its own key: without one React keeps the first step's email box here, and autoFocus never runs. */}
          <form key="code" method="post" ref={resetFormRef} onSubmit={handleResetSubmit} className="space-y-5" noValidate>
            {codeFirst ? (
              <AuthField
                maxLength={EMAIL_MAX}
                id="resetEmail"
                label="Email"
                component="input"
                type="email"
                autoComplete="email"
                value={email}
                onChange={setEmail}
                onBlur={() => setEmailTouched(true)}
                state={emailValidation.state}
                error={fieldMessage(emailValidation)}
                disabled={isLoading}
                autoFocus
                required
              />
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="code" className="text-sm font-bold">
                Reset code
              </Label>
              <Input
                id="code"
                name="code"
                type="text"
                autoComplete="one-time-code"
                placeholder="XXXXXXXXXXXX"
                maxLength={CODE_BOX_LENGTH}
                autoFocus={!codeFirst}
                aria-describedby={codeFirst ? undefined : "code-sent"}
                required
                disabled={isLoading}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mono text-lg text-center"
              />
            </div>

            <AuthField
              id="newPassword"
              label="New password"
              component="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={setNewPassword}
              onBlur={() => setNewPasswordTouched(true)}
              state={newPasswordValidation.state}
              error={fieldMessage(newPasswordValidation)}
              helperText="At least 8 characters"
              helperMet={newPassword.length >= 8}
              disabled={isLoading}
              required
            />

            <AuthField
              id="confirmPassword"
              label="Confirm password"
              component="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              onBlur={() => setConfirmTouched(true)}
              state={confirmValidation.state}
              error={fieldMessage(confirmValidation)}
              disabled={isLoading}
              required
            />

            <StillMissing text={resetStepPressed && resetFirstMissing ? RESET_MISSING[resetFirstMissing] : null} />{" "}
            <Button
              type="submit"
              className="w-full"
              loading={isLoading}
              loadingText="Resetting..."
              disabled={isLoading}
            >
              Reset password
            </Button>
          </form>

          <AnotherCode address={codeFirst ? undefined : email} onAsk={backToEmail} />

          <div className="pt-4 text-center border-t-2 border-border">
            <button
              onClick={backToEmail}
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
            >
              <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
              Back to email
            </button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card >
      <CardHeader>
        <h1 className={APP_PAGE_TITLE}>
          Reset your password
        </h1>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-base leading-relaxed text-muted-foreground">
          Enter your email address and we&apos;ll send you a code to reset your
          password.
        </p>

        <form method="post" ref={emailFormRef} onSubmit={handleEmailSubmit} className="space-y-5" noValidate>
          <AuthField
            maxLength={EMAIL_MAX}
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={setEmail}
            onBlur={() => setEmailTouched(true)}
            state={emailValidation.state}
            error={fieldMessage(emailValidation)}
            disabled={isLoading}
            required
          />

          <div className="space-y-2">
            <AuthTurnstile
              key={turnstileRun}
              action="password-reset"
              appearance="always"
              onVerify={(token) => {
                setTurnstileToken(token);
                setTurnstileError(false);
                authBreadcrumb("reset_turnstile_token_received");
              }}
              onError={() => {
                setTurnstileToken(null);
                setTurnstileError(true);
                trackTurnstileFail("reset_password", "service_error");
              }}
              onExpire={() => {
                setTurnstileToken(null);
                trackTurnstileFail("reset_password", "expired");
              }}
            />
            {turnstileError && (
              <p
                role="alert"
                className="text-center text-sm font-bold text-destructive"
              >
                Verification check failed. Refresh the page and try again.
              </p>
            )}
          </div>

          <StillMissing text={emailStepPressed && emailFirstMissing === "turnstile" ? CHECK_UNFINISHED : null} />{" "}
          <Button
            type="submit"
            className="w-full"
            loading={isLoading}
            loadingText="Sending..."
            disabled={isLoading}
          >
            Send reset code
          </Button>
        </form>

        <p className="text-base leading-relaxed text-muted-foreground">
          Already have a code from us?{" "}
          <button
            type="button"
            onClick={() => {
              setCodeFirst(true);
              setStep("reset");
            }}
            className="inline-flex min-h-11 items-center font-bold text-foreground underline underline-offset-4 hover:text-primary-text"
          >
            Enter it
          </button>
        </p>

        <div className="pt-4 text-center border-t-2 border-border">
          <p className="text-base leading-relaxed text-muted-foreground">
            Remember your password?{" "}
            <Link
              href={loginHref}
              className="text-foreground font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
            >
              Sign in
            </Link>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
