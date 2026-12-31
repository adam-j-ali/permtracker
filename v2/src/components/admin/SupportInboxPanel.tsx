"use client";

/**
 * The mail screen's reads and writes; what it looks like is SupportInboxView. Mounted only while its tab is open.
 * What's done to the picked conversations is one call to the spam filter (convex/inboundFilter.ts `act`), a few at a time.
 */

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";

import { api } from "@convex/_generated/api";
import { MAIL_ACT_MAX, MAIL_PAGE_MAX } from "@convex/lib/validation";
import { useListSize } from "@/components/ui/pagination";
import type { Folder, MailAct, ThreadRow } from "@/lib/admin/supportInbox";
import { SupportInboxView } from "./SupportInboxView";
import { SupportReplyBox } from "./SupportReplyBox";

const SIZES = [10, 25, MAIL_PAGE_MAX] as const;

export function SupportInboxPanel() {
  const [folder, setFolder] = useState<Folder>("open");
  const [q, setQ] = useState("");
  // The cursor each page seen so far started from: the first page's is null, and Newer pops one off.
  const [cursors, setCursors] = useState<(string | null)[]>([null]);
  const [open, setOpen] = useState<ThreadRow | null>(null);
  const size = useListSize({ options: SIZES });
  const list = useQuery(api.supportInbox.threads, { folder, q, cursor: cursors.at(-1) ?? null, per: size.size });
  const read = useQuery(api.supportInbox.thread, open ? { key: open.key } : "skip");
  const setRead = useMutation(api.supportInbox.setRead);
  const setAllRead = useMutation(api.supportInbox.setAllRead);
  const actOn = useMutation(api.inboundFilter.act);
  const act = async (keys: string[], what: MailAct) => {
    for (let i = 0; i < keys.length; i += MAIL_ACT_MAX) await actOn({ keys: keys.slice(i, i + MAIL_ACT_MAX), what });
  };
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
      onSetRead={(keys, value) => setRead({ keys, read: value })}
      onAllRead={() => setAllRead({})}
      onAct={act}
      heldCount={filter?.held.length}
      size={{ ...size, setSize: (n) => from(() => size.setSize(n)) }}
      why={why}
      reply={(key, newest) => <SupportReplyBox threadKey={key} newestIn={newest} />}
    />
  );
}
