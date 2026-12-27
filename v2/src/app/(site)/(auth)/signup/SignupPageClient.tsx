"use client";

import { useAuthActions } from "@convex-dev/auth/react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useAction, useMutation } from "convex/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { takeHandedEmail } from "@/lib/auth/handedEmail";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NavLink } from "@/components/ui/nav-link";
import { analyticsOffHere } from "@/lib/analytics";
import { countNewAccount } from "@/lib/ga4Counts";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { handleStaleDeployment } from "@/components/error/auth-error";
import { api } from "@convex/_generated/api";
import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";
import { AuthField } from "@/components/auth/AuthField";
import { SignupSidePicker } from "@/components/auth/SignupSidePicker";
import type { Side } from "@/lib/audience";
import { readSignupSide, saveSignupSide } from "@/lib/onboarding/signupSide";
import { AuthTurnstile } from "@/components/auth/AuthTurnstile";
import {
  CODE_BOX_LENGTH,
  validateEmailValue,
  validateNameValue,
  validatePasswordValue,
  fieldMessage,
} from "@/lib/auth/signup-validation";
import type { FieldValidation } from "@/lib/auth/signup-validation";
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
  signupRefusal,
  isInvalidEmailError,
  nameRefusalText,
  SIGNUP_REFUSED_TEXT,
  serverSentence,
} from "@/lib/auth/auth-errors";
import {
  trackTurnstileFail,
  trackSignupFieldInvalid,
  trackSubmitBlocked,
  trackSignupSucceeded,
  trackSignupRefused,
  captureTurnstileServiceError,
  authBreadcrumb,
} from "@/lib/auth/auth-telemetry";
import { charLimitMessage } from "@/components/ui/char-limit";
import { authRateLimitText } from "@/lib/auth/rateLimitText";
import { AnotherCode, anotherCodeSent } from "@/components/auth/AnotherCode";
import { useCodeStepHistory } from "@/hooks/useCodeStepHistory";
import { useWaitingForCode } from "@/hooks/useWaitingForCode";
import { useFormDomSync } from "@/hooks/useFormDomSync";
import { StorageBlockedNotice } from "@/components/auth/StorageBlockedNotice";
import { RefusedCode, useRefusedCode } from "@/components/auth/RefusedCode";
import { afterSignIn } from "@/lib/auth/returnTo";
import { useAuthPageHref } from "@/hooks/useAuthPageHref";
import { SignupLine } from "@/components/auth/SignupPicture";
import { pushWithProgress } from "@/lib/navigationProgress";
import { GOOGLE_UNFINISHED_TEXT, googleDidNotFinish, onReturnFromGoogle } from "@/lib/auth/googleAttempt";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { useGoogleSignIn } from "@/hooks/useGoogleSignIn";
import { GoogleWindowNote } from "@/components/auth/GoogleWindowNote";
import { dropOldAsk } from "@/lib/auth/keepSignedIn";

type SignupStep = "credentials" | "verification";

