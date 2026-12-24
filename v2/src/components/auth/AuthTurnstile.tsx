"use client";

/**
 * Cloudflare Turnstile widget, reusable across auth surfaces.
 *
 * Deployed April 2026 after the signup-spam attack that used our verified
 * sender reputation to relay phishing. Runs alongside server-side name
 * validation (see convex/lib/nameValidation.ts) and the server-side token
 * verification in convex/turnstile.ts.
 *
 * Four callsites:
 *   - signup         → appearance="interaction-only" since Oct 26 2026 (the owner's call, for
 *                      less friction); the check is still required, it just shows
 *                      itself only when Cloudflare wants a click
 *   - reset-password → appearance="always" (same abuse profile as signup)
 *   - login          → appearance="interaction-only" (invisible for most
 *                      real users; shows only when Cloudflare's risk
 *                      analysis flags the attempt)
 *   - data clearance → appearance="interaction-only", action "data-clearance"
 *                      (components/security/ClearanceWidget.tsx): run before the
 *                      data routes Cloudflare's browser check guards, with
 *                      pre-clearance on, so a pass sets Cloudflare's cookie
 *
 * Design:
 *   - Auto theme follows document.documentElement.classList ("dark")
 *   - Flexible size, and compact where the space is narrower than the 300px a flexible widget needs
 *   - Graceful failure: exposes `onError` → parent can render retry state
 *
 * ONE TOKEN, ONE SEND: Cloudflare refuses a token it has already checked. A form gives the widget a new `key` as it
 * sends, so the widget runs again and the next try carries a token of its own.
 *
 * Uses Cloudflare test keys in dev if live key isn’t configured, so local
 * development works without a real Cloudflare account.
 */

import { Turnstile } from "@marsidev/react-turnstile";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

// .trim() guards against stray whitespace (e.g., a trailing newline pasted
// into an env file) that Cloudflare rejects with "Invalid input for parameter
// sitekey" and renders the widget in an infinite mount/error loop.
const LIVE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim();
// Cloudflare's "always passes" test site-key — use in local dev when live key is missing.
const TEST_SITE_KEY = "1x00000000000000000000AA";

export type TurnstileAppearance = "always" | "interaction-only";

interface AuthTurnstileProps {
  onVerify: (token: string) => void;
  onError?: () => void;
  onExpire?: () => void;
  /** "signup" | "login" | "password-reset" — surface tag for analytics. */
  action?: string;
  /** Widget visibility. Default "always" (visible). */
  appearance?: TurnstileAppearance;
  /** Cloudflare's widget size. Default "flexible" (300px or wider); "compact" fits a 320px phone. */
  size?: "flexible" | "compact";
  /** The group's accessible name. Default "Anti-spam verification". */
  label?: string;
  /** Cloudflare is about to ask for a click (interaction-only widgets show themselves now). */
  onBeforeInteractive?: () => void;
  /** The browser can't run Turnstile. */
  onUnsupported?: () => void;
  /** Cloudflare's script didn't load (blocked, or an outage). */
  onScriptError?: () => void;
}

export function AuthTurnstile({
  onVerify,
  onError,
  onExpire,
  action = "signup",
  appearance = "always",
  label = "Anti-spam verification",
  size = "flexible",
  onBeforeInteractive,
  onUnsupported,
  onScriptError,
}: AuthTurnstileProps) {
  const siteKey = LIVE_SITE_KEY || TEST_SITE_KEY;

  // Track theme from the document.documentElement class (matches how the app
  // toggles dark mode via existing CSS vars).
  // Read the real theme at first render (the widget's options are not in the
  // server markup, so this cannot mismatch hydration). Starting at "light" and
  // correcting in the effect rebuilt a dark-mode widget a second time.
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    typeof document !== "undefined" &&
    document.documentElement.classList.contains("dark")
      ? "dark"
      : "light",
  );
  useEffect(() => {
    const root = document.documentElement;
    const update = () =>
      setTheme(root.classList.contains("dark") ? "dark" : "light");
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  // Cloudflare's flexible widget is never narrower than 300px, so a card on a small phone takes the compact one
  // (150 by 140). Measured once, before the first paint and before the widget exists, so it's built one time.
  const box = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState<boolean | null>(null);
  useLayoutEffect(() => {
    const width = box.current?.clientWidth ?? 0;
    setNarrow(width > 0 && width < 300);
  }, []);
  const shown = narrow ? "compact" : size;

  // One object for the widget's life: the library re-runs its script loader when this changes.
  const scriptOptions = useMemo(() => (onScriptError ? { onError: onScriptError } : undefined), [onScriptError]);

  if (!LIVE_SITE_KEY && process.env.NODE_ENV === "production") {
    // Prod MUST have a real key — log loud error but don’t block the user
    console.error(
      "[Turnstile] NEXT_PUBLIC_TURNSTILE_SITE_KEY missing in production",
    );
  }

  return (
    <div
      ref={box}
      // A visible widget is 65px tall (Cloudflare's "flexible" size), 140px compact. Reserve
      // it, or the form grows by that much when Cloudflare's script lands and
      // the submit button jumps down under the reader's pointer.
      className={
        appearance === "always"
          ? `flex justify-center ${shown === "compact" ? "min-h-[140px]" : "min-h-[65px]"}`
          : "flex justify-center"
      }
      data-testid="turnstile-widget"
      // A name needs a role to carry it: a plain div can't take aria-label.
      role="group"
      aria-label={label}
    >
      {narrow === null ? null : (
        <Turnstile
          siteKey={siteKey}
          options={{
            theme,
            size: shown,
            appearance,
            retry: "auto",
            refreshExpired: "auto",
            action,
          }}
          onSuccess={(token) => {
            onVerify(token);
          }}
          onError={() => {
            console.warn("[Turnstile] verification error");
            onError?.();
          }}
          onExpire={() => {
            console.warn("[Turnstile] token expired");
            onExpire?.();
          }}
          onBeforeInteractive={onBeforeInteractive}
          onUnsupported={onUnsupported}
          scriptOptions={scriptOptions}
        />
      )}
    </div>
  );
}
