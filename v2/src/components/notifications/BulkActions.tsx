"use client";

// `convex/react` is a CLIENT-ONLY module: its hooks reach `React.createContext`,
// which exists only in React's client build. Declared here rather
// than inherited from whichever importer happened to cross a boundary first.
// Without it this module works until the chunk graph shifts, then fails with
// `TypeError: (0 , d.createContext) is not a function` naming webpack bootstrap
// and no source file. See components/layout/Footer.tsx.

/**
 * BulkActions Component
 * Bulk action buttons for the notifications page header.
 *
 * Actions:
 * - Mark All Read: Mark all notifications as read
 * - Delete All Read: Delete all read notifications
 */

"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { useNotificationActions } from "@/hooks/useNotificationActions";
import { api } from "@convex/_generated/api";
import { useAuthContext } from "@/lib/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/lib/toast";
import { handleOperationError } from "@/lib/errors";
import { ChecksIcon as CheckCheck, TrashIcon as Trash2, WarningIcon as AlertTriangle } from "@phosphor-icons/react/ssr";
import { cn } from "@/lib/utils";
import { FoldCaret } from "@/components/data/Fold";

interface BulkActionsProps {
  /** Optional className for styling */
  className?: string;
}

export default function BulkActions({ className }: BulkActionsProps) {
  const { isSigningOut } = useAuthContext();

  // State
  const [isMarkingAllRead, setIsMarkingAllRead] = useState(false);
  const [isDeletingRead, setIsDeletingRead] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Query for stats to know if there are any notifications
  const stats = useQuery(
    api.notifications.getNotificationStats,
    isSigningOut ? "skip" : undefined
  );

  // Mutations
  const { markAllAsRead } = useNotificationActions();
  const deleteAllRead = useMutation(api.notifications.deleteAllRead);

  // Handlers
  const handleMarkAllRead = async () => {
    if (isMarkingAllRead || !stats?.unread) return;

    setIsMarkingAllRead(true);
    try {
      const result = await markAllAsRead({});
      if (result.hasMore) {
        toast.success("Marked them all as read");
      } else if (result.count > 0) {
        toast.success(`Marked ${result.count} notification${result.count !== 1 ? "s" : ""} as read`);
      } else {
        toast.info("No unread notifications to mark");
      }
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t mark all as read. Try again.",
        context: { operation: "bulkMarkAllRead" },
      });
    } finally {
      setIsMarkingAllRead(false);
    }
  };

  const handleDeleteAllRead = async () => {
    setConfirmDeleteOpen(false);
    setIsDeletingRead(true);
    try {
      const result = await deleteAllRead({});
      if (result.hasMore) {
        toast.success("Deleting all your read notifications");
      } else if (result.count > 0) {
        toast.success(`Deleted ${result.count} notification${result.count !== 1 ? "s" : ""}`);
      } else {
        toast.info("No read notifications to delete");
      }
    } catch (error) {
      handleOperationError(error, {
        userMessage: "Couldn’t delete the notifications. Try again.",
        context: { operation: "bulkDeleteReadNotifications" },
      });
    } finally {
      setIsDeletingRead(false);
    }
  };

  // Calculate counts
  const unreadCount = stats?.unread ?? 0;
  const readCount = (stats?.total ?? 0) - unreadCount;

  return (
    <>
      {/* Mark all read leads; deleting, rarer and final, waits behind More (one main action a row). */}
      <div className={cn("flex flex-wrap items-center gap-2", className)}>
        {/* Mark All Read Button */}
        <Button
          variant="outline"
          size="default"
          onClick={handleMarkAllRead}
          disabled={isMarkingAllRead || unreadCount === 0}
          loading={isMarkingAllRead}
          loadingText="Marking..."
        >
          <CheckCheck className="size-4" aria-hidden="true" />
          Mark all read
          {unreadCount > 0 && (
            <span className="text-muted-foreground tabular-nums"> {unreadCount}</span>
          )}
        </Button>

        <details className="group/fold group relative">
          <summary className="flex min-h-11 cursor-pointer list-none items-center border-2 border-border px-3 text-sm font-semibold text-soft hover:bg-tint focus-visible:outline-2 focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden gap-1.5">
            More
            {" "}
            <FoldCaret />
          </summary>
          <div className="absolute right-0 z-20 mt-1 min-w-56 border-2 border-border bg-background p-1 shadow-hard">
        <Button
          variant="ghost"
          size="default"
          onClick={() => setConfirmDeleteOpen(true)}
          disabled={isDeletingRead || readCount === 0}
          loading={isDeletingRead}
          loadingText="Deleting..."
          className="text-destructive hover:text-destructive-text hover:bg-destructive/10"
        >
          <Trash2 className="size-4" aria-hidden="true" />
          Delete read notifications
          {readCount > 0 && (
            <span className="text-muted-foreground tabular-nums"> {readCount}</span>
          )}
        </Button>
          </div>
        </details>
      </div>

      {/* Confirmation Dialog */}
      <Dialog open={confirmDeleteOpen} onOpenChange={setConfirmDeleteOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="size-5 text-destructive" />
              Delete read notifications
            </DialogTitle>
            <DialogDescription>
              Are you sure you want to delete all {readCount} read notification
              {readCount !== 1 ? "s" : ""}? This action can’t be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDeleteOpen(false)}
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDeleteAllRead}
              loading={isDeletingRead}
              loadingText="Deleting..."
            >
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
