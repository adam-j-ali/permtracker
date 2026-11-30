"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";

import { DATA_CLEARANCE_ACTION } from "@convex/lib/turnstileVerify";
import { AuthTurnstile } from "@/components/auth/AuthTurnstile";
import { buttonVariants } from "@/components/ui/button";
import { convexSiteUrl } from "@/lib/convexSite";
import type { ClearanceRun } from "@/lib/net/clearance";
import { cn } from "@/lib/utils";

/**
 * One run of Turnstile for the data routes' clearance, loaded only when a run starts (DataClearance imports it then),
 * so a page that never runs the check never downloads Cloudflare's widget.
 *
 * "background": out of sight and out of reach (`inert`, no height). It never asks the person anything: the moment
 * Cloudflare wants a click it ends as "needs-person", and src/lib/net/clearance.ts lets the request go as it is.
 *
 * "person": Cloudflare refused a request with its challenge, so the widget sits in a small panel that says what it's
 * for. The panel stays out of sight for its first moment, because most runs pass without a click; it shows when
 * Cloudflare asks for one, or after SHOW_AFTER_MS, and takes focus so a keyboard can reach the widget. It's a panel,
 * not a modal: the page's own content stays readable and usable behind it. Escape or Close ends the run.
 *
 * Either way a pass posts the token to Siteverify (convex/http.ts, /turnstile/clearance), as Cloudflare requires of
 * every token. The cookie the pass set is what lets the browser through, so nothing waits on that answer.
 */

/** How long a person run stays out of sight before the panel shows, when Cloudflare hasn't asked for a click. */
const SHOW_AFTER_MS = 800;
/** A run out of sight that hasn't ended by now couldn't run (the script hung). */
const BACKGROUND_GIVE_UP_MS = 20_000;

export interface ClearanceWidgetProps {
  mode: "background" | "person";
  onDone: (result: ClearanceRun) => void;
}

function verify(token: string): void {
  const url = convexSiteUrl("/turnstile/clearance");
  if (!url) return;
  fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }), keepalive: true })
    .then((res) => {
      if (!res.ok) console.warn(`[Turnstile] the clearance token's Siteverify answered ${res.status}`);
    })
    .catch(() => console.warn("[Turnstile] the clearance token's Siteverify couldn't be reached"));
}

export function ClearanceWidget({ mode, onDone }: ClearanceWidgetProps) {
  const ended = useRef(false);
  const end = useCallback(
    (result: ClearanceRun) => {
      if (ended.current) return;
      ended.current = true;
      onDone(result);
    },
    [onDone],
  );
  const passed = useCallback(
    (token: string) => {
      verify(token);
      end("cleared");
    },
    [end],
  );
  const couldntRun = useCallback(() => end("unavailable"), [end]);
  // A 320px phone can't fit the flexible widget's 300px beside the panel's padding.
  const [size] = useState<"flexible" | "compact">(() =>
    typeof window !== "undefined" && window.innerWidth < 360 ? "compact" : "flexible",
  );

  useEffect(() => {
    if (mode !== "background") return;
    const id = window.setTimeout(couldntRun, BACKGROUND_GIVE_UP_MS);
    return () => window.clearTimeout(id);
  }, [mode, couldntRun]);

  if (mode === "background") {
    return (
      <div inert className="pointer-events-none fixed bottom-0 left-0 h-0 w-[300px] overflow-hidden" data-clearance-run="background">
        <AuthTurnstile
          action={DATA_CLEARANCE_ACTION}
          appearance="interaction-only"
          label="Check that you're a person"
          size={size}
          onVerify={passed}
          onBeforeInteractive={() => end("needs-person")}
          onError={couldntRun}
          onUnsupported={couldntRun}
          onScriptError={couldntRun}
        />
      </div>
    );
  }
  return <ClearancePanel size={size} onPassed={passed} onCouldntRun={couldntRun} onClose={() => end("dismissed")} />;
}

function ClearancePanel({
  size,
  onPassed,
  onCouldntRun,
  onClose,
}: {
  size: "flexible" | "compact";
  onPassed: (token: string) => void;
  onCouldntRun: () => void;
  onClose: () => void;
}) {
  const headingId = useId();
  const textId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), SHOW_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);

  // Once it shows, the panel takes focus (the reader is waiting on it), and gives it back when it goes.
  useEffect(() => {
    if (!shown) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    heading.current?.focus();
    return () => {
      // The panel is gone by now, so focus that was in it has dropped to the page's body.
      const dropped = !document.activeElement || document.activeElement === document.body;
      if (before?.isConnected && dropped) before.focus();
    };
  }, [shown]);

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-labelledby={headingId}
      aria-describedby={textId}
      data-clearance-panel=""
      onKeyDown={(e) => {
        // Kept here: a search palette open behind the panel listens for these on the window, and would close itself
        // on Escape or pull focus back on Tab.
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        } else if (e.key === "Tab") {
          e.stopPropagation();
        }
      }}
      className={cn(
        "object fixed inset-x-4 bottom-[calc(1rem_+_env(safe-area-inset-bottom,0px))] z-[120] p-4 sm:inset-x-auto sm:right-[calc(1.5rem_+_env(safe-area-inset-right,0px))] sm:bottom-6 sm:w-[22rem]",
        "transition-opacity duration-150 motion-reduce:transition-none",
        shown ? "visible opacity-100" : "invisible opacity-0",
      )}
    >
      <h2 id={headingId} ref={heading} tabIndex={-1} className="font-heading text-lg font-bold outline-none">
        One quick check
      </h2>{" "}
      <p id={textId} className="mt-1 text-base leading-relaxed text-soft">
        Cloudflare checks that you&apos;re a person before our lists and searches answer. It takes a moment.
      </p>{" "}
      <div className="mt-3">
        <AuthTurnstile
          action={DATA_CLEARANCE_ACTION}
          appearance="interaction-only"
          label="Check that you're a person"
          size={size}
          onVerify={onPassed}
          onBeforeInteractive={() => setShown(true)}
          onError={onCouldntRun}
          onUnsupported={onCouldntRun}
          onScriptError={onCouldntRun}
        />
      </div>{" "}
      <div className="mt-3 flex justify-end">
        <button type="button" onClick={onClose} className={cn(buttonVariants({ variant: "outline" }), "min-h-11")}>
          Close
        </button>
      </div>
    </div>
  );
}
