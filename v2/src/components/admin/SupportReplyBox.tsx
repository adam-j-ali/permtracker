"use client";

/**
 * The reply to a conversation on the mail screen, shown as the email will go: the greeting, the words, the fixed
 * sign-off. One press asks, the second sends. The words stay through a failed send and a message arriving, and
 * leaving with words typed asks first (UnsavedEdits).
 */

import { useAction, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { useState } from "react";

import { api } from "@convex/_generated/api";
import { useUnsavedEdit } from "@/components/cases/detail/UnsavedEdits";
import { Fold } from "@/components/ui/fold";
import { Skeleton } from "@/components/ui/skeleton";
import { useFocusNext } from "@/components/ui/use-focus-next";
import { copiesInWords, typedAddresses } from "@/lib/admin/supportInbox";
import { GREETING_NAME_MAX, SUPPORT_COPIES_MAX, SUPPORT_REPLY_MAX } from "@convex/lib/validation";
import { EMAIL_MAX } from "@convex/lib/emailShape";

const BTN =
  "inline-flex min-h-11 max-w-full items-center justify-center break-words border-2 border-border bg-card px-3 text-left text-sm font-bold shadow-hard-sm focus-visible:outline-2 focus-visible:outline-primary disabled:text-muted-foreground";
const FIELD = "border-2 border-input bg-card px-3 text-base";

/** The two copy lines, by the name each has in the send. */
const COPY_LINES = [
  { id: "cc", label: "Copy to" },
  { id: "bcc", label: "Blind copy to" },
] as const;

export function SupportReplyBox({ threadKey, newestIn }: { threadKey: string; newestIn: string | null }) {
  const info = useQuery(api.supportInbox.replyTo, { key: threadKey });
  const send = useAction(api.supportInbox.reply);
  const [name, setName] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [copies, setCopies] = useState({ cc: "", bcc: "" });
  const [sure, setSure] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  // Their newest message when ours went: a later one opens the box again.
  const [sentTo, setSentTo] = useState<{ newest: string | null } | null>(null);
  const focusNext = useFocusNext();
  const sent = sentTo !== null && sentTo.newest === newestIn;
  useUnsavedEdit(!sent && body.trim() !== "");

  if (sent)
    return (
      <p id="mail-sent" tabIndex={-1} role="status" className="border-2 border-border bg-card p-4 text-sm font-bold">
        Sent
      </p>
    );
  if (info === undefined) return <Skeleton className="h-32" />;
  if (info === null || info.answered)
    return <p className="text-sm text-muted-foreground">{info ? "This message has its reply." : "There's nobody to reply to here."}</p>;

  const greeted = name ?? info.name;
  const cc = typedAddresses(copies.cc);
  const bcc = typedAddresses(copies.bcc);
  const go = async () => {
    setSending(true);
    setError("");
    try {
      await send({ key: threadKey, to: info.to, name: greeted.trim(), body, cc, bcc });
      setSentTo({ newest: newestIn });
      setBody("");
      setCopies({ cc: "", bcc: "" });
      setSure(false);
      focusNext(() => document.getElementById("mail-sent"));
    } catch (e) {
      // Our own refusals carry their words; any other failure in production says only "Server Error".
      setError(e instanceof ConvexError && typeof e.data === "string" ? e.data : "Open the conversation again, or try once more.");
      setSure(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      className="space-y-3 border-2 border-border bg-card p-4"
      aria-label="Reply"
      onSubmit={(e) => e.preventDefault()}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="mail-reply-name" className="text-base">
          Hi
        </label>{" "}
        <span className="min-w-0 max-w-xs flex-1" data-private="">
          <input
            maxLength={GREETING_NAME_MAX}
            id="mail-reply-name"
            aria-label="Name in the greeting"
            autoComplete="off"
            value={greeted}
            disabled={sending}
            onChange={(e) => setName(e.target.value)}
            className={`${FIELD} min-h-11 w-full min-w-0`}
          />
        </span>{" "}
        <span aria-hidden="true">,</span>
      </div>
      <div data-private="">
        <textarea
          aria-label="Your reply"
          rows={7}
          maxLength={SUPPORT_REPLY_MAX}
          value={body}
          disabled={sending}
          onChange={(e) => {
            setBody(e.target.value);
            setSure(false);
          }}
          className={`${FIELD} w-full min-w-0 py-2`}
        />
      </div>
      <p className="whitespace-pre-line text-base">{"Best regards,\nThe PERM Tracker team\npermtracker.app"}</p>{" "}
      <p className="text-sm text-muted-foreground">Their message is quoted under it.</p>{" "}
      <Fold summary="Add a copy" name="mail-copies">
        <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2 [&>*]:min-w-0" data-private="">
          {COPY_LINES.map(({ id, label }) => (
            <label key={id} className="block text-sm font-bold">
              {label}{" "}
              <input
                maxLength={SUPPORT_COPIES_MAX * (EMAIL_MAX + 2)}
                type="text"
                inputMode="email"
                autoComplete="off"
                value={copies[id]}
                disabled={sending}
                onChange={(e) => {
                  setCopies((c) => ({ ...c, [id]: e.target.value }));
                  setSure(false);
                }}
                className={`${FIELD} mt-1 min-h-11 w-full min-w-0 font-normal`}
              />
            </label>
          ))}
        </div>
      </Fold>
      <div className="flex flex-wrap gap-3">
        {sure ? (
          <>
            <button id="mail-send-now" type="button" className={BTN} disabled={sending} onClick={() => void go()}>
              Send now
            </button>{" "}
            <button
              type="button"
              className={BTN}
              disabled={sending}
              onClick={() => {
                focusNext(() => document.getElementById("mail-send"));
                setSure(false);
              }}
            >
              Keep writing
            </button>
          </>
        ) : (
          <button
            id="mail-send"
            type="button"
            className={BTN}
            disabled={body.trim() === ""}
            onClick={() => {
              focusNext(() => document.getElementById("mail-send-now"));
              setSure(true);
            }}
          >
            <span data-private="">Send to {info.to}</span>
          </button>
        )}
      </div>
      {sure ? (
        <p className="break-words text-sm" data-private="">
          To {info.to}
          {copiesInWords(cc, bcc)}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm font-bold text-destructive">
          Not sent, and your words are still here. {error}
        </p>
      ) : null}
    </form>
  );
}
