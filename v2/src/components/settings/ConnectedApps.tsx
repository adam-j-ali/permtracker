"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";

import { api } from "@convex/_generated/api";
import type { Id } from "@convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PagedList } from "@/components/ui/paged-list";
import { shortDate } from "@convex/lib/months";
import { easternDay } from "@convex/lib/time";
import { toast } from "@/lib/toast";
import { SettingsCard } from "./SettingsCard";

/** The apps signed in to this account (/connect-app), beside its keys. Shown only once one has connected. */
export function ConnectedApps({ lastUsed }: { lastUsed: (appId: string) => string | null }) {
  const apps = useQuery(api.connectorApps.mine);
  const remove = useMutation(api.connectorApps.remove);
  const [confirm, setConfirm] = useState<{ id: Id<"connectorGrants">; name: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!apps?.length) return null;

  const doRemove = async () => {
    if (!confirm) return;
    setBusy(true);
    try {
      await remove({ id: confirm.id });
      toast.success(`Removed ${confirm.name}.`);
      setConfirm(null);
    } catch {
      toast.error("That didn't remove. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsCard title="Connected apps" description="Apps you signed in to with your account. Their calls count against your limits. Changing your password disconnects them.">
      <PagedList
        listClassName="divide-y divide-border border-y-2 border-border"
        items={apps}
        noun="apps"
        label="Your connected apps"
        render={(app) => {
          const used = lastUsed(app.appId);
          return (
            <li key={app.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{app.name}</p>{" "}
                <p className="text-sm text-muted-foreground">
                  Connected {shortDate(easternDay(app.createdAt))}.{used ? ` Last used ${used}.` : ""}
                </p>
              </div>{" "}
              <Button variant="outline" size="sm" className="min-h-[44px]" onClick={() => setConfirm({ id: app.id, name: app.name })}>
                Remove
              </Button>
            </li>
          );
        }}
      />
      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Remove {confirm?.name}?</DialogTitle>
            <DialogDescription>The app stops working with your account at once. You can connect again from the app.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" className="min-h-[44px]" onClick={() => setConfirm(null)}>
              Keep connected
            </Button>
            <Button variant="destructive" className="min-h-[44px]" loading={busy} onClick={() => void doRemove()}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SettingsCard>
  );
}
