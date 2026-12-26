/**
 * SortableCaseCard Component
 * Wrapper around CaseCard that makes it draggable using dnd-kit.
 *
 * Features:
 * - Drag via entire card surface
 * - Click-after-drag prevention (swallows click events that follow a drag)
 * - Smooth transform animations during reorder
 * - Visual placeholder (opacity reduced) while dragged item is in DragOverlay
 * - Supports selection mode (passes through selection props)
 */

import { useRef, useEffect } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { caseTitle } from "@convex/lib/caseLabel";
import { CaseCard } from "./CaseCard";
import type { CaseCardData } from "@convex/lib/caseListTypes";

interface SortableCaseCardProps {
  case: CaseCardData;
  selectionMode?: boolean;
  isSelected?: boolean;
  onSelect?: (id: string) => void;
  /**
   * Callback when delete is requested from 3-dot menu.
   * Parent should show confirmation dialog and handle the mutation.
   */
  onDeleteRequest?: (caseId: string, caseName: string) => void;
  /**
   * Callback when archive is requested from 3-dot menu.
   * Parent should show confirmation dialog and handle the mutation.
   */
  onArchiveRequest?: (caseId: string, caseName: string) => void;
}

export function SortableCaseCard({
  case: caseData,
  selectionMode = false,
  isSelected = false,
  onSelect,
  onDeleteRequest,
  onArchiveRequest,
}: SortableCaseCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: caseData._id,
    // The library names what's dragged a button, and this one holds links, a menu and a checkbox: a screen reader reads
    // a button's insides as one line and never offers them.
    attributes: { role: "group", roleDescription: "movable case" },
  });

  // Track whether a real dnd-kit drag occurred so we can swallow the
  // synthetic click event the browser fires after pointer-up.
  const didDragRef = useRef(false);

  // Sync the ref with dnd-kit's isDragging — this is the authoritative
  // signal that a drag actually activated (past the activation threshold).
  useEffect(() => {
    if (isDragging) {
      didDragRef.current = true;
    }
  }, [isDragging]);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    // The original stays in-place as a translucent placeholder while the
    // DragOverlay renders the dragged copy.
    opacity: isDragging ? 0.3 : 1,
    zIndex: isDragging ? 0 : 1,
  };

  return (
    <div
      // The folder itself is what a keyboard drags, so Enter or Space on a link, menu or checkbox inside it does its
      // own job instead of picking the card up.
      ref={(node) => {
        setNodeRef(node);
        setActivatorNodeRef(node);
      }}
      style={style}
      {...attributes}
      aria-label={caseData.ownTitle ?? caseTitle(caseData)}
      {...listeners}
      // A column the folder fills. The grid gives each folder its own height (items-start): stretched to its row, a
      // folder kept open on its dates made its neighbours tall empty slabs.
      className={`flex touch-manipulation flex-col ${isDragging ? "cursor-grabbing" : "cursor-grab"}`}
      onPointerDown={(e) => {
        didDragRef.current = false;
        // The drag library starts a mouse drag from this same event. A handler set after `{...listeners}` replaces
        // the library's, so it's called here: without it a mouse can't pick the card up.
        listeners?.onPointerDown?.(e);
      }}
      onClickCapture={(e) => {
        if (didDragRef.current) {
          e.stopPropagation();
          e.preventDefault();
          didDragRef.current = false;
        }
      }}
    >
      <CaseCard
        case={caseData}
        selectionMode={selectionMode}
        isSelected={isSelected}
        onSelect={onSelect}
        onDeleteRequest={onDeleteRequest}
        onArchiveRequest={onArchiveRequest}
      />
    </div>
  );
}
