"use client";

/**
 * AuthContext
 * Provides global authentication state management for sign-out handling.
 *
 * Features:
 * - Action-based interface (prevents invalid state transitions)
 * - Tracks "signing out" state to prevent query errors during sign out
 * - Used by dashboard components to skip queries when signing out
 *
 * State Machine:
 * - idle: Normal operation
 * - signingOut: Sign-out in progress (queries should be skipped)
 *
 * Transitions:
 * - beginSignOut(): idle → signingOut
 * - completeSignOut(): signingOut → idle (success, component unmounts)
 * - cancelSignOut(): signingOut → idle (error recovery)
 */

import { createContext, useContext, useState, useCallback, useEffect, ReactNode } from "react";
import { updateToastAuthState } from "@/lib/toast";
import { analytics } from "@/lib/analytics";
import { dropAllDrafts } from "@/lib/forms/caseDraft";
import { forgetCarried, forgetCarriedNumber, forgetCarriedRecord } from "@/lib/carriedCase";
import { clearRecentSearches } from "@/lib/search/recentSearches";
import { clearSeen, deviceStore } from "@/lib/uscis/updatesSeen";
import { forgetSignedIn } from "@/lib/search/ownNumbers";
import { carriedList } from "@/lib/import/carriedList";
import { dropPasted } from "@/lib/uscis/pastedCarry";
import type { SignOutWhy } from "@/lib/auth/signedOut";

// ============================================================================
// TYPES
// ============================================================================

type AuthState = "idle" | "signingOut";

interface AuthContextValue {
  /** Current auth state */
  readonly authState: AuthState;

  /** Convenience getter for checking sign-out state */
  readonly isSigningOut: boolean;

  /** Why, while signing out (src/lib/auth/signedOut.ts); null otherwise. */
  readonly leavingWhy: SignOutWhy | null;

  /**
   * Begin sign-out process.
   * Transitions: idle → signingOut
   * The first reason stays if already signing out. "idle" keeps a half-entered case for the same person coming back to
   * this tab (lib/forms/caseDraft.ts); any other takes it away.
   */
  beginSignOut: (why: SignOutWhy) => void;

  /**
   * Mark sign-out as complete.
   * Transitions: signingOut → idle
   * Called after successful sign-out (before redirect).
   */
  completeSignOut: () => void;

  /**
   * Cancel sign-out (error recovery).
   * Transitions: signingOut → idle
   * Called when sign-out fails and user should retry.
   */
  cancelSignOut: () => void;
}

// ============================================================================
// CONTEXT
// ============================================================================

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

// ============================================================================
// PROVIDER
// ============================================================================

export function AuthProvider({ children }: { children: ReactNode }) {
  const [leavingWhy, setLeavingWhy] = useState<SignOutWhy | null>(null);
  const authState: AuthState = leavingWhy ? "signingOut" : "idle";

  // Sync auth state to toast singleton for auth-aware toast suppression
  // This allows toasts to be suppressed even in async callbacks outside React
  useEffect(() => {
    updateToastAuthState(authState === "signingOut");
  }, [authState]);

  const beginSignOut = useCallback((why: SignOutWhy) => {
    // Every sign-out passes here. The next person at this browser starts with no recent searches: they can hold
    // case numbers and the employers on the account's cases. The public boxes stop offering the account's own numbers.
    dropPasted();
    carriedList.drop();
    if (why !== "idle") {
      dropAllDrafts();
      // A case number or dates carried here from a public page (src/lib/carriedCase.ts) would otherwise wait up to 14
      // days and be offered to whoever signs in next.
      forgetCarried();
      forgetCarriedNumber();
      forgetCarriedRecord();
    }
    clearRecentSearches();
    clearSeen(deviceStore());
    forgetSignedIn();
    setLeavingWhy((current) => {
      // Only transition from idle to signingOut
      if (current) return current;
      // Reset PostHog identity so the next user isn’t attributed to the previous one
      analytics.reset();
      return why;
    });
  }, []);

  const completeSignOut = useCallback(() => {
    setLeavingWhy(null);
  }, []);

  const cancelSignOut = useCallback(() => {
    setLeavingWhy(null);
  }, []);

  const value: AuthContextValue = {
    authState,
    isSigningOut: leavingWhy !== null,
    leavingWhy,
    beginSignOut,
    completeSignOut,
    cancelSignOut,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// ============================================================================
// HOOK
// ============================================================================

/**
 * Hook to access authentication context.
 *
 * @returns AuthContextValue with state and action functions
 * @throws Error if used outside of AuthProvider
 *
 * Signing someone out goes through useLeave (src/hooks/useLeave.ts), never beginSignOut alone.
 */
/** The same value, or null outside an AuthProvider (a component rendered bare in a test). */
export function useAuthContextOptional(): AuthContextValue | null {
  return useContext(AuthContext) ?? null;
}

export function useAuthContext(): AuthContextValue {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuthContext must be used within an AuthProvider");
  }
  return context;
}
