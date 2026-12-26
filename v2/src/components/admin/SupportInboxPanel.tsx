"use client";

/**
 * The mail screen's reads and writes; what it looks like is SupportInboxView. Mounted only while its tab is open.
 * "Not spam", "Spam" and Delete are the spam filter's own (convex/inboundFilter.ts), by the message's id.
 */

import { useMutation, useQuery } from "convex/react";
import { useState, type ReactNode } from "react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { supportInbox, type Folder, type ThreadRow } from "@/lib/admin/supportInbox";
import { SupportInboxView } from "./SupportInboxView";

export function SupportInboxPanel({ reply }: { reply?: (key: string) => ReactNode }) {
  const [folder, setFolder] = useState<Folder>("open");
  const [q, setQ] = useState("");
  // The cursor each page seen so far started from: the first page's is null, and Newer pops one off.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const list = useQuery(supportInbox.threads, { folder, q, cursor: cursors.at(-1) ?? null });
  const read = useQuery(supportInbox.thread, open ? { key: open.key } : "skip");
  const setRead = useMutation(supportInbox.setRead);
  const setAllRead = useMutation(supportInbox.setAllRead);
  const release = useMutation(api.inboundFilter.release);
  const markSpam = useMutation(api.inboundFilter.markSpam);
  const deleteHeld = useMutation(api.inboundFilter.deleteHeld);
  // The filter's own list says why each held message was held.
  const filter = useQuery(api.inboundFilter.forAdmin, {});
  const why = Object.fromEntries(
    (filter?.held ?? [])
      .filter((r) => r.reasons.length > 0)
      .map((r) => [r.id as string, r.reasons.join("; ") + (typeof r.score === "number" ? ` (score ${r.score})` : "")])
  );
  const from = <T,>(next: () => T) => {
    setCursors([null]);
    setOpen(null);
    return next();
  };
  const email = (id: string) => ({ id: id as Id<"supportEmails"> });
  return (
    <SupportInboxView
      folder={folder}
      onFolder={(f) => from(() => setFolder(f))}
      q={q}
      onSearch={(term) => from(() => setQ(term))}
      rows={list?.rows}
      unread={list?.unread ?? 0}
      page={cursors.length}
      hasPrevious={cursors.length > 1}
      hasNext={Boolean(list?.next)}
      onPrevious={() => setCursors((c) => c.slice(0, -1))}
      onNext={() => setCursors((c) => (list?.next ? [...c, list.next] : c))}
      openKey={open?.key ?? null}
      openRow={list?.rows.find((r) => r.key === open?.key) ?? open}
      onOpen={setOpen}
      messages={read === undefined ? undefined : (read?.messages ?? null)}
      onSetRead={(keys, value) => void setRead({ keys, read: value })}
      onAllRead={() => void setAllRead({})}
      onNotSpam={(id) => release(email(id))}
      onSpam={(id) => markSpam(email(id))}
      onDelete={(id) => deleteHeld(email(id))}
      why={why}
      reply={reply}
    />
  );
}
