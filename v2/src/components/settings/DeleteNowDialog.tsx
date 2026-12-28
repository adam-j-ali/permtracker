"use client";

import { useState, type FormEvent } from "react";
import { useAction, useQuery_experimental as useQueryState } from "convex/react";
import { api } from "@convex/_generated/api";
import { useLeave } from "@/hooks/useLeave";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { DeletedWithAccount } from "./DeletedWithAccount";
import { GoogleAgain } from "./GoogleAgain";
import { FormField } from "@/components/forms/FormField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { LightningIcon as Zap, WarningIcon as AlertTriangle } from "@phosphor-icons/react";
import { toast } from "@/lib/toast";
import { captureError } from "@/lib/sentry";
import { plainError } from "@/lib/caseWriteErrors";

const DELETE_CONFIRMATION_TEXT = "DELETE";

export interface DeleteNowDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export default function DeleteNowDialog({
  open,
  onOpenChange,
}: DeleteNowDialogProps) {
  const [confirmation, setConfirmation] = useState("");
  const [acknowledged, setAcknowledged] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [password, setPassword] = useState("");
  const [problem, setProblem] = useState<{ why: "password" | "signin"; message: string } | null>(null);

  const immediateDelete = useAction(api.users.immediateAccountDeletion);
  const leave = useLeave();
  const { beginSignOut, cancelSignOut, isSigningOut } = useAuthContext();
  // Who's there, asked again (convex/deleteNow.ts). A server from before the question deletes without it.
  const check = useAction(api.deleteNow.check);
  const asks = useQueryState({ query: api.deleteNow.asks, args: open && !isSigningOut ? {} : "skip" });
  const me = asks.status === "success" ? asks.data : null;
  const hasPassword = me?.hasPassword === true;

  const isConfirmed =
    confirmation === DELETE_CONFIRMATION_TEXT && acknowledged && asks.status !== "pending" && (!hasPassword || password !== "");

  const handleConfirm = async (event: FormEvent) => {
    event.preventDefault();
    if (!isConfirmed || isDeleting) return;

    setIsDeleting(true);
    setProblem(null);
    const proof = hasPassword ? { password } : {};
    try {
      const refused = asks.status === "success" ? await check(proof) : null;
      if (refused) {
        setProblem(refused);
        return;
      }
      // The page's reads stop first, so none of them fails on an account that's gone.
      beginSignOut("deleted");
      await immediateDelete(proof);
      await leave("deleted");
    } catch (error) {
      cancelSignOut();
      console.error("Failed to delete account immediately:", error);
      captureError(error, { operation: "immediateAccountDeletion" });
      toast.error(plainError(error, "Your account couldn't be deleted just now. Nothing changed. Try again in a minute."));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setConfirmation("");
      setAcknowledged(false);
      setPassword("");
      setProblem(null);
    }
  };

  const cancel = (
    <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={isDeleting}>
      Cancel
    </Button>
  );
  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <Zap className="w-5 h-5" />
            Delete account now
          </DialogTitle>
          <DialogDescription asChild>
            <div className="text-muted-foreground text-sm space-y-3 pt-2">
              {/* Danger callout */}
              <div
                className="flex items-start gap-2 p-3 bg-destructive/10 border-2 border-destructive/30"
              >
                <AlertTriangle className="w-4 h-4 text-destructive mt-0.5 flex-shrink-0" />
                <p className="text-destructive font-bold text-sm">
                  This deletes your account and everything listed here at once. It
                  can’t be undone.
                </p>
              </div>
              <p>What’s deleted for good:</p>
              <DeletedWithAccount />
            </div>
          </DialogDescription>
        </DialogHeader>

        <form method="post" onSubmit={handleConfirm}>
          <div className="space-y-4 py-4">
            {/* Checkbox acknowledgment */}
            <label className="-mt-3 mb-1 flex items-start gap-3 cursor-pointer select-none py-3">
              <Checkbox
                checked={acknowledged}
                onCheckedChange={(checked) => setAcknowledged(checked === true)}
                aria-label="I understand this is immediate and irreversible"
                className="mt-0.5"
              />
              <span className="text-sm text-muted-foreground leading-tight">
                I understand this is immediate and irreversible
              </span>
            </label>

            {/* Text confirmation */}
            <div>
              <p className="text-sm font-medium mb-2">
                Type{" "}
                <span className="font-mono px-1.5 py-0.5 bg-tint border-2 border-border">
                  {DELETE_CONFIRMATION_TEXT}
                </span>{" "}
                to confirm:
              </p>
              <Input
                maxLength={DELETE_CONFIRMATION_TEXT.length}
                type="text"
                value={confirmation}
                onChange={(e) => setConfirmation(e.target.value)}
                placeholder={`Type ${DELETE_CONFIRMATION_TEXT} to confirm`}
                aria-label={`Type ${DELETE_CONFIRMATION_TEXT} to confirm`}
                className={
                  confirmation === DELETE_CONFIRMATION_TEXT
                    ? "border-destructive focus:ring-destructive"
                    : ""
                }
                autoComplete="off"
                data-testid="delete-now-confirmation-input"
              />
            </div>

            {hasPassword && (
              <FormField label="Your password" name="deleteNowPassword" required error={problem?.why === "password" ? problem.message : undefined}>
                <PasswordInput
                  id="deleteNowPassword"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </FormField>
            )}
          </div>

          {problem?.why === "signin" ? (
            <GoogleAgain message={problem.message} email={me?.email} back="/settings?tab=support">
              {cancel}
            </GoogleAgain>
          ) : (
            <DialogFooter>
              {cancel}
              <Button
                type="submit"
                variant="destructive"
                disabled={!isConfirmed || isDeleting}
                loading={isDeleting}
                loadingText="Deleting..."
              >
                <Zap className="w-4 h-4 mr-2" />
                Delete now
              </Button>
            </DialogFooter>
          )}
        </form>
      </DialogContent>
    </Dialog>
  );
}
