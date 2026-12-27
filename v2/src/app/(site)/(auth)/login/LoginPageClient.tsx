"use client";

import { useAuthActions, useAuthToken } from "@convex-dev/auth/react";
import { ArrowLeftIcon } from "@phosphor-icons/react";
import { useMutation } from "convex/react";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { api } from "@convex/_generated/api";
import { CODE_PASSWORD_WRONG } from "@convex/lib/codeLink";
import { ACCOUNT_LOCKED_TEXT } from "@convex/lib/suspension";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { NavLink } from "@/components/ui/nav-link";
import { analyticsOffHere } from "@/lib/analytics";
import { countNewAccount } from "@/lib/ga4Counts";
import { readSignupSide } from "@/lib/onboarding/signupSide";
import { toast } from "@/lib/toast";
import { captureError, captureMessage } from "@/lib/sentry";
import { handleStaleDeployment } from "@/components/error/auth-error";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { AuthField } from "@/components/auth/AuthField";
import { CODE_BOX_LENGTH, validateEmailValue, fieldMessage } from "@/lib/auth/signup-validation";
import {
  isAccountLockedError,
  isNetworkError,
  isRateLimitError,
  isInvalidCodeError,
  isExpiredError,
  isBlockedResponseError,
  isMaskedServerError,
  blockedResponseMessage,
  serverSentence,
} from "@/lib/auth/auth-errors";
import {
  trackLoginSucceeded,
  trackSignupSucceeded,
  trackLoginFailed,
  trackAbuseEvent,
  authBreadcrumb,
} from "@/lib/auth/auth-telemetry";
import { authRateLimitText, REFUSED_BEFORE_WAIT, REPEATED_REFUSALS_TEXT } from "@/lib/auth/rateLimitText";
import { useFormDomSync } from "@/hooks/useFormDomSync";
import { StorageBlockedNotice } from "@/components/auth/StorageBlockedNotice";
import { RefusedCode, useRefusedCode } from "@/components/auth/RefusedCode";
import { SignedOutNote } from "@/components/auth/SignedOutNote";
import { openIdleClock } from "@/lib/auth/idleClock";
import { sessionOf, signedOutReason } from "@/lib/auth/signedOut";
import { maySendOn, sendOn } from "@/lib/auth/sendOn";
import { afterSignIn, authPageHref } from "@/lib/auth/returnTo";
import { askWaitingTab, type WaitingTab } from "@/lib/auth/codeTabs";
import { takeEmailedCode } from "@/lib/auth/emailedCode";
import { takeHandedEmail } from "@/lib/auth/handedEmail";
import { loginHrefWithReturn } from "@/lib/auth/signInFrom";
import { markSignedIn } from "@/lib/search/ownNumbers";
import { useAuthPageHref } from "@/hooks/useAuthPageHref";
import { AuthAudienceLine } from "@/components/auth/AuthAudienceLine";
import { pushWithProgress } from "@/lib/navigationProgress";
import { GOOGLE_UNFINISHED_TEXT, googleDidNotFinish, onReturnFromGoogle } from "@/lib/auth/googleAttempt";
import { APP_PAGE_TITLE } from "@/lib/pageTitle";
import { useGoogleSignIn } from "@/hooks/useGoogleSignIn";
import { GoogleWindowNote } from "@/components/auth/GoogleWindowNote";
import { AnotherCode, anotherCodeSent } from "@/components/auth/AnotherCode";
import { useCodeStepHistory } from "@/hooks/useCodeStepHistory";
import { useWaitingForCode } from "@/hooks/useWaitingForCode";
import { askToKeep, dropOldAsk, KEEP_SIGNED_IN_OPEN } from "@/lib/auth/keepSignedIn";
import { Checkbox } from "@/components/ui/checkbox";

type LoginStep = "login" | "verification";

/** How long a tab that asked for the code has to say so before the page asks for the address and the password. */
const ASKER_ANSWERS_MS = 400;

