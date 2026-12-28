"use client";

/**
 * A case's menu (edit, close or reopen, delete), the same on its folder in the grid and its row in the list. Its words,
 * order and the set-apart delete are the case page's menu's.
 */

import Link from "next/link";
import { ArchiveIcon, ArrowCounterClockwiseIcon, DotsThreeIcon, PencilSimpleIcon, TrashIcon } from "@phosphor-icons/react/ssr";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import type { CaseCardData } from "@convex/lib/caseListTypes";
import type { useCardMutations } from "./useCardMutations";

export function CaseMenu({
  caseData: c,
  caseName,
  actions,
  onDeleteRequest,
  onArchiveRequest,
}: {
  caseData: CaseCardData;
  caseName: string;
  actions: ReturnType<typeof useCardMutations>;
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="More options">
          <DotsThreeIcon weight="bold" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {/* A closed case is edited like any other, as its own page offers. */}
        <DropdownMenuItem asChild>
          <Link href={`/cases/${c._id}/edit`}>
            <PencilSimpleIcon className="size-4" />
            Edit case
          </Link>
        </DropdownMenuItem>
        {c.caseStatus === "closed" ? (
          <DropdownMenuItem onSelect={actions.reopen} disabled={actions.busy === "reopening"}>
            <ArrowCounterClockwiseIcon className="size-4" />
            Reopen case
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={() => onArchiveRequest?.(c._id, caseName)}>
            <ArchiveIcon className="size-4" />
            Close case
          </DropdownMenuItem>
        )}
        {onDeleteRequest ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => onDeleteRequest(c._id, caseName)}>
              <TrashIcon className="size-4" />
              Delete case
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
