"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { AuthTurnstile } from "@/components/auth/AuthTurnstile";
import { convexSiteUrl } from "@/lib/convexSite";
import type { FormCheckAction } from "@convex/lib/formCheck";

export interface FormCheckHandle {
  /** The token to send, if there is one. It's good for one send, so taking it starts the check over. */
  take: () => string | undefined;
}

/**
 * Cloudflare's check that a person is sending, for a form that sits on a page people mostly read. It starts only once
 * someone uses the form (`armed`), and only where the server says it's on (GET /form-check, convex/lib/formCheck.ts).
 * It shows itself only when Cloudflare wants a click. With no token the form still sends, and the server marks it.
 */
export function FormCheck({ action, armed, ref }: { action: FormCheckAction; armed: boolean; ref: Ref<FormCheckHandle> }) {
  const [on, setOn] = useState(false);
  const [widget, setWidget] = useState(0);
  const token = useRef<string | null>(null);

  useEffect(() => {
    const url = armed ? convexSiteUrl("/form-check") : null;
    if (!url) return;
    let gone = false;
    fetch(url)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((b: { on?: unknown }) => {
        if (!gone) setOn(b.on === true);
      })
      .catch((e: unknown) => console.warn("[form-check] couldn't ask whether the check is on:", String(e)));
    return () => {
      gone = true;
    };
  }, [armed]);

  useImperativeHandle(ref, () => ({
    take: () => {
      const t = token.current;
      token.current = null;
      if (t) setWidget((n) => n + 1);
      return t ?? undefined;
    },
  }));

  if (!on) return null;
  return (
    <div className="mt-4">
      <AuthTurnstile
        key={widget}
        action={action}
        appearance="interaction-only"
        onVerify={(t) => {
          token.current = t;
        }}
        onExpire={() => {
          token.current = null;
        }}
      />
    </div>
  );
}