export function LoginPageClient() {
  const { signIn } = useAuthActions();
  const recordMyLogin = useMutation(api.users.recordMyLogin);
  const clearRateLimitMut = useMutation(api.authRateLimit.clearAuthRateLimit);
  const router = useRouter();
  const searchParams = useSearchParams();
  const { completeSignOut } = useAuthContext();
  const [step, setStep] = useState<LoginStep>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailTouched, setEmailTouched] = useState(false);
  const sentCode = useRefusedCode(step === "verification");
  const codeWentTo = useRef("");
  // Opened by the button in a code's email (src/lib/auth/emailedCode.ts): the code is here. A tab of this browser that
  // asked for it knows the address. Without one, the person gives the address and the password it signed up with: the
  // code alone would prove a password someone else chose for their address (convex/auth.ts).
  const [linkCode, setLinkCode] = useState<string | null>(null);
  const [asker, setAsker] = useState<WaitingTab | "asking" | null>("asking");
  useEffect(() => {
    const code = takeEmailedCode("code");
    if (!code) return;
    setLinkCode(code);
    setStep("verification");
  }, []);
  useEffect(() => {
    if (linkCode === null) return;
    const stop = askWaitingTab("code", (tab) => {
      setAsker(tab);
      setEmail(tab.email);
    });
    const nobody = setTimeout(() => {
      stop();
      setAsker((now) => (now === "asking" ? null : now));
    }, ASKER_ANSWERS_MS);
    return () => {
      clearTimeout(nobody);
      stop();
    };
  }, [linkCode]);
  useWaitingForCode(step === "verification" && linkCode === null, "code", () => ({ email, page: "login", onward: afterSignIn("login") }));
  const backToForm = useCodeStepHistory(
    step === "verification",
    () => setStep("login"),
    () => {
      if (linkCode === null) setEmail(codeWentTo.current);
      setStep("verification");
    },
  );
  const changeAddress = () => {
    setPassword("");
    sentCode.toEmailBox();
    backToForm();
  };
  // An autofilled email or password must enable the button: see useFormDomSync.
  const credentialsFormRef = useFormDomSync({ email: setEmail, password: setPassword });
  // Never ticked from last time: the next person here may be someone else.
  const [keep, setKeep] = useState(false);
  useEffect(() => dropOldAsk(), []);
  const [isLoading, setIsLoading] = useState(false);
  const [asking, setAsking] = useState(false);
  const google = useGoogleSignIn("login");
  const { connecting: isGoogleLoading, setConnecting: setIsGoogleLoading } = google;
  const [signedOutWhy] = useState(() => signedOutReason(searchParams.toString()));
  // Google opened nothing because the account is locked (src/lib/auth/lockedGoogle.ts).
  const lockedOut = searchParams.get("locked") === "1";
  const resetHref = useAuthPageHref("/reset-password");
  const signupHref = useAuthPageHref("/signup");

  const emailValidation = validateEmailValue(email, emailTouched);
  const emailInvalid = emailValidation.state === "invalid";
  const canSubmit = emailValidation.state === "valid" && password.length > 0 && !isLoading && !isGoogleLoading;

  // The button keeps its label and stays pressable, as on sign-up: what's missing is said under its field once a press
  // shows it. "Enter your email" on a dead button read as an instruction.
  const [passwordMissing, setPasswordMissing] = useState(false);

  // Reset signing-out state when arriving at login (after sign-out completes)
  // A Google attempt from this tab that came back without signing in says so once (src/lib/auth/googleAttempt.ts).
  useEffect(() => {
    const say = () => {
      if (googleDidNotFinish() && !lockedOut) toast.error(GOOGLE_UNFINISHED_TEXT);
    };
    say();
    return onReturnFromGoogle(() => {
      setIsGoogleLoading(false);
      say();
    });
  }, [lockedOut, setIsGoogleLoading]);

  // The page "Sign in" was pressed on goes on the address, where every way of signing in reads it (returnTo.ts), and
  // the address an alert form just used fills the empty box. Both read once, after the first render, so the server's
  // HTML and the first paint agree.
  useEffect(() => {
    const back = loginHrefWithReturn(window.location.search);
    if (back) window.history.replaceState({}, "", back);
    const handed = takeHandedEmail();
    if (handed) setEmail((now) => now || handed);
  }, []);

  useEffect(() => {
    completeSignOut();
  }, [completeSignOut]);

  // The reason is read once: it leaves the address, and the page to come back to (and its #section) stays.
  useEffect(() => {
    if (signedOutWhy) window.history.replaceState({}, "", authPageHref("/login", window.location.search, window.location.hash));
  }, [signedOutWhy]);

  // Signed in again from another tab: this one goes back to its page too, unless a sign-in is under way here.
  // Once for each session: one the server has ended would come straight back here (src/lib/auth/sendOn.ts).
  const token = useAuthToken();
  const signedInElsewhere = token !== null && step === "login" && password === "" && !isLoading && !isGoogleLoading && !google.waiting;
  useEffect(() => {
    if (signedInElsewhere && maySendOn(sessionOf(token))) sendOn(afterSignIn("login"));
  }, [signedInElsewhere, token]);

  // Signed in here: the 30 minutes start with this session, also when the page to come back to is a public one.
  const signingIn = useRef(false);
  useEffect(() => {
    if (token && signingIn.current) openIdleClock(sessionOf(token), Date.now(), false);
  }, [token]);

  const refusalReported = useRef(false);
  // Refusals in a row for one address on this visit (REFUSED_BEFORE_WAIT).
  const refusals = useRef({ email: "", count: 0 });

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    authBreadcrumb("login_submit_attempt");

    if (!canSubmit) {
      const emailMissing = emailValidation.state !== "valid";
      setEmailTouched(true);
      setPasswordMissing(password.length === 0);
      document.querySelector<HTMLInputElement>(emailMissing ? 'input[type="email"]' : "#password")?.focus();
      return;
    }

    await sendPassword(setIsLoading);
  };

  /** Signs in, or for an address nobody verified yet sends its code: the first from the form, another from its step. */
  const sendPassword = async (setBusy: (busy: boolean) => void) => {
    setBusy(true);
    const startedAt = Date.now();

    try {
      // No Cloudflare check here (owner, Oct 23 2026): sign-in never waited for one, so a box that could be
      // skipped only confused people. The password and the per-address and per-email limits on /api/auth
      // (src/lib/auth/authGate.ts) guard sign-in; sign-up and password reset still require the check.
      askToKeep(keep);
      const formData = new FormData();
      formData.set("email", email);
      formData.set("password", password);
      formData.set("flow", "signIn");
      formData.set("codeKey", sentCode.newKey());

      signingIn.current = true;
      const result = await signIn("password", formData);
      authBreadcrumb("login_signin_completed");

      if (result.signingIn) {
        clearRateLimitMut({ email, action: "login" }).catch((err) =>
          console.warn("[clearRateLimit] failed:", err),
        );
        localStorage.setItem("perm_last_login_at", String(Date.now()));
        recordMyLogin({ analyticsOff: analyticsOffHere() }).then(countNewAccount).catch((err) => console.warn("[recordMyLogin] failed:", err));
        // The page to come back to may be a public one, which can't see the session.
        markSignedIn();
        trackLoginSucceeded("email_password");
        pushWithProgress(router, afterSignIn("login"));
      } else {
        // Email not verified — provider re-sent a verification code
        if (step === "verification") return anotherCodeSent();
        codeWentTo.current = email;
        setLinkCode(null);
        setStep("verification");
        trackLoginFailed("unverified_email");
        toast.info("Your email isn’t verified yet. We’ve sent a new verification code.");
      }
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);

      // A challenge or rate-limit page answered instead of the auth proxy.
      // Not a code fault, so no Sentry event; PostHog counts it.
      if (isBlockedResponseError(message)) {
        trackLoginFailed("blocked_response");
        toast.error(blockedResponseMessage(message));
        return;
      }

      if (isAccountLockedError(message)) {
        trackLoginFailed("account_locked");
        toast.error(ACCOUNT_LOCKED_TEXT);
        return;
      }

      // The password was right and its code email didn't leave.
      const said = serverSentence(message);
      if (said) {
        toast.error(said);
        return;
      }

      // Production answers a wrong password and a broken sign-in with the same bare "Server Error", so nothing here can
      // tell them apart. Every refusal goes to one shared Sentry warning, once a page visit and naming nobody: its
      // count jumping is the sign that sign-in broke. How long the answer took goes along, since a sign-in cut off by
      // a time limit answers at the limit.
      if (isRateLimitError(message) || isNetworkError(message)) {
        captureError(error, { operation: "signIn" });
      } else if (!refusalReported.current) {
        refusalReported.current = true;
        captureMessage("A password sign-in was refused", "warning", {
          operation: "signIn",
          extra: { answeredInMs: Date.now() - startedAt },
        });
      }

      if (isRateLimitError(message)) {
        trackLoginFailed("rate_limited");
        trackAbuseEvent("rate_limit_429", { surface: "login", source: "signIn" });
        toast.error(authRateLimitText(message));
      } else if (isNetworkError(message)) {
        trackLoginFailed("network");
        toast.error("Network error. Please check your connection and try again.");
      } else {
        trackLoginFailed("invalid_credentials");
        const address = email.trim().toLowerCase();
        refusals.current = { email: address, count: refusals.current.email === address ? refusals.current.count + 1 : 1 };
        toast.error(
          refusals.current.count >= REFUSED_BEFORE_WAIT
            ? REPEATED_REFUSALS_TEXT
            : "Invalid email or password. If you signed up with Google, use the Google sign-in button.",
        );
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerificationSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      askToKeep(keep);
      const formData = new FormData(e.currentTarget);

      signingIn.current = true;
      await signIn("password", formData);

      toast.success("Email verified. Signing you in.");
      localStorage.setItem("perm_last_login_at", String(Date.now()));
      recordMyLogin({ analyticsOff: analyticsOffHere() }).then(countNewAccount).catch((err) => console.warn("[recordMyLogin] failed:", err));
      // The page to come back to may be a public one, which can't see the session.
      markSignedIn();
      // The tab that asked for this code says which page it was, and where it would have gone.
      const tab = linkCode !== null && asker !== "asking" ? asker : null;
      if (tab?.page === "signup") trackSignupSucceeded("email_password", readSignupSide() !== null);
      else trackLoginSucceeded("email_password");
      pushWithProgress(router, tab?.onward ?? afterSignIn("login"));
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);

      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
      } else if (isAccountLockedError(message)) {
        toast.error(ACCOUNT_LOCKED_TEXT);
      } else if (message.includes(CODE_PASSWORD_WRONG)) {
        toast.error(CODE_PASSWORD_WRONG);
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
        captureError(error, { operation: "signInVerification" });
        console.warn("[Login Verification] Unhandled error type:", message);
        toast.error("Verification failed. Please try again or contact support.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async (here = false) => {
    authBreadcrumb("login_google_initiated");
    askToKeep(keep);
    try {
      await google.start({ here });
    } catch (error) {
      if (handleStaleDeployment(error)) return;

      const message = error instanceof Error ? error.message : String(error);
      if (isBlockedResponseError(message)) {
        toast.error(blockedResponseMessage(message));
        return;
      }
      captureError(error, { operation: "googleSignIn" });

      if (/popup|closed/i.test(message)) {
        toast.error("Sign in was cancelled. Please try again.");
      } else if (isNetworkError(message)) {
        toast.error("Network error. Please check your connection and try again.");
      } else {
        console.warn("[Google Sign In] Unhandled error type:", message);
        toast.error("Couldn’t sign in with Google. Try again, or contact support.");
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
          {linkCode !== null ? (
            <p id="code-sent" className="text-base leading-relaxed text-muted-foreground">
              Your code is filled in.{" "}
              {asker === null ? (
                "Enter the email and password you signed up with."
              ) : asker !== "asking" ? (
                <>
                  Press Verify email to sign in as <span className="font-semibold text-foreground">{email}</span>.
                </>
              ) : null}
            </p>
          ) : sentCode.refused ? (
            <RefusedCode address={email} onChangeAddress={changeAddress} />
          ) : (
            <p id="code-sent" className="text-base leading-relaxed text-muted-foreground">
              Your email hasn&apos;t been verified yet. We&apos;ve sent a 12-character
              verification code to{" "}
              <span className="font-semibold text-foreground">{email}</span>
            </p>
          )}

          <form method="post" onSubmit={handleVerificationSubmit} className="space-y-5">
            {linkCode !== null && asker === null ? (
              <>
                <AuthField
                  id="linkEmail"
                  name="email"
                  label="Email"
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={setEmail}
                  onBlur={() => setEmailTouched(true)}
                  state={emailValidation.state}
                  error={fieldMessage(emailValidation)}
                  disabled={isLoading}
                  autoFocus
                  required
                />
                <div className="space-y-2">
                  <Label htmlFor="linkPassword" className="text-sm font-bold">
                    Password
                  </Label>
                  <PasswordInput id="linkPassword" name="password" autoComplete="current-password" required disabled={isLoading} />
                  <NavLink
                    href={resetHref}
                    className="flex min-h-11 w-fit items-center text-sm font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
                    spinnerSize={12}
                  >
                    Forgot password?
                  </NavLink>
                </div>
              </>
            ) : (
              <input type="hidden" name="email" value={email} />
            )}
            <input type="hidden" name="flow" value="email-verification" />

            <div className="space-y-2">
              <Label htmlFor="code" className="text-sm font-bold">
                Verification code
              </Label>
              <Input
                id="code"
                name="code"
                type="text"
                autoComplete="one-time-code"
                placeholder="XXXXXXXXXXXX"
                maxLength={CODE_BOX_LENGTH}
                defaultValue={linkCode ?? undefined}
                autoFocus={linkCode === null}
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
              disabled={linkCode !== null && asker === "asking"}
              loadingText="Verifying..."
            >
              Verify email
            </Button>
          </form>

          {/* Another code takes the password, which a tab the email opened doesn't have: it's asked for on the form. */}
          {!sentCode.refused && <AnotherCode onAsk={linkCode === null ? () => sendPassword(setAsking) : backToForm} asking={asking} />}
          {!sentCode.refused && (
            <div className="pt-4 text-center border-t-2 border-border">
              <button
                onClick={backToForm}
                className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
              >
                <ArrowLeftIcon aria-hidden="true" weight="bold" className="size-4" />
                Back to sign in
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
          Sign in
        </h1>{" "}
        <AuthAudienceLine />
      </CardHeader>
      <CardContent className="space-y-6">
        <StorageBlockedNotice />
        {lockedOut && (
          <p role="alert" className="border-2 border-data-warn/50 bg-data-warn/15 px-3 py-2.5 text-base text-data-warn-ink">
            {ACCOUNT_LOCKED_TEXT}
          </p>
        )}
        {signedOutWhy && !lockedOut && <SignedOutNote reason={signedOutWhy} />}
        <form method="post" ref={credentialsFormRef} onSubmit={handleSubmit} className="space-y-5" noValidate>
          <AuthField
            id="email"
            label="Email"
            type="email"
            // `username`, not `email`. MDN pairs `username` with
            // `current-password` as the couple a password manager recognises on
            // a SIGN-IN form; `email` is for a form collecting an address.
            // Sign-up correctly uses `email` + `new-password`, the other pair.
            autoComplete="username"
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
            <Label htmlFor="password" className="text-sm font-bold">
              Password
            </Label>
            <PasswordInput
              id="password"
              name="password"
              autoComplete="current-password"
              required
              disabled={isLoading}
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                setPasswordMissing(false);
              }}
              aria-invalid={passwordMissing || (emailInvalid && password.length === 0)}
              aria-describedby={passwordMissing ? "password-missing" : undefined}
            />
            {passwordMissing ? (
              <p id="password-missing" role="alert" className="text-sm font-semibold text-data-bad-ink">
                Enter your password.
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-start justify-between gap-x-4">
            {KEEP_SIGNED_IN_OPEN && (
              <div className="min-w-0 flex-1 basis-64">
                <Label htmlFor="keep" className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-medium">
                  <Checkbox id="keep" checked={keep} onCheckedChange={(on) => setKeep(on === true)} disabled={isLoading} aria-describedby={keep ? "keep-about" : undefined} />
                  Keep me signed in on this device
                </Label>{" "}
                {keep && (
                  <p id="keep-about" role="status" className="text-sm text-muted-foreground">
                    For up to 30 days, or until you sign out. Leave it off on a computer other people use.
                  </p>
                )}
              </div>
            )}{" "}
            <NavLink
              href={resetHref}
              className="ml-auto inline-flex min-h-11 items-center text-sm font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
              spinnerSize={12}
            >
              Forgot password?
            </NavLink>
          </div>

          <Button
            type="submit"
            className="w-full"
            loading={isLoading}
            loadingText="Signing in..."
            disabled={isLoading || isGoogleLoading}
          >
            Sign in
          </Button>
        </form>

        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t-2 border-border" />
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="bg-card px-3 font-bold">
              Or continue with
            </span>
          </div>
        </div>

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
          Sign in with Google
        </Button>{" "}
        <GoogleWindowNote waiting={google.waiting} onHere={() => handleGoogleSignIn(true)} />{" "}

        {/* Passive consent — terms acceptance via sign-in wrap */}
        <p className="text-center text-sm leading-relaxed text-muted-foreground">
          By signing in, you agree to our{" "}
          <a
            href="/terms"
            target="_blank"
            rel="noopener noreferrer"
            className="link"
          >
            Terms of Service
          </a>{" "}
          and{" "}
          <a
            href="/privacy"
            target="_blank"
            rel="noopener noreferrer"
            className="link"
          >
            Privacy Policy
          </a>
          .
        </p>

        <div className="pt-4 text-center border-t-2 border-border">
          <p className="text-base leading-relaxed text-muted-foreground">
            Don&apos;t have an account?{" "}
            <NavLink
              href={signupHref}
              className="text-foreground font-bold hover:text-primary-text hover:underline hover:underline-offset-4 transition-colors"
              spinnerSize={12}
            >
              Sign up
            </NavLink>
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
