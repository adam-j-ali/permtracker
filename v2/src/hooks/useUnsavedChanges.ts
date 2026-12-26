/**
 * useUnsavedChanges Hook
 *
 * Tracks form dirty state and warns users before navigating away with unsaved changes.
 * Handles browser close/refresh, browser back/forward navigation, and in-app navigation.
 *
 * Features:
 * - Browser close/refresh warning via beforeunload event
 * - Browser back/forward navigation interception via popstate event
 * - Exposes state for use with UnsavedChangesDialog for in-app navigation
 * - Automatically resets when submission is in progress
 *
 * @example
 * const { isDirty, setDirty, confirmNavigation, shouldShowDialog } = useUnsavedChanges();
 *
 * // Track form changes
 * useEffect(() => {
 *   setDirty(formData !== initialData);
 * }, [formData, initialData, setDirty]);
 *
 * // Show dialog when navigating
 * <UnsavedChangesDialog
 *   open={shouldShowDialog}
 *   onStay={cancelNavigation}
 *   onLeave={confirmNavigation}
 * />
 */

import { useCallback, useEffect, useRef, useState } from "react";

import { guardUnsaved } from "@/lib/forms/unsavedGuard";

export interface UseUnsavedChangesOptions {
  /**
   * Initial dirty state (default: false)
   */
  initialDirty?: boolean;

  /**
   * Whether form submission is in progress (disables warning)
   */
  isSubmitting?: boolean;

  /**
   * Force-disable all unsaved changes protection (e.g. during sign-out).
   * When true, beforeunload and popstate handlers are skipped.
   */
  disabled?: boolean;

  /** Whether Back asks too, by holding a copy of this page in the history (default: true). */
  holdBack?: boolean;

  /**
   * Custom message for beforeunload (browsers may ignore this)
   */
  message?: string;
}

export interface UseUnsavedChangesReturn {
  /**
   * Whether the form has unsaved changes
   */
  isDirty: boolean;

  /**
   * Set the dirty state manually
   */
  setDirty: (dirty: boolean) => void;

  /**
   * Whether the unsaved changes dialog should be shown
   */
  shouldShowDialog: boolean;

  /**
   * Request to navigate away (triggers dialog if dirty)
   * Returns true if navigation should proceed immediately (not dirty)
   */
  requestNavigation: (callback: () => void) => boolean;

  /**
   * Confirm navigation and close dialog
   */
  confirmNavigation: () => void;

  /**
   * Cancel navigation and close dialog
   */
  cancelNavigation: () => void;

  /**
   * Mark changes as saved (resets dirty state)
   */
  markSaved: () => void;

  /**
   * Mark that programmatic navigation is about to occur.
   * Call this before router.push() to prevent cleanup from interfering.
   */
  markNavigating: () => void;
}

/**
 * The address a click would leave this page for, or null when the click stays here.
 *
 * It leaves when it's a plain left click on a link to another page of this site, opening in this tab. A click
 * with a modifier key, a link that opens a new tab or downloads a file, and a jump within the page all keep the
 * form on screen. A link to another site is left to the browser's own "leave site?" question.
 */
export function linkThatLeaves(
  event: Pick<MouseEvent, "button" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey" | "defaultPrevented" | "target">,
  here: string,
): string | null {
  if (event.defaultPrevented || event.button !== 0) return null;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return null;
  const el = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(el instanceof HTMLAnchorElement)) return null;
  if (el.hasAttribute("download")) return null;
  const opensIn = el.getAttribute("target");
  if (opensIn && opensIn !== "_self") return null;
  let to: URL;
  let from: URL;
  try {
    // The link as written, read against this page's address (`here`), which is what the browser does.
    to = new URL(el.getAttribute("href") ?? "", here);
    from = new URL(here);
  } catch {
    return null;
  }
  if (to.origin !== from.origin) return null;
  if (to.pathname === from.pathname && to.search === from.search) return null;
  return to.href;
}

