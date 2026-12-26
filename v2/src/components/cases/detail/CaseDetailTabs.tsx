"use client";

import { useCallback, useEffect, useMemo, useRef, type KeyboardEvent } from "react";
import { FileTextIcon, FolderOpenIcon, IdentificationCardIcon, NoteIcon as StickyNote, ScalesIcon as Scale, SquaresFourIcon as LayoutDashboard, UsersIcon } from "@phosphor-icons/react";
import { ClosesWithTab } from "@/components/cases/detail/UnsavedEdits";
import { cn } from "@/lib/utils";
import { keepWhole } from "@/components/ui/keep-whole";
import { PERSONAL_ONLY_BASES } from "@convex/lib/perm/greenCard";
import type { CaseBasis, CaseRoad, CaseType } from "@/lib/perm";

export type TabId =
  | "overview"
  | "recruitment"
  | "eta9089"
  | "i140"
  | "greenCard"
  | "documents"
  | "notes";

interface TabConfig {
  id: TabId;
  label: string;
  icon: typeof LayoutDashboard;
}

const ALL_TABS: TabConfig[] = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "recruitment", label: "Recruitment", icon: UsersIcon },
  { id: "eta9089", label: "ETA 9089", icon: FileTextIcon },
  { id: "i140", label: "I-140", icon: Scale },
  { id: "greenCard", label: "Green card", icon: IdentificationCardIcon },
  { id: "documents", label: "Documents", icon: FolderOpenIcon },
  { id: "notes", label: "Notes", icon: StickyNote },
];

/** The PERM's own tabs, which a family-based case doesn't have. */
export const PERM_ONLY_TABS: readonly TabId[] = ["recruitment", "eta9089", "i140"];

/** A labor certification's tabs: a case whose category needs none keeps its I-140's. */
const LABOR_CERTIFICATION_TABS: readonly TabId[] = ["recruitment", "eta9089"];

/** A green card's tabs, which an H-1B or H-2 case doesn't have: its overview holds its own dates. */
const GREEN_CARD_TABS: readonly TabId[] = ["recruitment", "eta9089", "i140", "greenCard"];

/**
 * The tabs a case on this road doesn't have (convex/lib/perm/greenCard.ts's caseRoadOf), or, for an H-1B or H-2 case
 * (convex/lib/perm/workVisa.ts), every green card tab.
 */
export function tabsHiddenFor(road: CaseRoad, kind: CaseType = "green-card"): readonly TabId[] | undefined {
  if (kind !== "green-card") return GREEN_CARD_TABS;
  // A client's asylum, TPS or other personal kind of case: its overview holds every step (ClientRoad).
  if (PERSONAL_ONLY_BASES.has(road as CaseBasis)) return GREEN_CARD_TABS;
  return road === "family" ? PERM_ONLY_TABS : road === "petition" ? LABOR_CERTIFICATION_TABS : undefined;
}

/** True for a tab this page has, so a value read from the address can be trusted. */
export function isTabId(value: string | null | undefined): value is TabId {
  return ALL_TABS.some((t) => t.id === value);
}

interface CaseDetailTabsProps {
  activeTab: TabId;
  onTabChange: (tab: TabId) => void;
  /** Tabs this case doesn't have (a family case has no PERM tabs). */
  hidden?: readonly TabId[];
  /** The petition's own form for the I-140 tab's name (petitionFormOf: the I-360 for EB-4, the I-526 for EB-5). */
  petitionForm?: string;
  className?: string;
  children: React.ReactNode;
}

export function CaseDetailTabs({
  activeTab,
  onTabChange,
  hidden,
  petitionForm = "I-140",
  className,
  children,
}: CaseDetailTabsProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const byKey = useRef(false);
  const TABS = useMemo(
    () =>
      (hidden && hidden.length > 0 ? ALL_TABS.filter((t) => !hidden.includes(t.id)) : ALL_TABS).map((t) =>
        t.id === "i140" ? { ...t, label: petitionForm } : t,
      ),
    [hidden, petitionForm],
  );

  // On a phone the bar scrolls sideways; keep the open section's tab in view. The bar alone is moved: scrollIntoView
  // would bring the page back up to it too, whenever a new list of tabs arrives.
  useEffect(() => {
    const tab = tabRefs.current[TABS.findIndex((t) => t.id === activeTab)];
    const bar = tab?.parentElement;
    if (!tab || !bar) return;
    // After the tab has changed: the page may ask about unsaved text first, and the person may stay.
    if (byKey.current) tab.focus();
    byKey.current = false;
    const from = tab.getBoundingClientRect();
    const room = bar.getBoundingClientRect();
    if (from.left < room.left) bar.scrollLeft -= room.left - from.left;
    else if (from.right > room.right) bar.scrollLeft += from.right - room.right;
  }, [activeTab, TABS]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      const currentIndex = TABS.findIndex((t) => t.id === activeTab);
      let nextIndex = currentIndex;

      if (e.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % TABS.length;
      } else if (e.key === "ArrowLeft") {
        nextIndex = (currentIndex - 1 + TABS.length) % TABS.length;
      } else if (e.key === "Home") {
        nextIndex = 0;
      } else if (e.key === "End") {
        nextIndex = TABS.length - 1;
      } else {
        return;
      }

      e.preventDefault();
      byKey.current = true;
      onTabChange(TABS[nextIndex]!.id);
    },
    [activeTab, onTabChange, TABS]
  );

  return (
    <div className={cn("w-full", className)}>
      {/* Tab Bar */}
      <div
        className="section-tab-bar"
        role="tablist"
        aria-label="Case detail sections"
        onKeyDown={handleKeyDown}
      >
        {TABS.map((tab, index) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[index] = el;
              }}
              role="tab"
              id={`tab-${tab.id}`}
              aria-selected={isActive}
              aria-controls={`tabpanel-${tab.id}`}
              tabIndex={isActive ? 0 : -1}
              className="section-tab"
              onClick={() => {
                byKey.current = false;
                onTabChange(tab.id);
              }}
            >
              <Icon className="size-4 shrink-0" aria-hidden="true" />
              {keepWhole(tab.label)}
            </button>
          );
        })}
      </div>

      {/* Folder Body */}
      <div className="section-tab-body">
        <div className="section-tab-content">{children}</div>
      </div>
    </div>
  );
}

// Re-export for tab panel wrapper
interface TabPanelProps {
  id: TabId;
  activeTab: TabId;
  children: React.ReactNode;
}

export function TabPanel({ id, activeTab, children }: TabPanelProps) {
  if (id !== activeTab) return null;

  return (
    <div
      role="tabpanel"
      id={`tabpanel-${id}`}
      aria-labelledby={`tab-${id}`}
    >
      <ClosesWithTab>{children}</ClosesWithTab>
    </div>
  );
}
