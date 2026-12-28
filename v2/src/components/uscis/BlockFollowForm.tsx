"use client";

/**
 * Follow a USCIS receipt block by email (convex/blockAlerts.ts): one field, or two where no block is given. Folded
 * under it, a browser notification for the same block and form (BlockPushAlert).
 *
 * With `check` (a block whose numbers can all be checked, blockCheck.ts) the same button asks for that too: ticked to
 * start with, and offered on its own to someone who doesn't want an email.
 *
 * On a block's page it follows the form chosen on the card above (the chooser's BLOCK_FORM_EVENT and the address's
 * #form=), so someone reading the I-765 cases hears about the I-765 cases. Same posture as the other alert forms: a
 * plain fetch to the `.convex.site` twin, double opt-in, the server's own reply shown as it came.
 */

import { useEffect, useId, useState } from "react";
import { AlertDone, AlertNote, EmailField } from "@/components/alerts/AlertParts";
import { Button } from "@/components/ui/button";
import { BLOCK_FORM_EVENT } from "@/components/uscis/BlockStatusChooser";
import type { BlockCheck } from "@/components/uscis/blockCheck";
import { formText } from "@/lib/forms/formText";
import { trackAlertSignup } from "@/lib/alertSignupEvent";
import { useAlertFormTelemetry } from "@/lib/funnelEvents";
import { convexSiteUrl } from "@/lib/convexSite";
import { BlockPushAlert } from "@/components/tools/UscisPushAlerts";
import { BlockTelegramAlert } from "@/components/tools/TelegramAlert";
import { blockFromInput as anyBlockFromInput } from "@/lib/uscisSample";
import { DAILY_MOVES, DAILY_MOVES_PROMISE } from "@convex/lib/blockUpdate";
import { RECEIPT_TEXT_MAX } from "@/lib/uscis/receipt";

/**
 * "9366", "09366", "IOE09366", a service center's block ("EAC359021") or a whole receipt number, read as its
 * block; null when it isn't one. Bare digits are read as an IOE block, the way people name them in groups.
 */
export function blockFromInput(raw: string): string | null {
  const s = raw.trim().toUpperCase().replace(/[\s-]/g, "");
  // A block's 4 or 5 digits, alone or followed by a number's last 5 (with or without IOE in front).
  const d = s.startsWith("IOE") ? s.slice(3) : s;
  const fits = /^\d+$/.test(d) && [4, 5, 9, 10].includes(d.length);
  const head = fits ? d.slice(0, d.length % 5 === 0 ? 5 : 4).padStart(5, "0") : undefined;
  if (head && /^09\d{3}$/.test(head)) return `IOE${head}`;
  return anyBlockFromInput(raw);
}