export function useUnsavedChanges(
  options: UseUnsavedChangesOptions = {}
): UseUnsavedChangesReturn {
  const {
    initialDirty = false,
    isSubmitting = false,
    disabled = false,
    holdBack = true,
    message = "You have unsaved changes. Are you sure you want to leave?",
  } = options;

  // Track dirty state
  const [isDirty, setIsDirty] = useState(initialDirty);

  // Track dialog state
  const [shouldShowDialog, setShouldShowDialog] = useState(false);

  // Store pending navigation callback
  const [pendingNavigation, setPendingNavigation] = useState<(() => void) | null>(null);

  // Track if we're handling a popstate navigation
  const isHandlingPopstateRef = useRef(false);

  // Track isSubmitting in a ref so cleanup can access current value
  const isSubmittingRef = useRef(isSubmitting);

  // Update the ref in an effect to avoid updating refs during render
  useEffect(() => {
    isSubmittingRef.current = isSubmitting;
  }, [isSubmitting]);

  // Track whether navigation was successfully initiated (prevents cleanup interference)
  const navigationInitiatedRef = useRef(false);

  // Keep disabled in a ref so handlers can check current value
  const disabledRef = useRef(disabled);
  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  // Warn before browser close/refresh
  useEffect(() => {
    // Don't add warning if navigation is already in progress
    if (navigationInitiatedRef.current) return;
    if (!isDirty || isSubmitting || disabled) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // Re-check refs at fire time — markNavigating(), isSubmitting, or disabled may have changed
      if (navigationInitiatedRef.current || isSubmittingRef.current || disabledRef.current) return;
      e.preventDefault();
      // Modern browsers ignore custom messages but require returnValue to be set
      e.returnValue = message;
      return message;
    };

    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty, isSubmitting, disabled, message]);

  // Intercept browser back/forward navigation
  useEffect(() => {
    // CRITICAL: Don't re-setup if navigation is already in progress
    // This prevents pushing a new history state that would interfere with router.push()
    if (navigationInitiatedRef.current) return;
    if (!isDirty || isSubmitting || disabled || !holdBack) return;

    // Push a duplicate state to enable interception
    // This allows us to detect when user tries to navigate away
    const currentUrl = window.location.href;
    window.history.pushState({ unsavedChangesGuard: true }, "", currentUrl);

    const handlePopstate = (_e: PopStateEvent) => {
      // If we're already handling a popstate (user confirmed), let it proceed
      if (isHandlingPopstateRef.current) {
        isHandlingPopstateRef.current = false;
        return;
      }

      // Re-check refs — markNavigating() or disabled may have changed since effect setup
      if (navigationInitiatedRef.current || isSubmittingRef.current || disabledRef.current) return;

      // Where Back landed: this page's own first entry, or an address further back.
      const wanted = window.location.href;

      // Push state back to prevent navigation
      window.history.pushState({ unsavedChangesGuard: true }, "", currentUrl);

      // Show dialog and set callback to actually navigate
      setShouldShowDialog(true);
      setPendingNavigation(() => () => {
        // The person chose to leave: no second question from the browser.
        navigationInitiatedRef.current = true;
        isHandlingPopstateRef.current = true;
        // A jump further back than this page lands on another address: go there.
        if (wanted !== currentUrl) {
          window.location.assign(wanted);
          return;
        }
        // Plain Back lands on this page's own first entry, so the way out is past it and the guard's copy.
        // Opened straight on the form there's nothing before it, and the dashboard is the way out.
        if (window.history.length > 2) window.history.go(-2);
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a full load, like every other way out of a form
        else window.location.assign("/dashboard");
      });
    };

    window.addEventListener("popstate", handlePopstate);
    return () => {
      window.removeEventListener("popstate", handlePopstate);
      // Clean up the duplicate state we pushed if component unmounts while dirty
      // Only pop if we're still on a guarded state AND we're not submitting
      // AND navigation wasn't initiated (to avoid interfering with router.push)
      // (If submitting or navigating, the history change is handled by the navigation)
      if (
        window.history.state?.unsavedChangesGuard &&
        !isSubmittingRef.current &&
        !navigationInitiatedRef.current
      ) {
        window.history.back();
      }
    };
  }, [isDirty, isSubmitting, disabled, holdBack]);

  // In-app links. Back and refresh were guarded and a click on a link wasn't: the header, the logo, the
  // breadcrumb or a link inside the form left at once, and the form's work went with it. Caught at the document,
  // before the router sees the click, and sent through the same dialog.
  useEffect(() => {
    if (navigationInitiatedRef.current) return;
    if (!isDirty || isSubmitting || disabled) return;

    const onClick = (e: MouseEvent) => {
      if (navigationInitiatedRef.current || isSubmittingRef.current || disabledRef.current) return;
      const href = linkThatLeaves(e, window.location.href);
      if (!href) return;
      e.preventDefault();
      e.stopPropagation();
      setShouldShowDialog(true);
      setPendingNavigation(() => () => {
        // The person chose to leave: no second question from the browser, and no guard entry left in history.
        navigationInitiatedRef.current = true;
        if (window.history.state?.unsavedChangesGuard) {
          window.history.replaceState(null, "", window.location.href);
        }
        window.location.assign(href);
      });
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [isDirty, isSubmitting, disabled]);

  // Signing out by hand isn't a link: the account menu asks through this form's dialog while there's work to lose.
  useEffect(() => {
    if (!isDirty || isSubmitting || disabled) return;
    return guardUnsaved((leave) => {
      setShouldShowDialog(true);
      setPendingNavigation(() => () => {
        navigationInitiatedRef.current = true;
        leave();
      });
    });
  }, [isDirty, isSubmitting, disabled]);

  // Set dirty state
  const setDirty = useCallback((dirty: boolean) => {
    setIsDirty(dirty);
  }, []);

  // Request navigation (triggers dialog if dirty)
  const requestNavigation = useCallback(
    (callback: () => void): boolean => {
      if (!isDirty || isSubmitting) {
        // No unsaved changes or submitting, proceed immediately
        callback();
        return true;
      }

      // Show dialog and store callback
      setShouldShowDialog(true);
      setPendingNavigation(() => callback);
      return false;
    },
    [isDirty, isSubmitting]
  );

  // Confirm navigation (user clicked "Leave")
  const confirmNavigation = useCallback(() => {
    setShouldShowDialog(false);
    if (pendingNavigation) {
      pendingNavigation();
      setPendingNavigation(null);
    }
  }, [pendingNavigation]);

  // Cancel navigation (user clicked "Stay")
  const cancelNavigation = useCallback(() => {
    setShouldShowDialog(false);
    setPendingNavigation(null);
  }, []);

  // Mark as saved
  const markSaved = useCallback(() => {
    setIsDirty(false);
  }, []);

  // Mark that programmatic navigation is about to occur
  const markNavigating = useCallback(() => {
    navigationInitiatedRef.current = true;
    // Clean up sentinel history state so it doesn't create ghost back-button entries.
    // Replace the sentinel with a normal state at the same URL.
    if (window.history.state?.unsavedChangesGuard) {
      const { unsavedChangesGuard: _, ...rest } = window.history.state;
      window.history.replaceState(
        Object.keys(rest).length > 0 ? rest : null,
        "",
        window.location.href
      );
    }
  }, []);

  return {
    isDirty,
    setDirty,
    shouldShowDialog,
    requestNavigation,
    confirmNavigation,
    cancelNavigation,
    markSaved,
    markNavigating,
  };
}