export function SignupPageClient() {
  useEffect(() => dropOldAsk(), []);
  const { signIn } = useAuthActions();
  const router = useRouter();
  const recordMyLogin = useMutation(api.users.recordMyLogin);
  const verifyTurnstile = useAction(api.turnstile.verifyTurnstileToken);

  const [step, setStep] = useState<SignupStep>("credentials");
  // Which side the account is for, asked first so setup and the home open on the right one (sideWithPick). It never
  // stops a press: people pressed the button first and were turned back, and setup's own first screen asks it of any
  // account that hasn't said (RoleStep).
  const [side, setSideState] = useState<Side | null>(null);
  useEffect(() => setSideState(readSignupSide()), []);
  const setSide = useCallback((next: Side) => {
    setSideState(next);
    saveSignupSide(next);
  }, []);
  const loginHref = useAuthPageHref("/login");
  const resetHref = useAuthPageHref("/reset-password");
  // The server refused the sign-up in a way that may mean the address already has an account (signupRefusal).
  const [refused, setRefused] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [asking, setAsking] = useState(false);
  const google = useGoogleSignIn("signup");
  const { connecting: isGoogleLoading, setConnecting: setIsGoogleLoading } = google;

  // Field values
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");

  // The address an alert form just used (AccountOffer), handed over in this tab's session storage and read once after
  // the first render, so the server's HTML and the first paint agree.
  // A Google attempt from this tab that came back without signing in says so once (src/lib/auth/googleAttempt.ts).
  useEffect(() => {
    const say = () => {
      if (googleDidNotFinish()) toast.error(GOOGLE_UNFINISHED_TEXT);
    };
    say();
    return onReturnFromGoogle(() => {
      setIsGoogleLoading(false);
      say();
    });
  }, [setIsGoogleLoading]);

  useEffect(() => {
    const handed = takeHandedEmail();
    if (handed) setEmail((now) => now || handed);
  }, []);

  // "Touched" flags — a field only shows invalid state after first blur or
  // an attempted submit, so users aren’t yelled at while typing.
  const [emailTouched, setEmailTouched] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [passwordTouched, setPasswordTouched] = useState(false);
  // An autofilled field must enable the button: see useFormDomSync.
  const credentialsFormRef = useFormDomSync({
    email: setEmail,
    name: setName,
    password: setPassword,
  });

  // Track which fields have already had an "invalid" event reported, so
  // every keystroke doesn’t spam PostHog. A ref (not state) — we don’t
  // need to re-render when it changes.
  const reportedInvalidRef = useRef<Set<string>>(new Set());

  // Turnstile state
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // Each value is one run of the widget: Cloudflare takes a token once, so a send starts the next run.
  const [turnstileRun, setTurnstileRun] = useState(0);
  const [turnstileError, setTurnstileError] = useState(false);

  // Verification step only needs the email
  const [verificationEmail, setVerificationEmail] = useState("");
  const sentCode = useRefusedCode(step === "verification");
  useWaitingForCode(step === "verification", "code", () => ({ email: verificationEmail, page: "signup", onward: afterSignIn("signup") }));
  const backToForm = useCodeStepHistory(
    step === "verification",
    () => setStep("credentials"),
    () => setStep("verification"),
  );
  const changeAddress = () => {
    setPassword("");
    setPasswordTouched(false);
    sentCode.toEmailBox();
    backToForm();
  };

  // Derived validation state
  const emailValidation = validateEmailValue(email, emailTouched);
  const nameValidation = validateNameValue(name, nameTouched);
  const passwordValidation = validatePasswordValue(password, passwordTouched);

  const firstMissing = useMemo<
    null | "email" | "name" | "password" | "turnstile"
  >(() => {
    if (emailValidation.state !== "valid") return "email";
    if (nameValidation.state === "invalid") return "name";
    if (passwordValidation.state !== "valid") return "password";
    if (!turnstileToken) return "turnstile";
    return null;
  }, [emailValidation.state, nameValidation.state, passwordValidation.state, turnstileToken]);

  // The button keeps its label (the design system's rule): what's missing is said under the field it's missing
  // from, once a press shows it. A label that read "Enter your email" looked like an instruction in a dead button.
  const [checkPending, setCheckPending] = useState(false);

  const reportIfNewInvalid = useCallback(
    (field: string, reason: string | undefined) => {
      if (!reason) return;
      if (reportedInvalidRef.current.has(field)) return;
      reportedInvalidRef.current.add(field);
      trackSignupFieldInvalid(field, reason);
    },
    [],
  );

  // Field config drives blur handling so each field's touched-setter +
  // validator + telemetry key live in ONE place. The map key IS the reportKey.
  // There's no "confirm password" box (Oct 26 2026): the password field's own
  // show button lets a typo be read, and web.dev's sign-up guidance drops it.
  const fieldConfig = useMemo<
    Record<
      "email" | "name" | "password",
      { setTouched: (v: boolean) => void; validate: () => FieldValidation }
    >
  >(
    () => ({
      email: { setTouched: setEmailTouched, validate: () => validateEmailValue(email, true) },
      name: { setTouched: setNameTouched, validate: () => validateNameValue(name, true) },
      password: { setTouched: setPasswordTouched, validate: () => validatePasswordValue(password, true) },
    }),
    [email, name, password],
  );

  const handleBlur = useCallback(
    (field: "email" | "name" | "password") => {
      // `field` is a closed literal union, not user input — safe record access.
      const cfg = fieldConfig[field];
      cfg.setTouched(true);
      const v = cfg.validate();
      if (v.state === "invalid") reportIfNewInvalid(field, v.reason);
    },
    [fieldConfig, reportIfNewInvalid],
  );

  const handleCredentialsSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    authBreadcrumb("signup_submit_attempt");
    // If somehow submitted while blocked (keyboard Enter past disabled button),
    // promote everything to touched and report which gate failed.
    if (firstMissing) {
      setEmailTouched(true);
      setNameTouched(true);
      setPasswordTouched(true);
      trackSubmitBlocked("signup", firstMissing);
      // Every field now says what it needs; the first one that needs something gets the focus.
      if (firstMissing === "turnstile") setCheckPending(true);
      else document.getElementById(firstMissing)?.focus();
      return;
    }
    setCheckPending(false);

    setIsLoading(true);
    setRefused(false);

    try {
      // Pre-flight Turnstile verification — must pass before signIn.
      let turnstilePass: string | undefined;
      // firstMissing guarded that there's a token. It's spent by this send, whatever comes back, so the widget runs
      // again at once and the next try has one of its own.
      const token = turnstileToken!;
      setTurnstileToken(null);
      setTurnstileRun((n) => n + 1);
      try {
        const verifyResult = await verifyTurnstile({ token });
        turnstilePass = verifyResult.pass;
        if (!verifyResult.success) {
          trackTurnstileFail("signup", "siteverify_rejected");
          toast.error(verifyResult.error || "Security check failed. Please try again.");
          setIsLoading(false);
          return;
        }
      } catch (verifyError) {
        captureTurnstileServiceError(verifyError, "signup");
        trackTurnstileFail("signup", "service_error");
        toast.error("Couldn’t verify the security check. Please try again.");
        setIsLoading(false);
        return;
      }

      authBreadcrumb("signup_turnstile_verified");

      // Build FormData — Convex Auth expects these exact field names.
      const formData = new FormData();
      formData.set("email", email);
      if (name.trim()) formData.set("name", name.trim());
      formData.set("password", password);
      formData.set("flow", "signUp");
      // The server refuses a new password account without the one-time pass
      // the check just returned (convex/lib/turnstilePass.ts).
      if (turnstilePass) formData.set("turnstilePass", turnstilePass);
      formData.set("codeKey", sentCode.newKey());

      const result = await signIn("password", formData);
      authBreadcrumb("signup_signin_completed");

      if (result.signingIn) {
        toast.success("Welcome to PERM Tracker.");
        localStorage.setItem("perm_last_login_at", String(Date.now()));
        recordMyLogin({ analyticsOff: analyticsOffHere() }).then(countNewAccount).catch((err) => console.warn("[recordMyLogin] failed:", err));
        trackSignupSucceeded("email_password", side !== null);
        pushWithProgress(router, afterSignIn("signup"));
      } else {
        // The code is on its way. This step's widget goes with the step, so a token it holds is let go too: coming
        // back asks the check for a fresh one.
        setTurnstileToken(null);
        setVerificationEmail(email);
        setStep("verification");
        toast.success("Verification code sent to your email");
      }
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);

      // A challenge or rate-limit page answered instead of the auth proxy.
      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
        return;
      }

      // The one-time pass was missing, used or expired (a page open across a
      // deploy, or a very slow submit).
      if (isSecurityCheckExpired(message)) {
        trackTurnstileFail("signup", "expired");
        toast.error("The security check expired. Please try again.");
        return;
      }

      // Server-level validation rejections — surface at the right field
      const badName = nameRefusalText(message);
      if (badName) {
        setNameTouched(true);
        toast.error(badName);
        return;
      }
      if (isInvalidEmailError(message)) {
        setEmailTouched(true);
        toast.error("Please enter a valid email address.");
        return;
      }
      if (isRateLimitError(message)) {
        toast.error(authRateLimitText(message));
        return;
      }
      if (isNetworkError(message)) {
        toast.error("Network error. Please check your connection and try again.");
        return;
      }
      const said = isAccountLockedError(message) ? ACCOUNT_LOCKED_TEXT : serverSentence(message);
      if (said) {
        toast.error(said);
        return;
      }
      // Checked after every answer above, which carry their own words. A masked server error and an existing
      // account look alike in production, and naming the second would tell a stranger the address has one, so
      // both get the same sentence, with the way in for someone who does have an account.
      const refusal = signupRefusal(message);
      if (refusal) {
        authBreadcrumb("signup_refused", { kind: refusal });
        trackSignupRefused(refusal);
        setRefused(true);
        return;
      }

      // Genuinely unexpected — Sentry capture + user toast
      captureError(error, { operation: "signUp" });
      console.warn("[Signup] Unhandled error type:", message);
      toast.error("Couldn’t create your account. Try again, or contact support.");
    } finally {
      setIsLoading(false);
    }
  };

  const goIn = () => {
    toast.success("Account verified. Welcome to PERM Tracker.");
    localStorage.setItem("perm_last_login_at", String(Date.now()));
    recordMyLogin({ analyticsOff: analyticsOffHere() }).then(countNewAccount).catch((err) => console.warn("[recordMyLogin] failed:", err));
    trackSignupSucceeded("email_password", side !== null);
    pushWithProgress(router, afterSignIn("signup"));
  };

  /** The account is made, so its address and password send another code as signing in with them does. */
  const askAgain = async () => {
    setAsking(true);
    try {
      const formData = new FormData();
      formData.set("email", verificationEmail);
      formData.set("password", password);
      formData.set("flow", "signIn");
      formData.set("codeKey", sentCode.newKey());
      const result = await signIn("password", formData);
      // Verified meanwhile, on another device: that was the sign-in.
      if (result.signingIn) goIn();
      else anotherCodeSent();
    } catch (error) {
      if (handleStaleDeployment(error)) return;
      const message = error instanceof Error ? error.message : String(error);
      const said = serverSentence(message);
      if (isBlockedResponseError(message)) toast.error(blockedResponseMessage(message));
      else if (isAccountLockedError(message)) toast.error(ACCOUNT_LOCKED_TEXT);
      else if (said) toast.error(said);
      else if (isRateLimitError(message)) toast.error(authRateLimitText(message));
      else if (isNetworkError(message)) toast.error("Network error. Please check your connection and try again.");
      else {
        captureError(error, { operation: "signUpAnotherCode" });
        toast.error("We couldn’t send another code. Go back and sign up again.");
      }
    } finally {
      setAsking(false);
    }
  };

  const handleVerificationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const formData = new FormData(e.currentTarget);

      await signIn("password", formData);
      goIn();
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);

      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
      } else if (isAccountLockedError(message)) {
        toast.error(ACCOUNT_LOCKED_TEXT);
      } else if (isExpiredError(message)) {
        toast.error("That code has expired. Ask for another one.");
      } else if (isInvalidCodeError(message) || isMaskedServerError(message)) {
        // Convex masks Convex Auth's "Could not verify code" as a bare
        // "Server Error" in production, so a wrong or stale code lands here.
        toast.error("That code didn’t work. Check it, or ask for another one.");
      } else if (isRateLimitError(message)) {
        toast.error(authRateLimitText(message));
      } else if (isNetworkError(message)) {
        toast.error("Network error. Please check your connection and try again.");
      } else {
        captureError(error, { operation: "signUpVerification" });
        console.warn("[Verification] Unhandled error type:", message);
        toast.error("Verification failed. Please try again or contact support.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async (here = false) => {
    authBreadcrumb("signup_google_initiated");
    try {
      await google.start({ here });
    } catch (error) {
      if (handleStaleDeployment(error)) return;
      const message = error instanceof Error ? error.message : String(error);
      const lower = message.toLowerCase();
      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
      } else if (lower.includes("popup") || lower.includes("closed")) {
        toast.error("Sign up was cancelled. Please try again.");
      } else if (isNetworkError(message)) {
        toast.error("Network error. Please check your connection and try again.");
      } else {
        captureError(error, { operation: "googleSignUp" });
        console.warn("[Google Sign Up] Unhandled error type:", message);
        toast.error("Couldn’t sign up with Google. Try again, or contact support.");
      }
    }
  };

  if (step === "verification") {
    return (
      <Card >
        <CardHeader>
          <h1 className={APP_PAGE_TITLE}>
            Verify your email
          </h1>
        </CardHeader>
        <CardContent className="space-y-6">
          {sentCode.refused ? (
            <RefusedCode address={verificationEmail} onChangeAddress={changeAddress} />
          ) : (
            <p id="code-sent" className="text-base leading-relaxed text-muted-foreground">
              We&apos;ve sent a 12-character verification code to{" "}
              <span className="font-semibold text-foreground">{verificationEmail}</span>
            </p>
          )}

          <form method="post" onSubmit={handleVerificationSubmit} className="space-y-5">
            <input type="hidden" name="email" value={verificationEmail} />
            <input type="hidden" name="flow" value="email-verification" />

            <div className="space-y-2">
              <Label htmlFor="code" className="text-sm font-bold">
                Verification code
              </Label>
              <Input
                id="code"
                name="code"
                // `text`, never `number` - a numeric input strips leading
                // zeros. ONE field rather than a row of single-character
                // boxes, which is what keeps a paste working: WCAG 2.2 SC
                // 3.3.8 fails any authentication step that forces manual
                // transcription, and the popular six-box component does
                // exactly that unless it distributes a pasted value.
                type="text"
                autoComplete="one-time-code"
                placeholder="XXXXXXXXXXXX"
                maxLength={CODE_BOX_LENGTH}
                autoFocus
                aria-describedby={sentCode.refused ? undefined : "code-sent"}
                required
                disabled={isLoading}
                className="mono text-lg text-center"
              />
            </div>

            <Button
              type="submit"
              variant={sentCode.refused ? "outline" : "default"}
              className="w-full"
              loading={isLoading}
              loadingText="Verifying..."
            >
              Verify email
            </Button>
          </form>

          {!sentCode.refused && <AnotherCode onAsk={askAgain} asking={asking} />}
          {!sentCode.refused && (
            <div className="pt-4 text-center border-t-2 border-border">
              <button
                onClick={backToForm}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
              >
                <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
                Back to signup
              </button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card >
      <CardHeader>
        <h1 className={APP_PAGE_TITLE}>
          Make a free account
        </h1>{" "}
        <SignupLine />
      </CardHeader>
      <CardContent className="space-y-6">
        <StorageBlockedNotice />
        <SignupSidePicker value={side} onChange={setSide} />{" "}
        {/* Google first (Oct 26 2026): on a phone it had sat a screen and a half down, under the whole
            form, and the one sign-up from a Facebook post went to /login to find it. */}
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={() => handleGoogleSignIn()}
          loading={isGoogleLoading}
          loadingText="Connecting..."
          disabled={isLoading}
        >
          <svg className="mr-2 h-4 w-4" viewBox="0 0 24 24">
            <path
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              fill="#4285F4"
            />
            <path
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              fill="#34A853"
            />
            <path
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              fill="#FBBC05"
            />
            <path
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              fill="#EA4335"
            />
          </svg>
          Sign up with Google
        </Button>{" "}
        <GoogleWindowNote waiting={google.waiting} onHere={() => handleGoogleSignIn(true)} />{" "}

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t-2 border-border" />
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="bg-card px-3 font-bold">
              Or sign up with email
            </span>
          </div>
        </div>

        <form method="post" ref={credentialsFormRef} onSubmit={handleCredentialsSubmit} className="space-y-5" noValidate>
          <AuthField
            id="email"
            label="Email"
            type="email"
            autoComplete="email"
            inputMode="email"
            placeholder="you@example.com"
            value={email}
            onChange={setEmail}
            onBlur={() => handleBlur("email")}
            state={emailValidation.state}
            error={fieldMessage(emailValidation)}
            disabled={isLoading}
            required
          />

          <AuthField
            id="name"
            label="Name (optional)"
            type="text"
            autoComplete="name"
            placeholder="John Doe"
            value={name}
            onChange={setName}
            onBlur={() => handleBlur("name")}
            state={nameValidation.state}
            error={fieldMessage(nameValidation)}
            // The field stops at 80: say so as it nears it, not after.
            helperText={charLimitMessage(name.length, 80, false) || undefined}
            disabled={isLoading}
            maxLength={80}
          />

          <AuthField
            id="password"
            label="Password"
            component="password"
            autoComplete="new-password"
            value={password}
            onChange={setPassword}
            onBlur={() => handleBlur("password")}
            state={passwordValidation.state}
            error={fieldMessage(passwordValidation)}
            helperText="At least 8 characters"
            helperMet={password.length >= 8}
            disabled={isLoading}
            required
          />

          <div className="space-y-2">
            <AuthTurnstile
              key={turnstileRun}
              action="signup"
              appearance="interaction-only"
              onVerify={(token) => {
                setTurnstileToken(token);
                setTurnstileError(false);
                setCheckPending(false);
                authBreadcrumb("signup_turnstile_token_received");
              }}
              onError={() => {
                setTurnstileToken(null);
                setTurnstileError(true);
                trackTurnstileFail("signup", "service_error");
              }}
              onExpire={() => {
                setTurnstileToken(null);
                // Not a failure: the widget refreshes an idle token on its own
                // (refreshExpired: "auto"), and counting each refresh as one
                // would read as hundreds of failed checks a day from a few
                // open tabs.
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
            {checkPending && !turnstileError && (
              <p role="status" className="text-center text-sm text-muted-foreground">
                The security check is still running. Press Create account again in a moment.
              </p>
            )}
          </div>

          <Button
            type="submit"
            className="w-full"
            loading={isLoading}
            loadingText="Creating account..."
            disabled={isGoogleLoading}
          >
            Create account
          </Button>

          {refused && (
            <p role="alert" className="text-base leading-relaxed text-foreground">
              {SIGNUP_REFUSED_TEXT}{" "}
              <NavLink href={loginHref} className="link font-bold" spinnerSize={12}>
                sign in
              </NavLink>{" "}
              or{" "}
              <NavLink href={resetHref} className="link font-bold" spinnerSize={12}>
                reset your password
              </NavLink>
              .
            </p>
          )}
        </form>

        {/* One line of small print (the owner's call, Oct 26 2026). The terms acceptance and the
            not-a-law-firm line stay, they're the load-bearing part. A sentence about session recording went:
            recording has been off since Sep 6 2026 (disable_session_recording in instrumentation-client.ts). */}
        <p className="text-sm leading-relaxed text-muted-foreground">
          By signing up you agree to our{" "}
          <a href="/terms" target="_blank" rel="noopener noreferrer" className="link">
            Terms
          </a>{" "}
          and{" "}
          <a href="/privacy" target="_blank" rel="noopener noreferrer" className="link">
            Privacy Policy
          </a>
          . PERM Tracker isn&apos;t a law firm, and an account doesn&apos;t make you anyone&apos;s client.
          {" "}We&apos;ll send occasional product updates, and you can turn them off anytime in Settings.
        </p>

        <div className="pt-4 text-center border-t-2 border-border">
          <p className="text-base leading-relaxed text-muted-foreground">
            Already have an account?{" "}
            <NavLink
              href={loginHref}
              className="text-foreground font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
              spinnerSize={12}
            >
              Sign in
            </NavLink>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
