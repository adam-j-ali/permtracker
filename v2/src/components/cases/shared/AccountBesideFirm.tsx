"use client";

import { useId, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import { ScalesIcon } from "@phosphor-icons/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import type { AccountBeside } from "@convex/lib/accountBesideFirm";
import { longDate, shortDate } from "@convex/lib/months";
import { Button } from "@/components/ui/button";
import { KeepWhole, keepWhole } from "@/components/ui/keep-whole";
import { toast } from "@/lib/toast";
import { FoldCaret } from "@/components/data/Fold";

/**
 * The firm's dates on a case beside what the client's own USCIS account shows for the same receipts, each side labelled
 * (convex/lib/accountBesideFirm.ts). The client's page shows it to them alone and offers to show the firm the same rows;
 * the firm's case page shows only what a client chose to show. Neither card is drawn while there's nothing to compare.
 */

const day = (iso: string) => shortDate(iso) ?? iso;
/** Updates listed before the rest fold away. */
const FIRST = 5;

function Side({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="min-w-0 border-2 border-border p-3">
      <h4 className="text-sm font-bold">{keepWhole(title)}</h4>{" "}
      {children}
    </div>
  );
}

function Updates({ rows }: { rows: AccountBeside["account"]["updates"] }) {
  const line = (u: AccountBeside["account"]["updates"][number], i: number) => (
    <li key={`${u.on}-${i}`} className="text-sm">
      <span className="font-semibold tabular-nums">{day(u.on)}</span>{" "}
      <span>{keepWhole(u.meaning)}</span>{" "}
    </li>
  );
  return (
    <>
      <ul aria-label="Updates, newest first" className="mt-2 space-y-1 border-t border-border pt-2">
        {rows.slice(0, FIRST).map(line)}
      </ul>{" "}
      {rows.length > FIRST ? (
        <details className="group/fold">
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold gap-1.5">{`${rows.length - FIRST} earlier`}{" "}<FoldCaret /></summary>{" "}
          <ul className="space-y-1">{rows.slice(FIRST).map(line)}</ul>
        </details>
      ) : null}
    </>
  );
}

export function BesideRow({ row, firmTitle, accountTitle, note }: { row: AccountBeside; firmTitle: string; accountTitle: string; note?: string }) {
  const { account } = row;
  return (
    <li className="space-y-2">
      <h3 className="text-base font-bold">
        {keepWhole(row.form)}{" "}
        <span className="font-mono text-sm font-normal" data-private>
          {row.receipt}
        </span>
      </h3>{" "}
      {note ? <p className="text-sm text-muted-foreground">{note}</p> : null}{" "}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Side title={firmTitle}>
          {row.firm.length > 0 ? (
            <dl className="mt-1 space-y-1 text-base">
              {row.firm.map((f) => (
                <div key={f.label} className="flex flex-wrap justify-between gap-x-3">
                  <dt>{f.label}</dt> <dd className="font-semibold tabular-nums">{day(f.date)}</dd>
                </div>
              ))}
            </dl>
          ) : (
            <p className="mt-1 text-base text-muted-foreground">No dates yet.</p>
          )}
        </Side>{" "}
        <Side title={accountTitle}>
          <dl className="mt-1 space-y-1 text-base">
            {account.receivedOn ? (
              <div className="flex flex-wrap justify-between gap-x-3">
                <dt>Received</dt> <dd className="font-semibold tabular-nums">{day(account.receivedOn)}</dd>
              </div>
            ) : null}{" "}
            {account.status ? (
              <div>
                <dt className="sr-only">Status</dt> <dd className="font-semibold">{keepWhole(account.status)}</dd>
              </div>
            ) : null}
          </dl>{" "}
          {account.changedOn ? <p className="text-sm text-muted-foreground">{`Change seen ${longDate(account.changedOn)}`}</p> : null}{" "}
          {account.updates.length > 0 ? <Updates rows={account.updates} /> : null}
        </Side>
      </div>
    </li>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="detail-card" aria-labelledby={id}>
      <div className="detail-card-head">
        <h2 id={id} className="flex items-center gap-1.5">
          <ScalesIcon className="h-3.5 w-3.5" aria-hidden="true" />
          <KeepWhole>{title}</KeepWhole>
        </h2>
      </div>
      <div className="detail-card-body space-y-4">{children}</div>
    </section>
  );
}

/** On a case shared with this account: the comparison, and the client's own choice to show it to whoever shares the case. */
export function YourAccountBesideFirm({ linkId, sharedBy }: { linkId: Id<"clientCaseLinks">; sharedBy: string }) {
  const rows = useQuery(api.clientCaseLinks.accountForClient, { linkId });
  const setShown = useMutation(api.clientCaseLinks.setAccountShown);
  const [busy, setBusy] = useState(false);
  if (!rows || rows.length === 0) return null;
  const shown = rows.filter((r) => r.shared).length;

  const set = async (receipts: string[]) => {
    setBusy(true);
    try {
      await setShown({ linkId, receipts });
      toast.success(receipts.length > 0 ? `${sharedBy} can see your account now.` : `${sharedBy} can't see your account anymore.`);
    } catch {
      toast.error("That didn't save. Try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="Their dates beside your USCIS account">
      <ul className="space-y-5">
        {rows.map((r) => (
          <BesideRow
            key={r.receipt}
            row={r}
            firmTitle="On the case they keep"
            accountTitle="From your USCIS account"
            note={shown > 0 && !r.shared ? `New on this case. ${sharedBy} can't see your side of the case yet.` : undefined}
          />
        ))}
      </ul>{" "}
      <div className="space-y-3 border-t-2 border-border pt-4">
        <p className="text-base [overflow-wrap:anywhere]">
          {keepWhole(
            shown > 0
              ? `${sharedBy} sees the boxes marked "From your USCIS account"${shown < rows.length ? " for the receipts you've shown" : ""}, and each new update as your account is read. You can stop at any time.`
              : `Only you see this now. You can show ${sharedBy} the boxes marked "From your USCIS account", with each new update as your account is read. They won't see any other receipt, notice or case in your account.`,
          )}
        </p>{" "}
        <div className="flex flex-wrap gap-2">
          {shown < rows.length ? (
            <Button type="button" className="min-h-11" disabled={busy} aria-busy={busy} onClick={() => void set(rows.map((r) => r.receipt))}>
              {shown > 0 ? "Show the new one too" : "Show them my side"}
            </Button>
          ) : null}{" "}
          {shown > 0 ? (
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} aria-busy={busy} onClick={() => void set([])}>
              Stop showing this
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

/** On the case's own account's page: each client who chose to show their USCIS account, beside the case's dates. */
export function ClientAccountsBesideFirm({ caseId }: { caseId: Id<"cases"> }) {
  const clients = useQuery(api.clientCaseLinks.accountForFirm, { caseId });
  if (!clients || clients.length === 0) return null;
  return (
    <Card title="Your dates beside your client's USCIS account">
      {clients.map((c) => (
        <div key={c.linkId} className="space-y-3">
          <p className="text-base [overflow-wrap:anywhere]">
            {c.email ? <span data-private>{c.email}</span> : "Your client"} chose to show you this. They can stop at any time.
          </p>{" "}
          <ul className="space-y-5">
            {c.receipts.map((r) => (
              <BesideRow key={r.receipt} row={r} firmTitle="On this case" accountTitle="From your client's USCIS account" />
            ))}
          </ul>
        </div>
      ))}
    </Card>
  );
}
