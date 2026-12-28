"use client";

import { useAction, useMutation, useQuery } from "convex/react";
import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";

import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/button";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { takeEmailedCode } from "@/lib/auth/emailedCode";
import { CODE_BOX_LENGTH } from "@/lib/auth/signup-validation";
import { plainError } from "@/lib/caseWriteErrors";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { handleOperationError } from "@/lib/errors";
import { captureError } from "@/lib/sentry";
import { toast } from "@/lib/toast";
import { api } from "@convex/_generated/api";
import { GoogleAgain } from "./GoogleAgain";
import { EMAIL_MAX } from "@convex/lib/emailShape";

interface EmailFieldProps {
  email: string;
  /** The account's photo is Google's. */
  googlePhoto: boolean;
}

/** The account's email, and changing it (convex/emailMove.ts) once that's open. Read-only when that can't be read. */
export default function EmailField(props: EmailFieldProps) {
  return (
    <ErrorBoundary fallback={<EmailBox {...props} />} onError={(error) => captureError(error, { operation: "EmailField" })}>
      <Email {...props} />
    </ErrorBoundary>
  );
}

function EmailBox({ email, googlePhoto, hint }: EmailFieldProps & { hint?: string }) {
  return (
    <FormField label="Email" name="email" hint={hint}>
      <Input id="email" type="email" value={email} disabled data-private />
      {googlePhoto && <p className="mt-2 text-sm text-muted-foreground">Signed in with Google</p>}
    </FormField>
  );
}

function Email({ email, googlePhoto }: EmailFieldProps) {
  const { isSigningOut } = useAuthContext();
  const mine = useQuery(api.emailMove.mine, isSigningOut ? "skip" : {});
  const [changing, setChanging] = useState(false);
  // The button in the code's email brought the code (src/lib/auth/emailedCode.ts). The account knows the new address.
  const [linked, setLinked] = useState<string | null>(null);
  useEffect(() => {
    const code = takeEmailedCode("email-code");
    if (!code) return;
    setLinked(code);
    setChanging(true);
  }, []);
  const done = () => {
    setLinked(null);
    setChanging(false);
  };
  return (
    <div className="space-y-3">
      <EmailBox email={email} googlePhoto={googlePhoto && !mine?.oldGoogle} hint={mine && !mine.open ? "Email can’t be changed" : undefined} />{" "}
      {mine?.oldGoogle && <OldGoogle hasPassword={mine.hasPassword} />}{" "}
      {mine?.open &&
        (changing ? (
          <ChangeEmail email={email} hasPassword={mine.hasPassword} linked={linked} onDone={done} />
        ) : (
          <Button type="button" variant="outline" onClick={() => setChanging(true)}>
            Change email
          </Button>
        ))}
    </div>
  );
}

/** The Google account from before the change still opens this one, until it's stopped here. */
function OldGoogle({ hasPassword }: { hasPassword: boolean }) {
  const stop = useMutation(api.emailMove.stopOldGoogle);
  const [busy, setBusy] = useState(false);
  const press = async () => {
    setBusy(true);
    try {
      if (await stop({})) toast.success("That Google account can’t sign in here any more");
    } catch (error) {
      handleOperationError(error, { userMessage: "Couldn’t stop it. Try again." });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 text-sm">
      <p>Google sign-in with your old address still works.</p>{" "}
      {hasPassword ? (
        <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal" onClick={press} loading={busy} loadingText="Stopping...">
          Stop signing in with that Google account
        </Button>
      ) : (
        <p>
          To stop it,{" "}
          <Link href="/reset-password" className="link font-semibold">
            set a password
          </Link>{" "}
          first.
        </p>
      )}
    </div>
  );
}

/** Two steps: the new address with proof of who's asking, then the code sent to it (`linked` when its email opened this). */
function ChangeEmail({ email, hasPassword, linked, onDone }: { email: string; hasPassword: boolean; linked: string | null; onDone: () => void }) {
  const ask = useAction(api.emailMove.request);
  const confirm = useMutation(api.emailMove.confirm);
  const [to, setTo] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState(linked ?? "");
  const [step, setStep] = useState<"ask" | "code">(linked ? "code" : "ask");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ on: "email" | "password" | "code" | "signin"; message: string } | null>(null);
  const on = (field: string) => (problem?.on === field ? problem.message : undefined);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem(null);
    try {
      await work();
    } catch (error) {
      handleOperationError(error, { userMessage: plainError(error, "Couldn’t change your email. Try again.") });
    } finally {
      setBusy(false);
    }
  };
  const sendCode = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const answer = await ask({ email: to, ...(hasPassword ? { password } : {}) });
      if (answer.ok) {
        setPassword("");
        setStep("code");
      } else setProblem({ on: answer.why === "no" ? "email" : answer.why, message: answer.message });
    });
  };
  const change = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const answer = await confirm({ code });
      if (answer.ok) {
        toast.success("Your email is changed. Your other devices were signed out.");
        onDone();
      } else if (answer.again) setProblem({ on: "code", message: answer.message });
      else {
        setCode("");
        setStep("ask");
        setProblem({ on: "email", message: answer.message });
      }
    });
  };

  const cancel = (
    <Button type="button" variant="outline" onClick={onDone} disabled={busy}>
      Cancel
    </Button>
  );
  if (step === "code") {
    return (
      <form method="post" onSubmit={change} className="space-y-4 border-2 border-border p-4">
        {to ? (
          <p className="text-sm" role="status">
            We sent a code to{" "}
            <span className="font-semibold break-words" data-private>
              {to}
            </span>
            . It works for 10 minutes.
          </p>
        ) : (
          <p className="text-sm" role="status">
            Your code is filled in. Press the button to move your account to the new address.
          </p>
        )}{" "}
        <FormField label="Code" name="emailCode" required error={on("code")}>
          <Input
            id="emailCode"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoComplete="one-time-code"
            maxLength={CODE_BOX_LENGTH}
            className="mono"
            autoFocus
            required
          />
        </FormField>{" "}
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy} loadingText="Changing...">
            Change my email
          </Button>{" "}
          {cancel}
        </div>
      </form>
    );
  }
  return (
    <form method="post" onSubmit={sendCode} className="space-y-4 border-2 border-border p-4">
      <p className="text-sm">Your cases, alerts and settings move with you. For 7 days, a link sent to your old address can undo the change.</p>{" "}
      <FormField label="New email" name="newEmail" required error={on("email")}>
        <Input id="newEmail" type="email" value={to} onChange={(e) => setTo(e.target.value)} autoComplete="email" maxLength={EMAIL_MAX} autoFocus required data-private />
      </FormField>{" "}
      {hasPassword && (
        <FormField label="Your password" name="currentPassword" required error={on("password")}>
          <PasswordInput id="currentPassword" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
        </FormField>
      )}{" "}
      {problem?.on === "signin" ? (
        <GoogleAgain message={problem.message} email={email} back="/settings">
          {cancel}
        </GoogleAgain>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button type="submit" loading={busy} loadingText="Sending...">
            Send me a code
          </Button>{" "}
          {cancel}
        </div>
      )}
    </form>
  );
}