export function BlockFollowForm({
  block,
  daily = false,
  source,
  defaultEmail = "",
  check,
}: {
  block?: string;
  /** The daily email of the blocks that moved (convex/blockAlerts.ts, DAILY_MOVES) in place of one block. */
  daily?: boolean;
  source: string;
  /** The signed-in account's own address, filled in for it; still confirmed by email like any follow. */
  defaultEmail?: string;
  check?: BlockCheck;
}) {
  const { observe, onFocusCapture } = useAlertFormTelemetry("block", source);
  const emailId = useId();
  const blockId = useId();
  const noteId = useId();
  const [email, setEmail] = useState(defaultEmail);
  const [typed, setTyped] = useState("");
  const [form, setForm] = useState("all");
  const [status, setStatus] = useState<"idle" | "sending" | "done" | "error">("idle");
  const [message, setMessage] = useState("");
  const [alsoCheck, setAlsoCheck] = useState(true);

  useEffect(() => {
    if (!block) return;
    const m = /(?:^|[#&])form=([A-Za-z0-9-]+)/.exec(window.location.hash);
    if (m?.[1]) setForm(m[1].toUpperCase());
    const on = (e: Event) => setForm(String((e as CustomEvent<string>).detail || "all"));
    window.addEventListener(BLOCK_FORM_EVENT, on);
    return () => window.removeEventListener(BLOCK_FORM_EVENT, on);
  }, [block]);

  const endpoint = convexSiteUrl("/block-alert/subscribe");
  if (!endpoint) return null;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (status === "sending") return;
    const address = formText(e.currentTarget, "email", email).trim();
    setEmail(address);
    const target = daily ? DAILY_MOVES : (block ?? blockFromInput(formText(e.currentTarget, "block", typed)));
    if (!target) {
      setMessage("Type a receipt block, like 09366, or a whole receipt number.");
      setStatus("error");
      return;
    }
    setStatus("sending");
    try {
      const res = await fetch(endpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, block: target, form: !daily && block && form !== "all" ? form : undefined, source }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      setMessage(String(body?.message ?? "Something went wrong. Try again in a moment."));
      setStatus(res.ok ? "done" : "error");
      if (res.ok && check?.offered && alsoCheck) void check.ask();
      trackAlertSignup("block", res.ok ? "accepted" : "refused", { source, status: res.status });
    } catch {
      trackAlertSignup("block", "error", { source });
      setMessage("Couldn't reach the server. Try again in a moment.");
      setStatus("error");
    }
  }

  const standing = check?.words ? (
    <p className="mt-3 text-base font-semibold leading-relaxed" aria-live="polite">
      {check.words}
    </p>
  ) : null;
  if (status === "done") {
    return (
      <>
        <AlertDone message={message} email={defaultEmail ? undefined : email} onFix={() => setStatus("idle")} />{" "}
        {standing}
      </>
    );
  }

  const what = block ? (form === "all" ? `every form's cases in ${block}` : `the ${form} cases in ${block}`) : "the block you type";
  // The browser choice follows the same block and form: the page's, or a block typed in full.
  const pushBlock = daily ? null : (block ?? blockFromInput(typed));
  return (
    <form method="post" ref={observe} onFocusCapture={onFocusCapture} onSubmit={handleSubmit} aria-describedby={noteId} className="print:hidden">
      <p className="text-base leading-relaxed">
        {daily
          ? `We'll email you ${DAILY_MOVES_PROMISE}.`
          : `We'll email you when every number is checked, when the share approved passes a quarter, a half and three quarters, and each Monday with what moved. It follows ${what}.`}
      </p>{" "}
      {block || daily ? null : (
        <>
          <label htmlFor={blockId} className="mt-3 block text-base font-semibold">
            Receipt block or receipt number
          </label>{" "}
          <input
            maxLength={RECEIPT_TEXT_MAX}
            id={blockId}
            name="block"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            inputMode="text"
            autoComplete="off"
            spellCheck={false}
            placeholder="09366"
            className="mt-2 h-11 w-full min-w-0 max-w-xs border-2 border-border bg-background px-3 font-mono text-base"
          />
        </>
      )}{" "}
      {standing}{" "}
      {check?.offered ? (
        <label className="mt-3 flex min-h-11 cursor-pointer items-start gap-3 text-base">
          <input
            type="checkbox"
            checked={alsoCheck}
            onChange={(e) => setAlsoCheck(e.target.checked)}
            className="mt-0.5 size-5 shrink-0 accent-black dark:accent-primary"
          />
          <span>
            <span className="font-semibold">{check.again ? "Check every number again" : "Check every number in it"}</span>{" "}
            <span className="block text-sm text-muted-foreground">
              The most asked blocks go first. A block takes about an hour once its turn comes.
            </span>
          </span>
        </label>
      ) : null}{" "}
      <label htmlFor={emailId} className="mt-3 block text-base font-semibold">
        Your email address
      </label>{" "}
      <div className="mt-2 flex flex-col gap-2 sm:flex-row">
        <EmailField id={emailId} value={email} onChange={setEmail} invalid={status === "error"} className="sm:flex-1" />{" "}
        <Button
          type="submit"
          size="lg"
          loading={status === "sending"}
          data-ph-capture-attribute-cta="block-follow"
        >
          {daily ? "Email me each day" : check?.offered && alsoCheck ? "Follow and check" : "Follow"}
        </Button>
      </div>{" "}
      {status === "error" && message ? (
        <p id={noteId} className="mt-2 text-sm font-semibold text-data-warn-ink" role="alert">
          {message}
        </p>
      ) : (
        <AlertNote inAccount={!!defaultEmail} id={noteId} className="mt-2" />
      )}{" "}
      {check?.offered ? (
        <p className="mt-1">
          <button
            type="button"
            onClick={() => void check.ask()}
            disabled={check.sending}
            className="link inline-flex min-h-11 items-center text-base font-semibold"
            data-ph-capture-attribute-cta="block-check-request"
          >
            Check it without an email
          </button>
        </p>
      ) : null}{" "}
      {pushBlock ? <BlockPushAlert block={pushBlock} form={block && form !== "all" ? form : undefined} /> : null}{" "}
      {pushBlock ? <BlockTelegramAlert block={pushBlock} form={block && form !== "all" ? form : undefined} /> : null}
    </form>
  );
}
